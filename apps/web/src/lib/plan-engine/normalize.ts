import {
  AxesProfileSchema,
  BlueprintSopSchema,
  BriefDocSchema,
  PrdDocSchema,
  RoadmapDocSchema,
  TasksDocSchema,
  type AxesProfile,
  type BlueprintSop,
  type BriefDoc,
  type PlanBundle,
  type PrdDoc,
  type RoadmapDoc,
  type TaskItem,
  type TasksDoc
} from "./schema.ts";
import { sanitizeStrayCjkDeep } from "./health.ts";
import {
  isUiTask,
  normalizeRawBehavior,
  reconcileCommandNpmScripts,
  sanitizeVerificationTail,
  synthesizeBehaviorForUiTask,
  validateTaskBehavior
} from "./worker-contract.ts";

function findBalancedJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

/**
 * Repairs unescaped raw control characters (newlines/tabs/etc.) inside JSON string literals,
 * which frequently occur when copying long single-line JSON from Web Chat bubbles that wrap paragraphs.
 * Also heals mid-word DOM line breaks like `otomat\n\nis` -> `otomatis`.
 */
function repairJsonControlChars(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (!inString) {
      out += ch;
      if (ch === '"') inString = true;
      continue;
    }
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      out += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      out += ch;
      inString = false;
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code < 0x20) {
      if (ch === "\r" || ch === "\n") {
        // Consume any consecutive CR/LF sequence at once
        let j = i;
        while (j < input.length && (input[j] === "\r" || input[j] === "\n")) j++;
        const prevChar = out.length > 0 ? out[out.length - 1] : "";
        const nextChar = j < input.length ? input[j] : "";
        // If web-chat DOM split a word across paragraphs (e.g. "otomat\n\nis"), join cleanly
        if (j - i >= 2 && /[a-z]/.test(prevChar) && /[a-z]/.test(nextChar)) {
          // omit mid-word DOM paragraph break to restore original word
        } else {
          out += "\\n";
        }
        i = j - 1;
      } else if (ch === "\t") {
        out += "\\t";
      }
      // Strip other raw ASCII control bytes (< 0x20)
      continue;
    }
    out += ch;
  }
  return out;
}

function tryParseJsonText(candidate: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = candidate.trim();
  if (!trimmed) return { ok: false, error: "empty" };
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch (firstErr) {
    // 1) Gentle trailing-comma cleanup
    const cleaned = trimmed.replace(/,\s*([}\]])/g, "$1");
    try {
      return { ok: true, value: JSON.parse(cleaned) };
    } catch {
      // 2) Repair unescaped control chars (e.g. raw newlines inside strings from web-chat copy)
      const repaired = repairJsonControlChars(cleaned).replace(/,\s*([}\]])/g, "$1");
      try {
        return { ok: true, value: JSON.parse(repaired) };
      } catch {
        return { ok: false, error: firstErr instanceof Error ? firstErr.message : String(firstErr) };
      }
    }
  }
}

export function extractJson(raw: string): unknown {
  let text = String(raw || "").trim();
  if (!text) throw new Error("Respons AI kosong.");

  // Strip reasoning/thought blocks emitted by reasoning models (DeepSeek R1, QwQ, Qwen3, Nemotron, etc.)
  text = text.replace(/<(?:think|thinking|reasoning|analysis)>[\s\S]*?<\/(?:think|thinking|reasoning|analysis)>/gi, "").trim();
  const orphanCloseThink = text.lastIndexOf("</think>");
  if (orphanCloseThink >= 0) {
    text = text.slice(orphanCloseThink + "</think>".length).trim();
  }

  const candidates: string[] = [];

  // 1) Whole text directly if it looks like raw JSON
  if (text.startsWith("{")) candidates.push(text);

  // 2) Outermost fenced block (greedy to avoid cutting on inner triple backticks inside JSON strings)
  const greedyFence = /```(?:json)?\s*([\s\S]*)```/i.exec(text);
  if (greedyFence && greedyFence[1]) {
    candidates.push(greedyFence[1].trim());
  }

  // 3) First fenced block fallback
  const firstFence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (firstFence && firstFence[1]) {
    candidates.push(firstFence[1].trim());
  }

  // 4) Outermost { ... } slice
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(text.slice(firstBrace, lastBrace + 1));
  }

  // 5) Balanced JSON object scan (handles trailing notes containing braces)
  const balanced = findBalancedJsonObject(text);
  if (balanced) candidates.push(balanced);

  let lastError = "Format JSON tidak dikenali.";
  const seen = new Set<string>();
  for (const cand of candidates) {
    if (!cand || seen.has(cand)) continue;
    seen.add(cand);
    const attempt = tryParseJsonText(cand);
    if (attempt.ok) return attempt.value;
    lastError = attempt.error;
  }

  throw new Error(`Output AI bukan JSON valid: ${lastError}`);
}

export function formatValidationError(err: unknown): string {
  if (err && typeof err === "object" && "issues" in err && Array.isArray((err as { issues: unknown[] }).issues)) {
    const issues = (err as { issues: Array<{ path?: Array<string | number>; message?: string }> }).issues;
    const summary = issues
      .slice(0, 3)
      .map((i) => {
        const path = Array.isArray(i.path) && i.path.length ? i.path.join(".") : "root";
        return `${path}: ${i.message || "tidak valid"}`;
      })
      .join("; ");
    return `Struktur JSON model belum sesuai skema (${summary}).`;
  }
  return err instanceof Error ? err.message : String(err);
}

export function normId(raw: unknown, prefix?: string): string {
  const s = String(raw ?? "").trim().toUpperCase();
  const match = /^([A-Z]+)[-_ ]?(\d+)$/.exec(s);
  if (match) {
    const p = prefix || match[1];
    return `${p}-${match[2].padStart(3, "0")}`;
  }
  return s;
}

function normKey(s: unknown): string {
  return String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STATUS_ALIASES: Record<string, TaskItem["status"]> = {
  "belum mulai": "belum mulai",
  todo: "belum mulai",
  pending: "belum mulai",
  "not started": "belum mulai",
  sedang: "dikerjakan",
  dikerjakan: "dikerjakan",
  "in progress": "dikerjakan",
  doing: "dikerjakan",
  selesai: "selesai",
  done: "selesai",
  completed: "selesai",
  gagal: "gagal",
  failed: "gagal",
  terkendala: "terkendala",
  blocked: "terkendala"
};

const PRIORITY_ALIASES: Record<string, TaskItem["priority"]> = {
  utama: "utama",
  high: "utama",
  must: "utama",
  critical: "utama",
  penting: "penting",
  medium: "penting",
  should: "penting",
  tambahan: "tambahan",
  low: "tambahan",
  could: "tambahan"
};

function fuzzyMatchName(value: string, officialList: string[]): string {
  if (!officialList.length) return value;
  const target = normKey(value);
  if (!target) return officialList[0];
  const exact = officialList.find((item) => normKey(item) === target);
  if (exact) return exact;
  const partial = officialList.find(
    (item) => normKey(item).includes(target) || target.includes(normKey(item))
  );
  if (partial) return partial;
  return value;
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function asString(v: unknown, fallback = ""): string {
  if (v == null) return fallback;
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return fallback;
  }
}

function asStringList(v: unknown): string[] {
  if (Array.isArray(v)) {
    return v
      .map((item) => {
        if (typeof item === "string") return item.trim();
        if (item && typeof item === "object") {
          const rec = item as Record<string, unknown>;
          const picked = rec.text ?? rec.title ?? rec.name ?? rec.label ?? rec.value ?? rec.description;
          if (typeof picked === "string") return picked.trim();
        }
        return asString(item).trim();
      })
      .filter(Boolean);
  }
  if (typeof v === "string" && v.trim()) {
    return [v.trim()];
  }
  return [];
}

function normQuestionType(v: unknown): "text" | "single" | "multi" {
  const k = normKey(v);
  if (/^(multi|multiple|checkbox|many)/.test(k)) return "multi";
  if (/^(single|radio|select|choice|one)/.test(k)) return "single";
  return "text";
}

function normConfidence(v: unknown): "high" | "medium" | "low" {
  const k = normKey(v);
  if (/^(high|tinggi|strong)/.test(k)) return "high";
  if (/^(low|rendah|weak)/.test(k)) return "low";
  return "medium";
}

function normStorageMode(v: unknown): "database" | "local_storage" | "hybrid" | "stateless" {
  const k = normKey(v);
  if (/local|browser|client|indexeddb/.test(k)) return "local_storage";
  if (/hybrid|offline|sync/.test(k)) return "hybrid";
  if (/stateless|none|static|memory/.test(k)) return "stateless";
  return "database";
}

function normReqPriority(v: unknown): "must" | "should" | "could" {
  const k = normKey(v);
  if (/^(should|medium|penting|p2|normal)/.test(k)) return "should";
  if (/^(could|low|tambahan|nice|p3|optional|wont)/.test(k)) return "could";
  return "must";
}

function normScope(v: unknown): "mvp" | "v2" {
  const k = normKey(v);
  if (/(v2|phase 2|fase 2|post|future|later|backlog|next)/.test(k)) return "v2";
  return "mvp";
}

function normFeaturePriority(v: unknown): "high" | "medium" | "low" {
  const k = normKey(v);
  if (/^(medium|penting|should|sedang|p2|normal)/.test(k)) return "medium";
  if (/^(low|tambahan|could|rendah|p3|optional)/.test(k)) return "low";
  return "high";
}

function normRelationType(v: unknown): "1:1" | "1:N" | "N:M" {
  const raw = String(v ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (raw === "1:1" || raw === "1-1" || raw.includes("one-to-one") || raw.includes("one_to_one")) {
    return "1:1";
  }
  if (
    raw === "n:m" ||
    raw === "m:n" ||
    raw === "n-m" ||
    raw === "m-n" ||
    raw.includes("many-to-many") ||
    raw.includes("many_to_many")
  ) {
    return "N:M";
  }
  return "1:N";
}

function normHttpMethod(v: unknown): "GET" | "POST" | "PUT" | "PATCH" | "DELETE" {
  const first = String(v ?? "GET").trim().toUpperCase().split(/\s+/)[0] || "GET";
  if (first === "POST" || first === "PUT" || first === "PATCH" || first === "DELETE" || first === "GET") {
    return first;
  }
  if (first === "DEL") return "DELETE";
  return "GET";
}

function normApiAuth(v: unknown): "public" | "user" | "admin" | "api_key" {
  const k = normKey(v);
  if (/^(public|none|open|anon|guest|no|unauth)/.test(k)) return "public";
  if (/(admin|owner|superadmin|staff|manager)/.test(k)) return "admin";
  if (/(api key|apikey|webhook|secret)/.test(k)) return "api_key";
  return "user";
}

function normImpact(v: unknown): "low" | "medium" | "high" {
  const k = normKey(v);
  if (/^(high|tinggi|critical|severe|major)/.test(k)) return "high";
  if (/^(low|rendah|minor)/.test(k)) return "low";
  return "medium";
}

function normEffort(v: unknown): "S" | "M" | "L" {
  const k = normKey(v);
  if (/^(xs|s|small|kecil|ringan|low)/.test(k)) return "S";
  if (/^(l|xl|large|besar|tinggi|high)/.test(k)) return "L";
  return "M";
}

function normTaskLayer(v: unknown): TaskItem["layer"] {
  const k = normKey(v);
  if (/^(scaffold|setup|init|config|infra|devops|bootstrap)/.test(k)) return "scaffold";
  if (/^(ui|frontend|front|view|page|component|design|ux|layout)/.test(k)) return "ui";
  if (/^(data|database|db|schema|migration|model|storage|store)/.test(k)) return "data";
  if (/^(api|backend|back|server|endpoint|route|service|logic|auth)/.test(k)) return "api";
  if (/^(test|testing|qa|e2e|unit|verify|spec)/.test(k)) return "test";
  if (/^(polish|docs|doc|perf|a11y|style|cleanup|deploy|release)/.test(k)) return "polish";
  return "integration";
}

function normTaskSize(v: unknown): TaskItem["size"] {
  const k = normKey(v);
  if (/^(xs|extra small|tiny)/.test(k)) return "XS";
  if (/^(s|small|kecil)/.test(k)) return "S";
  if (/^(l|xl|large|besar)/.test(k)) return "L";
  return "M";
}

function normScaleTier(v: unknown): AxesProfile["scale_tier"] {
  const k = normKey(v);
  if (/^(nano|micro|tiny)/.test(k)) return "nano";
  if (/^(lean|ringkas|simple|small|static)/.test(k)) return "lean";
  if (/^(deep|full|enterprise|complex|produksi|production)/.test(k)) return "deep";
  return "standard";
}

export function parseAxesProfile(raw: unknown): AxesProfile | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = asRecord(raw);
  const runtime_target = asString(r.runtime_target).trim();
  const state_persistence = asString(r.state_persistence).trim();
  const concurrency_risk = asString(r.concurrency_risk).trim();
  const ux_surface = asString(r.ux_surface).trim();
  const hasAny = Boolean(runtime_target || state_persistence || concurrency_risk || ux_surface || r.scale_tier);
  if (!hasAny) return undefined;
  return AxesProfileSchema.parse({
    runtime_target,
    state_persistence,
    concurrency_risk,
    ux_surface,
    scale_tier: normScaleTier(r.scale_tier)
  });
}

export function parseBlueprintSop(raw: unknown): BlueprintSop | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = asRecord(raw);
  const parsed = {
    stack_rationale_md: asString(r.stack_rationale_md).trim(),
    database_locks_md: asString(r.database_locks_md).trim(),
    state_machine_md: asString(r.state_machine_md).trim(),
    ui_states_contract_md: asString(r.ui_states_contract_md).trim(),
    pro_builder_sop_md: asString(r.pro_builder_sop_md).trim(),
    conflict_matrix_md: asString(r.conflict_matrix_md).trim(),
    rollback_plan_md: asString(r.rollback_plan_md).trim()
  };
  const hasAny = Object.values(parsed).some(Boolean);
  if (!hasAny) return undefined;
  return BlueprintSopSchema.parse(parsed);
}

export function parseBriefDoc(raw: unknown): BriefDoc {
  const obj = asRecord(raw);
  const coerceQuestion = (item: unknown, prefix: string, idx: number) => {
    const q = asRecord(item);
    return {
      id: normId(asString(q.id, `${prefix}-${idx + 1}`), prefix),
      slot: q.slot != null ? asString(q.slot) : undefined,
      question: asString(q.question, `Pertanyaan ${idx + 1}`),
      why: q.why != null ? asString(q.why) : undefined,
      type: normQuestionType(q.type),
      options: asStringList(q.options)
    };
  };

  const axesProfile = parseAxesProfile(obj.axes_profile);
  const sanitized = {
    project_name: asString(obj.project_name, "Proyek Baru") || "Proyek Baru",
    one_liner: asString(obj.one_liner),
    domain_pack: obj.domain_pack != null ? asString(obj.domain_pack) : undefined,
    ...(axesProfile ? { axes_profile: axesProfile } : {}),
    audience: asString(obj.audience),
    first_win: asString(obj.first_win),
    brief: asString(obj.brief),
    primary_workflows: asStringList(obj.primary_workflows),
    assumptions: asArray(obj.assumptions).map((a) => {
      if (typeof a === "string") return { text: a, confidence: "medium" as const, validate: "" };
      const r = asRecord(a);
      return {
        text: asString(r.text || r.assumption),
        confidence: normConfidence(r.confidence),
        validate: asString(r.validate)
      };
    }).filter((a) => a.text),
    defaults_chosen: asArray(obj.defaults_chosen).map((d) => {
      const r = asRecord(d);
      return {
        question: asString(r.question),
        decision: asString(r.decision),
        reason: asString(r.reason)
      };
    }).filter((d) => d.question || d.decision),
    cut_from_mvp: asStringList(obj.cut_from_mvp),
    success_signals: asStringList(obj.success_signals),
    questions: asArray(obj.questions).map((q, i) => coerceQuestion(q, "Q", i)),
    ai_questions: asArray(obj.ai_questions).map((q, i) => coerceQuestion(q, "A", i)),
    user_answers: asArray(obj.user_answers).map((ua) => {
      const r = asRecord(ua);
      const qText = r.question != null ? asString(r.question).trim() : "";
      return {
        question_id: asString(r.question_id),
        ...(qText ? { question: qText } : {}),
        answer: asString(r.answer)
      };
    }).filter((ua) => ua.question_id)
  };
  return BriefDocSchema.parse(sanitized);
}

export function parsePrdDoc(raw: unknown): PrdDoc {
  const obj = asRecord(raw);
  const prob = asRecord(obj.problem);

  const sanitized = {
    version: asString(obj.version, "1.0") || "1.0",
    project_name: asString(obj.project_name, "Proyek Baru") || "Proyek Baru",
    one_liner: asString(obj.one_liner),
    summary: asString(obj.summary),
    first_win: asString(obj.first_win),
    storage_mode: normStorageMode(obj.storage_mode),
    problem: {
      statement: asString(prob.statement || (typeof obj.problem === "string" ? obj.problem : "")),
      who: asString(prob.who),
      current_alternatives: asStringList(prob.current_alternatives)
    },
    personas: asArray(obj.personas).map((p, i) => {
      if (typeof p === "string") return { name: p, role: "", goals: [], pains: [] };
      const r = asRecord(p);
      return {
        name: asString(r.name, `Persona ${i + 1}`) || `Persona ${i + 1}`,
        role: asString(r.role),
        goals: asStringList(r.goals),
        pains: asStringList(r.pains)
      };
    }),
    goals: asStringList(obj.goals),
    non_goals: asStringList(obj.non_goals),
    requirements: asArray(obj.requirements).map((req, i) => {
      const r = asRecord(req);
      return {
        id: normId(asString(r.id, `R-${i + 1}`), "R"),
        title: asString(r.title || r.name, `Requirement ${i + 1}`) || `Requirement ${i + 1}`,
        description: asString(r.description),
        acceptance_criteria: asStringList(r.acceptance_criteria),
        priority: normReqPriority(r.priority),
        scope: normScope(r.scope)
      };
    }),
    non_functional: asArray(obj.non_functional).map((nf, i) => {
      const r = asRecord(nf);
      return {
        id: normId(asString(r.id, `N-${i + 1}`), "N"),
        category: asString(r.category, "Performance") || "Performance",
        title: asString(r.title || r.name, `NFR ${i + 1}`) || `NFR ${i + 1}`,
        target: asString(r.target || r.metric || r.description, "Terukur")
      };
    }),
    features: asArray(obj.features).map((f, i) => {
      if (typeof f === "string") {
        return {
          id: normId(`F-${i + 1}`, "F"),
          name: f,
          summary: "",
          goal: "",
          done_when: [],
          priority: "high" as const,
          phase: "Fase 1",
          sub_features: []
        };
      }
      const r = asRecord(f);
      return {
        id: normId(asString(r.id, `F-${i + 1}`), "F"),
        name: asString(r.name || r.title, `Fitur ${i + 1}`) || `Fitur ${i + 1}`,
        summary: asString(r.summary || r.description),
        goal: asString(r.goal),
        done_when: asStringList(r.done_when),
        priority: normFeaturePriority(r.priority),
        phase: asString(r.phase, "Fase 1") || "Fase 1",
        sub_features: asArray(r.sub_features).map((sf) => {
          if (typeof sf === "string") return { name: sf, description: "" };
          const sr = asRecord(sf);
          return {
            name: asString(sr.name || sr.title),
            description: asString(sr.description)
          };
        }).filter((sf) => sf.name)
      };
    }),
    flows: asArray(obj.flows).map((fl, i) => {
      const r = asRecord(fl);
      return {
        name: asString(r.name || r.title, `Alur ${i + 1}`) || `Alur ${i + 1}`,
        actor: asString(r.actor, "User") || "User",
        phase_ref: asString(r.phase_ref, "Fase 1") || "Fase 1",
        steps: asStringList(r.steps)
      };
    }),
    architecture_summary: asString(obj.architecture_summary),
    data_schema: asArray(obj.data_schema).map((ds, i) => {
      const r = asRecord(ds);
      return {
        entity: asString(r.entity || r.table || r.name, `entity_${i + 1}`) || `entity_${i + 1}`,
        description: asString(r.description),
        fields: asArray(r.fields || r.columns).map((fld, fi) => {
          if (typeof fld === "string") return { name: fld, type: "TEXT", constraints: "", note: "" };
          const fr = asRecord(fld);
          return {
            name: asString(fr.name, `field_${fi + 1}`) || `field_${fi + 1}`,
            type: asString(fr.type, "TEXT") || "TEXT",
            constraints: asString(fr.constraints),
            note: asString(fr.note)
          };
        }),
        relations: asArray(r.relations).map((rel) => {
          const rr = asRecord(rel);
          return {
            target: asString(rr.target || rr.entity || rr.table),
            type: normRelationType(rr.type),
            via: asString(rr.via || rr.foreign_key)
          };
        }).filter((rel) => rel.target)
      };
    }),
    local_storage_schema: asArray(obj.local_storage_schema).map((ls, i) => {
      const r = asRecord(ls);
      return {
        key: asString(r.key || r.name, `app_state_${i + 1}`) || `app_state_${i + 1}`,
        description: asString(r.description),
        sample_json: asString(r.sample_json, "{}") || "{}"
      };
    }),
    api_contracts: asArray(obj.api_contracts).map((api) => {
      const r = asRecord(api);
      const rawPath = asString(r.path || r.endpoint || r.url);
      return {
        method: normHttpMethod(r.method),
        path: rawPath || "/api/resource",
        auth: normApiAuth(r.auth),
        summary: asString(r.summary || r.description),
        request_body: asString(r.request_body),
        response_sample: asString(r.response_sample || r.response_body),
        feature_ref: asString(r.feature_ref)
      };
    }),
    folder_tree: asArray(obj.folder_tree).map((ft) => {
      if (typeof ft === "string") return { path: ft, purpose: "" };
      const r = asRecord(ft);
      return {
        path: asString(r.path || r.file),
        purpose: asString(r.purpose || r.description)
      };
    }).filter((ft) => ft.path),
    tech_stack: asArray(obj.tech_stack).map((ts, i) => {
      if (typeof ts === "string") {
        return { layer: "Stack", decision: ts, rationale: "", alternatives_rejected: [] };
      }
      const r = asRecord(ts);
      return {
        layer: asString(r.layer, `Stack ${i + 1}`) || `Stack ${i + 1}`,
        decision: asString(r.decision || r.choice || r.technology, "TBD") || "TBD",
        rationale: asString(r.rationale || r.reason),
        alternatives_rejected: asStringList(r.alternatives_rejected)
      };
    }),
    starter_note: asString(obj.starter_note, "tidak ada") || "tidak ada",
    ...(parseBlueprintSop(obj.blueprint_sop) ? { blueprint_sop: parseBlueprintSop(obj.blueprint_sop) } : {}),
    risks: asArray(obj.risks).map((rk) => {
      if (typeof rk === "string") return { risk: rk, impact: "medium" as const, mitigation: "" };
      const r = asRecord(rk);
      return {
        risk: asString(r.risk || r.title || r.description),
        impact: normImpact(r.impact || r.severity),
        mitigation: asString(r.mitigation)
      };
    }).filter((rk) => rk.risk),
    metrics: asArray(obj.metrics).map((mt) => {
      if (typeof mt === "string") return { name: mt, target: "Terukur" };
      const r = asRecord(mt);
      return {
        name: asString(r.name || r.metric),
        target: asString(r.target || r.goal, "Terukur")
      };
    }).filter((mt) => mt.name)
  };

  return PrdDocSchema.parse(sanitized);
}

/**
 * Safely merges the dedicated Stage "blueprint" JSON output (architecture refinement,
 * hardened schema/API/folder/stack contracts, and 7-pillar Markdown `blueprint_sop`)
 * into an existing PrdDoc WITHOUT wiping product fields (`features`, `requirements`,
 * `flows`, `personas`, `metrics`, or existing Design Direction hex palette).
 */
export function mergeBlueprintIntoPrd(existingPrd: PrdDoc, rawBlueprint: unknown): PrdDoc {
  const cleanedRaw = sanitizeStrayCjkDeep(rawBlueprint).value;
  const top = asRecord(cleanedRaw);
  const src =
    top.prd && typeof top.prd === "object" && !Array.isArray(top.prd)
      ? { ...top, ...asRecord(top.prd) }
      : top;

  const parsedIncoming = parsePrdDoc({
    ...existingPrd,
    ...(src.storage_mode != null && asString(src.storage_mode).trim()
      ? { storage_mode: src.storage_mode }
      : {}),
    ...(Array.isArray(src.data_schema) && src.data_schema.length > 0
      ? { data_schema: src.data_schema }
      : {}),
    ...(Array.isArray(src.local_storage_schema) && src.local_storage_schema.length > 0
      ? { local_storage_schema: src.local_storage_schema }
      : {}),
    ...(Array.isArray(src.api_contracts) && src.api_contracts.length > 0
      ? { api_contracts: src.api_contracts }
      : {}),
    ...(Array.isArray(src.folder_tree) && src.folder_tree.length > 0
      ? { folder_tree: src.folder_tree }
      : {}),
    ...(Array.isArray(src.tech_stack) && src.tech_stack.length > 0
      ? { tech_stack: src.tech_stack }
      : {})
  });

  // Merge architecture_summary while preserving existing Design Direction / hex palette
  const existingArch = String(existingPrd.architecture_summary || "").trim();
  const incomingArch = asString(src.architecture_summary).trim();
  let mergedArch = existingArch;
  if (incomingArch) {
    if (!existingArch) {
      mergedArch = incomingArch;
    } else if (incomingArch.toLowerCase().includes(existingArch.toLowerCase())) {
      mergedArch = incomingArch;
    } else {
      const existingHexes = existingArch.match(/#[0-9a-fA-F]{6}\b/g) || [];
      const missingHex = existingHexes.some((hx) => !incomingArch.toLowerCase().includes(hx.toLowerCase()));
      const existingHasDesign = /(design\s+direction|mood\s+visual|arah\s+desain|palet|tipografi)/i.test(existingArch);
      const incomingHasDesign = /(design\s+direction|mood\s+visual|arah\s+desain|palet|tipografi)/i.test(incomingArch);
      if (missingHex || (existingHasDesign && !incomingHasDesign)) {
        const designIdx = existingArch.search(/(?:design\s+direction|mood\s+visual|arah\s+desain)/i);
        const preservedSnippet = designIdx >= 0 ? existingArch.slice(designIdx).trim() : existingArch;
        mergedArch = `${incomingArch}\n\n${preservedSnippet}`;
      } else {
        mergedArch = incomingArch;
      }
    }
  }

  // Merge risks (preferring incoming enriched risks + preserving unique existing risks)
  let mergedRisks = existingPrd.risks;
  if (Array.isArray(src.risks) && src.risks.length > 0) {
    const incomingRisks = parsePrdDoc({ risks: src.risks }).risks;
    const seen = new Set(incomingRisks.map((r) => normKey(r.risk)));
    const keptExisting = (existingPrd.risks || []).filter((r) => !seen.has(normKey(r.risk)));
    mergedRisks = [...incomingRisks, ...keptExisting];
  }

  // Merge starter_note only when incoming is meaningful
  const incomingStarterNote = asString(src.starter_note).trim();
  const mergedStarterNote =
    incomingStarterNote && incomingStarterNote.toLowerCase() !== "tidak ada"
      ? incomingStarterNote
      : existingPrd.starter_note;

  // Support both nested `blueprint_sop` and flat top-level `*_md` fallback
  const sopCandidate =
    src.blueprint_sop && typeof src.blueprint_sop === "object" && !Array.isArray(src.blueprint_sop)
      ? src.blueprint_sop
      : src;
  const incomingSop = parseBlueprintSop(sopCandidate);
  const existingSop = existingPrd.blueprint_sop;
  let mergedSop: BlueprintSop | undefined = existingSop;
  if (incomingSop || existingSop) {
    mergedSop = BlueprintSopSchema.parse({
      stack_rationale_md: incomingSop?.stack_rationale_md || existingSop?.stack_rationale_md || "",
      database_locks_md: incomingSop?.database_locks_md || existingSop?.database_locks_md || "",
      state_machine_md: incomingSop?.state_machine_md || existingSop?.state_machine_md || "",
      ui_states_contract_md: incomingSop?.ui_states_contract_md || existingSop?.ui_states_contract_md || "",
      pro_builder_sop_md: incomingSop?.pro_builder_sop_md || existingSop?.pro_builder_sop_md || "",
      conflict_matrix_md: incomingSop?.conflict_matrix_md || existingSop?.conflict_matrix_md || "",
      rollback_plan_md: incomingSop?.rollback_plan_md || existingSop?.rollback_plan_md || ""
    });
  }

  const nextStorageMode = parsedIncoming.storage_mode;
  const clientOnlyCleared =
    (nextStorageMode === "local_storage" || nextStorageMode === "stateless") &&
    src.storage_mode != null;

  const merged: PrdDoc = parsePrdDoc({
    ...existingPrd,
    storage_mode: nextStorageMode,
    architecture_summary: mergedArch,
    data_schema:
      clientOnlyCleared && (src.data_schema == null || (Array.isArray(src.data_schema) && src.data_schema.length === 0))
        ? []
        : parsedIncoming.data_schema,
    local_storage_schema: parsedIncoming.local_storage_schema,
    api_contracts:
      clientOnlyCleared && (src.api_contracts == null || (Array.isArray(src.api_contracts) && src.api_contracts.length === 0))
        ? []
        : parsedIncoming.api_contracts,
    folder_tree: parsedIncoming.folder_tree,
    tech_stack: parsedIncoming.tech_stack,
    starter_note: mergedStarterNote,
    risks: mergedRisks,
    ...(mergedSop ? { blueprint_sop: mergedSop } : {})
  });

  return sanitizeStrayCjkDeep(merged).value;
}

export function parseRoadmapDoc(raw: unknown): RoadmapDoc {
  const obj = asRecord(raw);
  const sanitized = {
    milestones: asArray(obj.milestones)
      .map((item, i) => {
        const m = asRecord(item);
        const parsedOrder = Number(m.order);
        const order = Number.isFinite(parsedOrder) && parsedOrder >= 1 ? Math.floor(parsedOrder) : i + 1;
        return {
          id: normId(asString(m.id, `M-${i + 1}`), "M"),
          order,
          title: asString(m.title || m.name, `Milestone ${i + 1}`) || `Milestone ${i + 1}`,
          outcome: asString(m.outcome || m.goal || m.description),
          feature_refs: asStringList(m.feature_refs),
          requirement_refs: asStringList(m.requirement_refs).map((r) => normId(r, "R")),
          exit_criteria: asStringList(m.exit_criteria),
          effort: normEffort(m.effort)
        };
      })
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    sequencing_notes: asStringList(obj.sequencing_notes),
    release_plan: asArray(obj.release_plan)
      .map((rp, i) => {
        if (typeof rp === "string") return { milestone_ref: `M-${String(i + 1).padStart(3, "0")}`, what_ships: rp };
        const r = asRecord(rp);
        return {
          milestone_ref: normId(asString(r.milestone_ref, `M-${i + 1}`), "M"),
          what_ships: asString(r.what_ships || r.description || r.summary)
        };
      })
      .filter((rp) => rp.what_ships)
  };
  return RoadmapDocSchema.parse(sanitized);
}

export function parseTasksDoc(raw: unknown): TasksDoc {
  const obj = asRecord(raw);
  const list = Array.isArray(obj.tasks) ? obj.tasks : Array.isArray(raw) ? raw : [];
  const coerced = list.map((item, idx) => {
    const rec = asRecord(item);
    const st = STATUS_ALIASES[normKey(rec.status)] || "belum mulai";
    const pr = PRIORITY_ALIASES[normKey(rec.priority)] || "penting";
    const behavior = normalizeRawBehavior(rec.behavior);
    const ui = typeof rec.ui === "boolean" ? rec.ui : undefined;
    return {
      id: normId(asString(rec.id, `T-${idx + 1}`), "T"),
      title: asString(rec.title || rec.name, `Task ${idx + 1}`) || `Task ${idx + 1}`,
      feature: asString(rec.feature, "Fitur Utama") || "Fitur Utama",
      milestone_ref: normId(asString(rec.milestone_ref, "M-001"), "M"),
      requirement_refs: asStringList(rec.requirement_refs).map((r) => normId(r, "R")),
      status: st,
      priority: pr,
      layer: normTaskLayer(rec.layer),
      description: asString(rec.description),
      files_or_areas: asStringList(rec.files_or_areas),
      acceptance_criteria: asStringList(rec.acceptance_criteria),
      verification: asString(rec.verification),
      agent_prompt: asString(rec.agent_prompt),
      depends_on: asStringList(rec.depends_on).map((d) => normId(d, "T")),
      size: normTaskSize(rec.size),
      agent_hint: asString(rec.agent_hint),
      ...(ui !== undefined ? { ui } : {}),
      ...(behavior ? { behavior } : {})
    };
  });
  return TasksDocSchema.parse({ tasks: coerced });
}

export function applyDiscoveryAnswersV2(
  brief: BriefDoc,
  answers: Array<{ question_id: string; answer: string }>
): BriefDoc {
  const next: BriefDoc = structuredClone(brief);
  const byId = new Map(
    [...(next.questions || []), ...(next.ai_questions || [])].map((q) => [q.id, q])
  );
  const defaults = [...(next.defaults_chosen || [])];
  const cleanAnswers: Array<{ question_id: string; answer: string }> = [];

  for (const item of answers) {
    const qid = String(item.question_id || "").trim();
    const ans = String(item.answer || "").trim();
    cleanAnswers.push({ question_id: qid, answer: ans });
    if (!ans) continue;
    const q = byId.get(qid);
    const questionText = q?.question || qid;
    const idx = defaults.findIndex((d) => d.question === questionText);
    const entry = {
      question: questionText,
      decision: ans,
      reason: "Keputusan langsung user saat discovery"
    };
    if (idx >= 0) defaults[idx] = entry;
    else defaults.push(entry);
  }
  next.defaults_chosen = defaults;
  next.user_answers = cleanAnswers;
  return next;
}

export function mergeTaskChunksV2(existing: TaskItem[], chunk: TaskItem[]): TaskItem[] {
  const pad = (n: number) => `T-${String(n).padStart(3, "0")}`;
  const start = existing.length + 1;
  const localMap = new Map<string, string>();
  chunk.forEach((t, i) => {
    if (t.id) localMap.set(normId(t.id, "T"), pad(start + i));
  });
  const existingIds = new Set(existing.map((t) => normId(t.id, "T")));
  const mappedChunk = chunk.map((t, i) => {
    const newId = pad(start + i);
    const deps: string[] = [];
    for (const d of t.depends_on || []) {
      const nd = normId(d, "T");
      const target = localMap.get(nd) || (existingIds.has(nd) ? nd : nd);
      if (target !== newId && !deps.includes(target)) deps.push(target);
    }
    return { ...t, id: newId, depends_on: deps };
  });
  return [...existing, ...mappedChunk];
}

export function normalizePlanV2(bundle: PlanBundle): { bundle: PlanBundle; fixes: string[] } {
  const fixes: string[] = [];
  const next: PlanBundle = {
    brief: bundle.brief ? parseBriefDoc(bundle.brief) : bundle.brief,
    prd: bundle.prd ? parsePrdDoc(bundle.prd) : bundle.prd,
    roadmap: bundle.roadmap ? parseRoadmapDoc(bundle.roadmap) : bundle.roadmap,
    tasks: bundle.tasks ? parseTasksDoc(bundle.tasks) : bundle.tasks
  };

  const prd = next.prd;
  const featNames = (prd?.features || []).map((f) => f.name);
  const reqIds = new Set((prd?.requirements || []).map((r) => r.id));

  if (next.roadmap && featNames.length) {
    for (const m of next.roadmap.milestones) {
      m.feature_refs = m.feature_refs.map((ref) => {
        const matched = fuzzyMatchName(ref, featNames);
        if (matched !== ref) fixes.push(`${m.id}: cocokkan feature_ref "${ref}" -> "${matched}"`);
        return matched;
      });
    }
  }

  const mIds = (next.roadmap?.milestones || []).map((m) => m.id);
  const mSet = new Set(mIds);

  if (next.tasks) {
    const seenIds = new Set<string>();
    for (const t of next.tasks.tasks) {
      if (featNames.length) {
        const matched = fuzzyMatchName(t.feature, featNames);
        if (matched !== t.feature) {
          fixes.push(`${t.id}: cocokkan feature "${t.feature}" -> "${matched}"`);
          t.feature = matched;
        }
      }
      if (mSet.size && !mSet.has(t.milestone_ref)) {
        const fallbackM =
          next.roadmap?.milestones.find((m) => m.feature_refs.includes(t.feature))?.id || mIds[0];
        if (fallbackM) {
          fixes.push(`${t.id}: perbaiki milestone_ref "${t.milestone_ref}" -> "${fallbackM}"`);
          t.milestone_ref = fallbackM;
        }
      }
      t.requirement_refs = [...new Set(t.requirement_refs.map((r) => normId(r, "R")))];
      if (!t.requirement_refs.length && reqIds.size) {
        const fromMilestone = next.roadmap?.milestones.find((m) => m.id === t.milestone_ref)?.requirement_refs?.[0];
        const fallbackReq = (fromMilestone && reqIds.has(fromMilestone) ? fromMilestone : [...reqIds][0]) || "";
        if (fallbackReq) {
          t.requirement_refs = [fallbackReq];
          fixes.push(`${t.id}: kaitkan requirement_ref default ${fallbackReq}`);
        }
      }
      // Remove self-dependencies and forward dependencies cleanly
      const cleanDeps = (t.depends_on || [])
        .map((d) => normId(d, "T"))
        .filter((d) => d !== t.id && seenIds.has(d));
      if (cleanDeps.length !== (t.depends_on || []).length) {
        fixes.push(`${t.id}: bersihkan depends_on tak valid / referensi maju`);
        t.depends_on = [...new Set(cleanDeps)];
      }
      if (t.verification) {
        const cleanedVer = sanitizeVerificationTail(t.verification);
        if (cleanedVer && cleanedVer !== t.verification) {
          t.verification = cleanedVer;
          fixes.push(`${t.id}: hapus akhiran verification yang selalu exit 0`);
        }
      }
      if (isUiTask(t) && t.ui !== false) {
        const behProblems = validateTaskBehavior(t);
        const missingLocalServer =
          t.behavior &&
          /localhost:|127\.0\.0\.1:/.test(t.behavior.url || "") &&
          !(t.behavior.server && t.behavior.server.cmd);
        if (behProblems.length > 0 || missingLocalServer) {
          t.behavior = synthesizeBehaviorForUiTask(t, next.prd);
          fixes.push(`${t.id}: lengkapi browser behavior UI sesuai kontrak worker`);
        }
      }
      seenIds.add(t.id);
    }

    // Reconcile any exotic hallucinated npm scripts (e.g., test:e2e, test:lighthouse) not declared in package.json
    const taskById = new Map(next.tasks.tasks.map((t) => [t.id, t]));
    const baselineScripts = ["dev", "build", "test", "preview", "start", "typecheck", "lint"];
    for (const t of next.tasks.tasks) {
      if (t.verification) {
        const rec = reconcileCommandNpmScripts(t.verification, t, taskById, baselineScripts);
        if (rec.replacements.length > 0) {
          t.verification = rec.command;
          fixes.push(
            `${t.id}: sesuaikan skrip npm non-standar (${rec.replacements.map((r) => `${r.from}->${r.to}`).join(", ")})`
          );
        }
      }
    }
  }

  return { bundle: next, fixes };
}
