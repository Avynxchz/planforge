import { z } from "zod";
import { evaluatePlanHealthV2, sanitizeStrayCjkDeep } from "./health.ts";
import { buildErdMermaid, buildSequenceMermaid } from "./mermaid.ts";
import { normId, normalizePlanV2 } from "./normalize.ts";
import type { PromptMessage } from "./prompts.ts";
import {
  BlueprintSopSchema,
  type BlueprintSop,
  type HealthReport,
  type PlanBundle,
  type PlanConfig,
  type StarterBlueprintId,
  type StorageMode,
  type TaskItem
} from "./schema.ts";

export const RefinePatchItemSchema = z.object({
  document: z.enum(["prd", "roadmap", "tasks"]),
  collection: z.enum([
    "requirements",
    "non_functional",
    "features",
    "flows",
    "data_schema",
    "local_storage_schema",
    "api_contracts",
    "folder_tree",
    "tech_stack",
    "risks",
    "metrics",
    "milestones",
    "tasks"
  ]),
  action: z.enum(["add", "update", "remove"]),
  target_id: z.string().optional().default(""),
  object: z.record(z.string(), z.unknown()).optional()
});

export const RefinePatchResponseSchema = z.object({
  reply: z.string().default("Rencana proyek berhasil diperbarui dan disinkronkan."),
  prd_meta_updates: z
    .object({
      project_name: z.string().optional(),
      one_liner: z.string().optional(),
      summary: z.string().optional(),
      storage_mode: z.enum(["database", "local_storage", "hybrid", "stateless"]).optional(),
      architecture_summary: z.string().optional(),
      starter_note: z.string().optional(),
      blueprint_sop: BlueprintSopSchema.partial().optional()
    })
    .optional(),
  patches: z.array(RefinePatchItemSchema).default([]),
  sync_notes: z.array(z.string()).default([])
});

export type RefinePatchResponse = z.infer<typeof RefinePatchResponseSchema>;

export interface CascadeRefineResult {
  reply: string;
  bundle: PlanBundle;
  health: HealthReport;
  diagrams: {
    sequence: string;
    erd: string;
  };
  appliedPatches: number;
  skippedPatches: string[];
  syncLog: string[];
  changedStages: Array<"prd" | "roadmap" | "tasks" | "health">;
  beforeScore: number;
  afterScore: number;
  effectiveStarterId: StarterBlueprintId;
}

const BACKEND_ONLY_TASK_RE =
  /\b(skema database|tabel database|migrasi database|endpoint api|route api|rest api|backend api|postgresql|mysql|sqlite|drizzle|prisma|api crud|server api)\b/i;

const BACKEND_ONLY_PATH_RE =
  /(^|\/)(api|db|prisma|drizzle|migrations|server)(\/|$)|schema\.ts$/i;

const BACKEND_ONLY_STACK_RE =
  /\b(postgresql|postgres|mysql|sqlite|drizzle|prisma|supabase|express|fastify|backend database)\b/i;

function normText(s: string): string {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function slugifyKey(name: string): string {
  const slug = String(name || "app")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
  return slug || "planforge_app";
}

function nextSequenceId(existing: string[], prefix: "R" | "F" | "M" | "T"): string {
  let maxNum = 0;
  for (const id of existing) {
    const m = String(id || "").match(/(\d+)/);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;
}

/**
 * Deterministic Cascade Auto-Sync Engine:
 * Guarantees PRD <-> Roadmap <-> Tasks <-> Storage Mode stay 100% synchronized
 * after any chat refinement (solving storage-desync, orphaned tasks, and uncovered features).
 */
export function cascadeSyncPlanV2(
  bundle: PlanBundle,
  starterId?: StarterBlueprintId | string
): {
  bundle: PlanBundle;
  health: HealthReport;
  syncLog: string[];
  changedStages: Array<"prd" | "roadmap" | "tasks">;
  effectiveStarterId: StarterBlueprintId;
} {
  const next: PlanBundle = structuredClone(normalizePlanV2(bundle).bundle);
  const syncLog: string[] = [];
  const stageSet = new Set<"prd" | "roadmap" | "tasks">();
  let effectiveStarter = (starterId || "") as StarterBlueprintId;

  const prd = next.prd;
  const roadmap = next.roadmap;
  const tasksDoc = next.tasks;

  if (!prd) {
    const health = evaluatePlanHealthV2(next, effectiveStarter);
    return {
      bundle: next,
      health,
      syncLog,
      changedStages: [],
      effectiveStarterId: effectiveStarter
    };
  }

  // 1. Storage Mode Cascade: local_storage / stateless must NEVER retain stale backend SQL/API artifacts
  if (prd.storage_mode === "local_storage" || prd.storage_mode === "stateless") {
    if (effectiveStarter && effectiveStarter !== "static-3d-web") {
      syncLog.push(`Starter stack "${effectiveStarter}" dilepas agar selaras dengan mode ${prd.storage_mode}.`);
      effectiveStarter = "";
      prd.starter_note =
        prd.storage_mode === "local_storage"
          ? "Client-Only (Browser + LocalStorage)"
          : "Client-Only Stateless";
      stageSet.add("prd");
    }

    if (prd.data_schema.length > 0) {
      const removed = prd.data_schema.length;
      prd.data_schema = [];
      syncLog.push(`PRD: membersihkan ${removed} tabel SQL yang tidak dipakai pada mode ${prd.storage_mode}.`);
      stageSet.add("prd");
    }

    if (prd.api_contracts.length > 0) {
      const removed = prd.api_contracts.length;
      prd.api_contracts = [];
      syncLog.push(`PRD: menghapus ${removed} kontrak backend API karena proyek berjalan tanpa server.`);
      stageSet.add("prd");
    }

    if (prd.storage_mode === "local_storage" && prd.local_storage_schema.length === 0) {
      const keyPrefix = slugifyKey(prd.project_name);
      prd.local_storage_schema = [
        {
          key: `${keyPrefix}_state_v1`,
          description: `State utama aplikasi ${prd.project_name} yang disimpan otomatis di browser.`,
          sample_json: JSON.stringify({
            version: 1,
            updatedAt: "2026-11-23T12:00:00Z",
            items: []
          })
        },
        {
          key: `${keyPrefix}_prefs_v1`,
          description: "Preferensi tampilan dan pengaturan lokal pengguna.",
          sample_json: JSON.stringify({ theme: "dark", compactMode: false })
        }
      ];
      syncLog.push("PRD: membuat skema LocalStorage (state & preferensi) otomatis.");
      stageSet.add("prd");
    }

    // Clean backend-only folder_tree entries
    const origFolderLen = prd.folder_tree.length;
    prd.folder_tree = prd.folder_tree.filter((f) => !BACKEND_ONLY_PATH_RE.test(f.path));
    if (prd.folder_tree.length !== origFolderLen) {
      syncLog.push(
        `PRD Folder Tree: menghapus ${origFolderLen - prd.folder_tree.length} file backend/DB yang sudah usang.`
      );
      stageSet.add("prd");
    }
    if (
      prd.storage_mode === "local_storage" &&
      !prd.folder_tree.some((f) => /storage|local/i.test(f.path))
    ) {
      prd.folder_tree.push({
        path: "src/lib/local-storage.ts",
        purpose: "Adapter baca/tulis aman localStorage beserta validasi skema & ekspor JSON"
      });
      stageSet.add("prd");
    }

    // Clean backend-only tech_stack entries
    const origStackLen = prd.tech_stack.length;
    prd.tech_stack = prd.tech_stack.filter(
      (ts) => !BACKEND_ONLY_STACK_RE.test(`${ts.layer} ${ts.decision}`)
    );
    if (prd.tech_stack.length !== origStackLen || !prd.tech_stack.some((t) => /storage/i.test(t.layer))) {
      if (prd.storage_mode === "local_storage") {
        prd.tech_stack.push({
          layer: "Penyimpanan Lokal",
          decision: "Browser localStorage + JSON Export/Import",
          rationale: "Zero backend cost, instan dibuka offline tanpa login atau server.",
          alternatives_rejected: ["PostgreSQL/Backend API — dihilangkan sesuai revisi user"]
        });
      }
      syncLog.push("PRD Tech Stack: mengganti layer database backend ke penyimpanan client-side.");
      stageSet.add("prd");
    }

    // Sync blueprint_sop.database_locks_md so local/stateless mode never contradicts SQL server locks
    if (prd.blueprint_sop?.database_locks_md) {
      const locksText = prd.blueprint_sop.database_locks_md;
      const alreadyClientOnlyLock =
        /sinkronisasi\s+client-only|\bzero\s+server\s+db\b|\btanpa\s+database\s+server\b|\bdilarang\s+membuat\s+migrasi\s+sql\b/i.test(
          locksText
        );
      const mentionsServerDb =
        /\b(postgres|postgresql|mysql|sqlite|drizzle|prisma|sql\b|foreign\s+key|row\s+lock|for\s+update|exclude\s+using|unique\s*\(|check\s*\(|migrasi\s+(?:db|database|sql|skema)|database\s+server|sisi\s+server|tabel\s+`?[a-z0-9_]+`?)/i.test(
          locksText
        );
      const mentionsLocalClient = /\b(local[_ ]?storage|indexeddb|client-only|stateless)\b/i.test(
        locksText
      );
      if (!alreadyClientOnlyLock && (mentionsServerDb || !mentionsLocalClient)) {
        prd.blueprint_sop = {
          ...prd.blueprint_sop,
          database_locks_md: [
            `### Sinkronisasi Client-Only (\`${prd.storage_mode}\`)`,
            `- Mode penyimpanan dikunci ke \`${prd.storage_mode}\` tanpa database server atau migrasi SQL.`,
            "- **Validasi Skema State Lokal**: setiap pembacaan `localStorage` wajib dibungkus `try/catch` + validasi skema berversi (`version: 1`) agar JSON korup otomatis pulih ke nilai aman.",
            "- **Pencegahan Double-Submit**: kunci tombol aksi selama penulisan state dan deduplikasi ID entitas di sisi klien."
          ].join("\n")
        };
        syncLog.push(
          `Blueprint SOP: menyelaraskan database_locks_md agar cocok dengan mode client-only (${prd.storage_mode}).`
        );
        stageSet.add("prd");
      }
    }

    // Cascade into Tasks: convert or prune backend DB/API tasks so ZERO storage-desync occurs!
    if (tasksDoc?.tasks.length) {
      let convertedCount = 0;
      tasksDoc.tasks = tasksDoc.tasks.map((t) => {
        const text = `${t.title} ${t.description} ${t.agent_prompt}`;
        if (t.layer === "api" || t.layer === "data" || BACKEND_ONLY_TASK_RE.test(text)) {
          convertedCount++;
          const cleanFiles = t.files_or_areas.filter((fp) => !BACKEND_ONLY_PATH_RE.test(fp));
          if (!cleanFiles.length) cleanFiles.push("src/lib/local-storage.ts");
          return {
            ...t,
            layer: t.layer === "api" || t.layer === "data" ? "integration" : t.layer,
            title: t.title
              .replace(/\b(skema database|database|api crud|endpoint api|route api)\b/gi, "penyimpanan localStorage")
              .replace(/\s+/g, " ")
              .trim(),
            description: `Adaptasi client-side untuk fitur ${t.feature}: simpan dan baca data secara aman lewat browser localStorage tanpa backend server.`,
            files_or_areas: cleanFiles,
            acceptance_criteria: [
              `Data fitur ${t.feature} tersimpan ke localStorage dan tetap utuh setelah reload browser.`,
              "Tidak ada pemanggilan API backend atau koneksi database."
            ],
            agent_prompt: `Implementasikan persistensi client-side untuk fitur ${t.feature} memakai localStorage di ${cleanFiles.join(", ")} dengan try/catch parsing aman dan validasi skema (tanpa backend/DB).`,
            verification: t.verification || "npm run typecheck && npm run build"
          };
        }
        return t;
      });
      if (convertedCount > 0) {
        syncLog.push(
          `Tasks Auto-Sync: mengonversi ${convertedCount} task backend/DB menjadi implementasi client-side localStorage (anti-desync).`
        );
        stageSet.add("tasks");
      }
    }
  }

  // 2. Feature <-> Roadmap Synchronization
  const validFeatureNames = new Map<string, string>();
  for (const f of prd.features) {
    validFeatureNames.set(normText(f.name), f.name);
    if (f.id) validFeatureNames.set(normText(f.id), f.name);
  }

  if (roadmap) {
    if (roadmap.milestones.length === 0 && prd.features.length > 0) {
      roadmap.milestones.push({
        id: "M-001",
        order: 1,
        title: "Rilis MVP Inti",
        outcome: `Menghadirkan fitur utama ${prd.project_name} secara menyeluruh.`,
        feature_refs: prd.features.map((f) => f.name),
        requirement_refs: prd.requirements.filter((r) => r.scope === "mvp").map((r) => r.id),
        exit_criteria: ["Seluruh fitur MVP teruji dan lulus build tanpa error"],
        effort: "M"
      });
      syncLog.push("Roadmap: membuat milestone M-001 untuk menaungi seluruh fitur PRD.");
      stageSet.add("roadmap");
    }

    // Prune stale feature_refs from milestones
    const coveredFeatures = new Set<string>();
    for (const m of roadmap.milestones) {
      const beforeRefs = m.feature_refs.length;
      const cleanedRefs: string[] = [];
      for (const ref of m.feature_refs) {
        const canonical = validFeatureNames.get(normText(ref));
        if (canonical && !cleanedRefs.includes(canonical)) {
          cleanedRefs.push(canonical);
          coveredFeatures.add(normText(canonical));
        }
      }
      if (cleanedRefs.length !== beforeRefs) {
        m.feature_refs = cleanedRefs;
        syncLog.push(`Roadmap ${m.id}: merapikan referensi fitur yang sudah dihapus dari PRD.`);
        stageSet.add("roadmap");
      }
    }

    // Attach any newly added / uncovered PRD feature to the last milestone
    for (const feat of prd.features) {
      if (!coveredFeatures.has(normText(feat.name))) {
        const targetMs = roadmap.milestones[roadmap.milestones.length - 1];
        targetMs.feature_refs.push(feat.name);
        coveredFeatures.add(normText(feat.name));
        syncLog.push(`Roadmap: menautkan fitur baru "${feat.name}" ke milestone ${targetMs.id}.`);
        stageSet.add("roadmap");
      }
    }

    // Ensure all MVP requirements are covered in milestones
    const coveredReqs = new Set(
      roadmap.milestones.flatMap((m) => m.requirement_refs.map((r) => normId(r, "R")))
    );
    const validReqIds = new Set(prd.requirements.map((r) => normId(r.id, "R")));
    for (const m of roadmap.milestones) {
      m.requirement_refs = m.requirement_refs.filter((r) => validReqIds.has(normId(r, "R")));
    }
    for (const req of prd.requirements.filter((r) => r.scope === "mvp")) {
      const rid = normId(req.id, "R");
      if (!coveredReqs.has(rid) && roadmap.milestones.length > 0) {
        const targetMs = roadmap.milestones[roadmap.milestones.length - 1];
        targetMs.requirement_refs.push(rid);
        coveredReqs.add(rid);
        syncLog.push(`Roadmap: menautkan requirement MVP ${rid} ke milestone ${targetMs.id}.`);
        stageSet.add("roadmap");
      }
    }
  }

  // 3. Tasks <-> Features & Milestones Synchronization
  if (tasksDoc) {
    const validMsIds = new Set((roadmap?.milestones || []).map((m) => normId(m.id, "M")));
    const fallbackMsId = roadmap?.milestones[0]?.id || "M-001";

    // Remove tasks whose feature no longer exists in PRD
    const beforeTasksLen = tasksDoc.tasks.length;
    tasksDoc.tasks = tasksDoc.tasks.filter((t) => {
      const canonical = validFeatureNames.get(normText(t.feature));
      if (!canonical) return false;
      t.feature = canonical;
      if (validMsIds.size > 0 && !validMsIds.has(normId(t.milestone_ref, "M"))) {
        const ownerMs = roadmap?.milestones.find((m) =>
          m.feature_refs.some((fr) => normText(fr) === normText(canonical))
        );
        t.milestone_ref = ownerMs?.id || fallbackMsId;
      }
      return true;
    });
    if (tasksDoc.tasks.length !== beforeTasksLen) {
      syncLog.push(
        `Tasks: menghapus ${beforeTasksLen - tasksDoc.tasks.length} task usang yang fiturnya dihapus dari PRD.`
      );
      stageSet.add("tasks");
    }

    // Add starter implementation task for any PRD feature with 0 tasks
    const coveredTaskFeatures = new Set(tasksDoc.tasks.map((t) => normText(t.feature)));
    for (const feat of prd.features) {
      if (!coveredTaskFeatures.has(normText(feat.name))) {
        const ownerMs = roadmap?.milestones.find((m) =>
          m.feature_refs.some((fr) => normText(fr) === normText(feat.name))
        );
        const newId = nextSequenceId(
          tasksDoc.tasks.map((t) => t.id),
          "T"
        );
        const lastTaskId = tasksDoc.tasks[tasksDoc.tasks.length - 1]?.id;
        const newTask: TaskItem = {
          id: newId,
          title: `Implementasikan fitur ${feat.name}`,
          feature: feat.name,
          milestone_ref: ownerMs?.id || fallbackMsId,
          requirement_refs: [],
          status: "belum mulai",
          priority: feat.priority === "high" ? "utama" : "penting",
          layer: prd.storage_mode === "local_storage" || prd.storage_mode === "stateless" ? "ui" : "integration",
          description: feat.summary || feat.goal || `Bangun fitur ${feat.name} beserta pengujiannya.`,
          files_or_areas: [
            `src/components/${slugifyKey(feat.name).replace(/_/g, "-")}.tsx`
          ],
          acceptance_criteria:
            feat.done_when.length > 0
              ? feat.done_when.slice(0, 3)
              : [`Fitur ${feat.name} berfungsi end-to-end sesuai spesifikasi PRD.`],
          verification: "npm run typecheck && npm run build",
          agent_prompt: `Implementasikan fitur "${feat.name}" sesuai PRD (${feat.summary || feat.goal}). Pastikan memenuhi seluruh kriteria selesai dan lulus typecheck & build.`,
          depends_on: lastTaskId ? [lastTaskId] : [],
          size: "M",
          agent_hint: "Jaga konsistensi dengan desain dan arsitektur proyek yang sudah ada."
        };
        tasksDoc.tasks.push(newTask);
        coveredTaskFeatures.add(normText(feat.name));
        syncLog.push(`Tasks: membuat task ${newId} otomatis untuk fitur baru "${feat.name}".`);
        stageSet.add("tasks");
      }
    }

    // Prune broken depends_on references after any removals
    const validTaskIds = new Set(tasksDoc.tasks.map((t) => normId(t.id, "T")));
    let prunedDeps = 0;
    for (const t of tasksDoc.tasks) {
      const ownId = normId(t.id, "T");
      const cleanDeps = t.depends_on.filter((d) => {
        const nd = normId(d, "T");
        return nd !== ownId && validTaskIds.has(nd);
      });
      if (cleanDeps.length !== t.depends_on.length) {
        prunedDeps += t.depends_on.length - cleanDeps.length;
        t.depends_on = cleanDeps;
      }
    }
    if (prunedDeps > 0) {
      syncLog.push(`Tasks: membersihkan ${prunedDeps} referensi dependensi putus agar grafik DAG tetap bersih.`);
      stageSet.add("tasks");
    }

    // Prune deleted API feature_refs
    for (const api of prd.api_contracts) {
      if (api.feature_ref && !validFeatureNames.has(normText(api.feature_ref))) {
        api.feature_ref = prd.features[0]?.name || "";
      }
    }

    // Ensure every MVP requirement is linked to at least one surviving task
    const validReqIdsForTasks = new Set(prd.requirements.map((r) => normId(r.id, "R")));
    for (const t of tasksDoc.tasks) {
      t.requirement_refs = t.requirement_refs.filter((r) => validReqIdsForTasks.has(normId(r, "R")));
    }
    const taskCoveredReqs = new Set(
      tasksDoc.tasks.flatMap((t) => t.requirement_refs.map((r) => normId(r, "R")))
    );
    for (const req of prd.requirements.filter((r) => r.scope === "mvp")) {
      const rid = normId(req.id, "R");
      if (taskCoveredReqs.has(rid) || tasksDoc.tasks.length === 0) continue;
      const rKey = normText(req.title);
      const matchedTask =
        tasksDoc.tasks.find(
          (t) =>
            normText(t.feature).includes(rKey) ||
            rKey.includes(normText(t.feature)) ||
            normText(t.title).includes(rKey)
        ) || tasksDoc.tasks[tasksDoc.tasks.length - 1];
      matchedTask.requirement_refs.push(rid);
      taskCoveredReqs.add(rid);
      syncLog.push(`Tasks: menautkan requirement MVP ${rid} ke task ${matchedTask.id}.`);
      stageSet.add("tasks");
    }
  }

  const normalized = normalizePlanV2(next).bundle;
  const health = evaluatePlanHealthV2(normalized, effectiveStarter);
  return {
    bundle: normalized,
    health,
    syncLog,
    changedStages: Array.from(stageSet),
    effectiveStarterId: effectiveStarter
  };
}

function applyPrdMetaUpdates(
  target: PlanBundle,
  updates: RefinePatchResponse["prd_meta_updates"]
): { applied: number; changedPrd: boolean } {
  let applied = 0;
  let changedPrd = false;
  if (!updates || !target.prd) return { applied, changedPrd };

  if (updates.project_name) {
    target.prd.project_name = updates.project_name;
    if (target.brief) target.brief.project_name = updates.project_name;
    applied++;
    changedPrd = true;
  }
  if (updates.one_liner) {
    target.prd.one_liner = updates.one_liner;
    applied++;
    changedPrd = true;
  }
  if (updates.summary) {
    target.prd.summary = updates.summary;
    applied++;
    changedPrd = true;
  }
  if (updates.storage_mode) {
    target.prd.storage_mode = updates.storage_mode as StorageMode;
    applied++;
    changedPrd = true;
  }
  if (updates.architecture_summary) {
    target.prd.architecture_summary = updates.architecture_summary;
    applied++;
    changedPrd = true;
  }
  if (updates.starter_note) {
    target.prd.starter_note = updates.starter_note;
    applied++;
    changedPrd = true;
  }
  if (updates.blueprint_sop && typeof updates.blueprint_sop === "object") {
    const existingSop: BlueprintSop = {
      stack_rationale_md: target.prd.blueprint_sop?.stack_rationale_md || "",
      database_locks_md: target.prd.blueprint_sop?.database_locks_md || "",
      state_machine_md: target.prd.blueprint_sop?.state_machine_md || "",
      ui_states_contract_md: target.prd.blueprint_sop?.ui_states_contract_md || "",
      pro_builder_sop_md: target.prd.blueprint_sop?.pro_builder_sop_md || "",
      conflict_matrix_md: target.prd.blueprint_sop?.conflict_matrix_md || "",
      rollback_plan_md: target.prd.blueprint_sop?.rollback_plan_md || ""
    };
    const nextSop: BlueprintSop = { ...existingSop };
    let sopChanged = false;
    const keys: Array<keyof BlueprintSop> = [
      "stack_rationale_md",
      "database_locks_md",
      "state_machine_md",
      "ui_states_contract_md",
      "pro_builder_sop_md",
      "conflict_matrix_md",
      "rollback_plan_md"
    ];
    for (const k of keys) {
      const incoming = updates.blueprint_sop[k];
      if (typeof incoming === "string" && incoming.trim()) {
        nextSop[k] = incoming.trim();
        sopChanged = true;
      }
    }
    if (sopChanged) {
      target.prd.blueprint_sop = nextSop;
      applied++;
      changedPrd = true;
    }
  }
  return { applied, changedPrd };
}

export function findRefineTarget(collection: unknown[], target: string): number {
  const key = normText(target);
  if (!key) return -1;
  return collection.findIndex(item => {
    if (!item || typeof item !== "object") return false;
    const rec = item as Record<string, unknown>;
    return ["id", "name", "entity", "key", "path", "layer"]
      .some(field => normText(String(rec[field] || "")) === key);
  });
}

function applySingleRefinePatch(
  target: PlanBundle,
  patch: RefinePatchResponse["patches"][number]
): { ok: boolean; stage?: "prd" | "roadmap" | "tasks"; skipReason?: string } {
  const doc = target[patch.document] as Record<string, unknown> | null | undefined;
  if (!doc) {
    return { ok: false, skipReason: `Dokumen ${patch.document} belum tersedia.` };
  }
  const coll = doc[patch.collection];
  if (!Array.isArray(coll)) {
    return { ok: false, skipReason: `Koleksi ${patch.document}.${patch.collection} tidak ditemukan.` };
  }

  const matchIdx = findRefineTarget(coll, patch.target_id);

  if (patch.action === "remove") {
    if (matchIdx >= 0) {
      coll.splice(matchIdx, 1);
      return { ok: true, stage: patch.document };
    }
    return {
      ok: false,
      skipReason: `Target hapus "${patch.target_id}" tidak ditemukan di ${patch.document}.${patch.collection}.`
    };
  }

  if (!patch.object || typeof patch.object !== "object") {
    return { ok: false, skipReason: `Patch ${patch.document}.${patch.collection} tidak memiliki object.` };
  }

  if (patch.action === "update" && matchIdx >= 0) {
    const cleanPatchObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch.object)) {
      if (v !== undefined) cleanPatchObj[k] = v;
    }
    coll[matchIdx] = { ...(coll[matchIdx] as Record<string, unknown>), ...cleanPatchObj };
    return { ok: true, stage: patch.document };
  }

  coll.push(patch.object);
  return { ok: true, stage: patch.document };
}

/**
 * Applies a structured refinement patch response (from AI or Demo), cleans stray CJK tokens,
 * runs Cascade Auto-Sync across PRD <-> Roadmap <-> Tasks <-> Health, and enforces a
 * Safety Regression Guard so malformed AI patches can never crash the Health score (e.g. 77 -> 0).
 */
export function applyRefinementWithCascade(
  bundle: PlanBundle,
  response: RefinePatchResponse,
  starterId?: StarterBlueprintId | string
): CascadeRefineResult;
export function applyRefinementWithCascade(
  bundle: PlanBundle, response: RefinePatchResponse, starterId: string, requireDirectChange: true
): CascadeRefineResult | null;
export function applyRefinementWithCascade(
  bundle: PlanBundle,
  response: RefinePatchResponse,
  starterId?: StarterBlueprintId | string,
  requireDirectChange = false
): CascadeRefineResult | null {
  const beforeHealth = evaluatePlanHealthV2(bundle, starterId);
  const safeResponse = sanitizeStrayCjkDeep(response).value;
  const cjkBundle = sanitizeStrayCjkDeep(bundle);
  const baseNormalized = normalizePlanV2(cjkBundle.value).bundle;
  const next: PlanBundle = structuredClone(baseNormalized);
  const changed = new Set<"prd" | "roadmap" | "tasks" | "health">();
  let appliedPatches = 0;
  const skippedPatches: string[] = [];
  const guardNotes: string[] = [];

  if (cjkBundle.cleanedCount > 0) {
    guardNotes.push(`Membersihkan ${cjkBundle.cleanedCount} teks non-Latin/CJK nyasar secara otomatis.`);
    changed.add("health");
  }

  // 1. Apply PRD top-level metadata updates
  const metaRes = applyPrdMetaUpdates(next, safeResponse.prd_meta_updates);
  appliedPatches += metaRes.applied;
  if (metaRes.changedPrd) changed.add("prd");

  // 2. Apply collection patches
  for (const patch of safeResponse.patches || []) {
    const res = applySingleRefinePatch(next, patch);
    if (res.ok && res.stage) {
      appliedPatches++;
      changed.add(res.stage);
    } else if (res.skipReason) {
      skippedPatches.push(res.skipReason);
    }
  }

  // 3. Run deterministic Cascade Auto-Sync across PRD <-> Roadmap <-> Tasks
  // A pasted revision must change a recognized field before any incidental cascade repairs.
  if (requireDirectChange && (!appliedPatches ||
      JSON.stringify(normalizePlanV2(next).bundle) === JSON.stringify(baseNormalized))) return null;
  const cascaded = cascadeSyncPlanV2(next, starterId);
  const beforeBlockerKeys = new Set(beforeHealth.blockers.map((b) => `${b.code}:${b.targetId || ""}`));
  const introducedBlockers = cascaded.health.blockers.filter(
    (b) => !beforeBlockerKeys.has(`${b.code}:${b.targetId || ""}`)
  );

  // 4. Safety Regression Guard: if the full AI batch introduces NEW blockers AND degrades health,
  //    fall back to per-patch Cherry-Pick Rescue so bad patches never wreck a healthy plan!
  const isDestructiveRegression =
    introducedBlockers.length > 0 &&
    (cascaded.health.blockers.length > beforeHealth.blockers.length ||
      cascaded.health.score < beforeHealth.score);

  if (isDestructiveRegression) {
    let safeBundle = structuredClone(baseNormalized);
    let safeEffectiveStarter = (starterId || "") as StarterBlueprintId;
    let safeHealth = evaluatePlanHealthV2(safeBundle, safeEffectiveStarter);
    let rescuedApplied = 0;
    const rescuedChanged = new Set<"prd" | "roadmap" | "tasks" | "health">();
    const rescuedSkipped: string[] = [];
    const rescuedSyncLog: string[] = [...guardNotes];

    if (cjkBundle.cleanedCount > 0) rescuedChanged.add("health");

    const isSafeCandidate = (cur: HealthReport, cand: HealthReport): boolean => {
      const curKeys = new Set(cur.blockers.map((b) => `${b.code}:${b.targetId || ""}`));
      const newlyAdded = cand.blockers.filter((b) => !curKeys.has(`${b.code}:${b.targetId || ""}`));
      return newlyAdded.length === 0 && cand.blockers.length <= cur.blockers.length;
    };

    if (safeResponse.prd_meta_updates) {
      const trial = structuredClone(safeBundle);
      const trialMeta = applyPrdMetaUpdates(trial, safeResponse.prd_meta_updates);
      if (trialMeta.applied > 0) {
        const trialCascade = cascadeSyncPlanV2(trial, safeEffectiveStarter);
        if (isSafeCandidate(safeHealth, trialCascade.health)) {
          safeBundle = trialCascade.bundle;
          safeHealth = trialCascade.health;
          safeEffectiveStarter = trialCascade.effectiveStarterId;
          rescuedApplied += trialMeta.applied;
          rescuedChanged.add("prd");
          for (const st of trialCascade.changedStages) rescuedChanged.add(st);
          rescuedSyncLog.push(...trialCascade.syncLog);
        } else {
          rescuedSkipped.push("Perubahan metadata PRD ditolak Safety Guard karena memicu blocker baru.");
        }
      }
    }

    for (const patch of safeResponse.patches || []) {
      const trial = structuredClone(safeBundle);
      const singleRes = applySingleRefinePatch(trial, patch);
      if (!singleRes.ok || !singleRes.stage) {
        if (singleRes.skipReason) rescuedSkipped.push(singleRes.skipReason);
        continue;
      }
      const trialCascade = cascadeSyncPlanV2(trial, safeEffectiveStarter);
      if (isSafeCandidate(safeHealth, trialCascade.health)) {
        safeBundle = trialCascade.bundle;
        safeHealth = trialCascade.health;
        safeEffectiveStarter = trialCascade.effectiveStarterId;
        rescuedApplied++;
        rescuedChanged.add(singleRes.stage);
        for (const st of trialCascade.changedStages) rescuedChanged.add(st);
        rescuedSyncLog.push(...trialCascade.syncLog);
      } else {
        rescuedSkipped.push(
          `Patch ${patch.document}.${patch.collection}:${patch.target_id || "new"} ditolak Safety Guard (memicu blocker baru).`
        );
      }
    }

    if (safeHealth.score !== beforeHealth.score) rescuedChanged.add("health");

    const guardedReply =
      rescuedApplied > 0
        ? `${safeResponse.reply || "Sebagian revisi diterapkan secara aman."}\n\nSafety Guard otomatis melewati ${rescuedSkipped.length} patch AI yang berisiko memicu blocker baru agar skor Health tetap aman (${beforeHealth.score} -> ${safeHealth.score}).`
        : cjkBundle.cleanedCount > 0
          ? `Teks non-Latin/CJK nyasar sudah dibersihkan otomatis (${beforeHealth.score} -> ${safeHealth.score}), sementara patch AI lain ditahan Safety Guard karena berisiko memicu ${introducedBlockers.length} blocker baru. Untuk perbaikan Health lanjutan, klik tombol "Perbaiki Ini" atau "1-Klik Auto-Repair" di tab Health.`
          : `Safety Guard menahan perubahan AI karena patch yang dihasilkan justru memicu ${introducedBlockers.length} blocker baru (skor Health akan turun ${beforeHealth.score} -> ${cascaded.health.score}). Rencana proyekmu tetap aman tidak berubah. Untuk membereskan masalah Health secara bedah, klik tombol "Perbaiki Ini" atau "1-Klik Auto-Repair" langsung di tab Health.`;

    if (rescuedSkipped.length > 0) {
      rescuedSyncLog.push(
        `Safety Guard: menahan ${rescuedSkipped.length} patch berisiko agar skor Health tidak anjlok (${beforeHealth.score} -> ${cascaded.health.score}).`
      );
    }

    return {
      reply: guardedReply,
      bundle: safeBundle,
      health: safeHealth,
      diagrams: {
        sequence: buildSequenceMermaid(safeBundle.prd),
        erd: buildErdMermaid(safeBundle.prd)
      },
      appliedPatches: rescuedApplied,
      skippedPatches: rescuedSkipped,
      syncLog: rescuedSyncLog,
      changedStages: Array.from(rescuedChanged),
      beforeScore: beforeHealth.score,
      afterScore: safeHealth.score,
      effectiveStarterId: safeEffectiveStarter
    };
  }

  for (const st of cascaded.changedStages) changed.add(st);
  if (cascaded.health.score !== beforeHealth.score || cascaded.syncLog.length > 0) {
    changed.add("health");
  }

  const combinedSyncLog = [
    ...guardNotes,
    ...(safeResponse.sync_notes || []).filter(Boolean),
    ...cascaded.syncLog
  ];

  return {
    reply: safeResponse.reply || "Rencana proyek berhasil diperbarui dan disinkronkan.",
    bundle: cascaded.bundle,
    health: cascaded.health,
    diagrams: {
      sequence: buildSequenceMermaid(cascaded.bundle.prd),
      erd: buildErdMermaid(cascaded.bundle.prd)
    },
    appliedPatches,
    skippedPatches,
    syncLog: combinedSyncLog,
    changedStages: Array.from(changed),
    beforeScore: beforeHealth.score,
    afterScore: cascaded.health.score,
    effectiveStarterId: cascaded.effectiveStarterId
  };
}

/**
 * Deterministic Demo Refinement engine so users can test full Interactive Chat Refinement,
 * Cascade Auto-Sync (e.g. switch to localStorage zero-backend, add/remove features),
 * and Revision Rollback with 0 API key.
 */
export function buildDemoRefinement(userMessage: string, bundle: PlanBundle): RefinePatchResponse {
  const msg = userMessage.trim();
  const lower = msg.toLowerCase();
  const prd = bundle.prd;

  if (!prd) {
    return {
      reply: "PRD belum dibuat untuk sesi ini. Jalankan generator di halaman awal atau tab Plan Studio terlebih dahulu.",
      patches: [],
      sync_notes: []
    };
  }

  // Case A: Switch to client-side / localStorage / tanpa backend
  if (/(local\s*storage|tanpa\s+backend|zero[\s-]?backend|tanpa\s+database|tanpa\s+server|client[\s-]?side|static\s+web)/i.test(lower)) {
    return {
      reply:
        "Siap! Saya sudah mengubah arsitektur menjadi client-side penuh berbasis browser localStorage tanpa backend/database, lalu Cascade Auto-Sync otomatis menyelaraskan Skema Data, Kontrak API, Folder Tree, Tech Stack, dan seluruh Task agar tidak ada task backend yang tertinggal.",
      prd_meta_updates: {
        storage_mode: "local_storage",
        architecture_summary: `Arsitektur client-only ringan untuk ${prd.project_name} yang berjalan penuh di browser memakai localStorage untuk persistensi data lokal dan ekspor JSON/CSV tanpa server backend.`,
        starter_note: "Client-Only (Browser + LocalStorage)"
      },
      patches: [],
      sync_notes: ["Mode storage diubah ke local_storage sesuai permintaan user."]
    };
  }

  // Case B: Remove a feature
  if (/^(hapus|buang|hilangkan|remove|delete)\s+(fitur\s+)?/i.test(lower)) {
    const query = lower.replace(/^(hapus|buang|hilangkan|remove|delete)\s+(fitur\s+)?/i, "").trim();
    const targetFeat = prd.features.find(
      (f) =>
        normText(f.name).includes(query) ||
        query.includes(normText(f.name)) ||
        normText(f.id) === query
    );
    if (targetFeat && prd.features.length > 1) {
      const matchingReq = prd.requirements.find(
        (r) => normText(r.title) === normText(targetFeat.name)
      );
      const rmPatches: RefinePatchResponse["patches"] = [
        {
          document: "prd",
          collection: "features",
          action: "remove",
          target_id: targetFeat.id || targetFeat.name
        }
      ];
      if (matchingReq && prd.requirements.length > 1) {
        rmPatches.push({
          document: "prd",
          collection: "requirements",
          action: "remove",
          target_id: matchingReq.id
        });
      }
      return {
        reply: `Fitur "${targetFeat.name}" (${targetFeat.id || "fitur"}) sudah dihapus dari PRD. Cascade Auto-Sync juga langsung membersihkan referensi di Roadmap dan task terkait agar rencana tetap 100% sinkron.`,
        patches: rmPatches,
        sync_notes: [`Menghapus fitur "${targetFeat.name}" dan membersihkan referensi lintas tahap.`]
      };
    }
  }

  // Case C: Add a new feature / capability (default smart handler!)
  const cleanedName = msg
    .replace(/^(tolong\s+|coba\s+)?(tambah(kan)?|buat(kan)?|add|insert)\s+(fitur\s+)?/i, "")
    .replace(/[.?!]+$/, "")
    .trim();
  const featureTitle =
    cleanedName.length >= 3
      ? cleanedName.charAt(0).toUpperCase() + cleanedName.slice(1, 54)
      : "Ekspor Laporan & Integrasi Cepat";

  const nextFid = nextSequenceId(
    prd.features.map((f) => f.id),
    "F"
  );
  const nextRid = nextSequenceId(
    prd.requirements.map((r) => r.id),
    "R"
  );

  const patches: RefinePatchResponse["patches"] = [
    {
      document: "prd",
      collection: "features",
      action: "add",
      target_id: nextFid,
      object: {
        id: nextFid,
        name: featureTitle,
        summary: `Penambahan fitur "${featureTitle}" hasil revisi chat interaktif.`,
        goal: `Memenuhi kebutuhan tambahan pengguna: ${msg}`,
        done_when: [
          `Antarmuka "${featureTitle}" dapat diakses langsung dari alur utama`,
          `Fungsionalitas "${featureTitle}" teruji end-to-end tanpa error`
        ],
        priority: "high",
        phase: "Fase 2",
        sub_features: [
          {
            name: `Modul ${featureTitle}`,
            description: `Implementasi inti beserta validasi input untuk ${featureTitle}.`
          }
        ]
      }
    },
    {
      document: "prd",
      collection: "requirements",
      action: "add",
      target_id: nextRid,
      object: {
        id: nextRid,
        title: featureTitle,
        description: `Kebutuhan tambahan dari revisi chat: ${msg}`,
        acceptance_criteria: [
          `Given pengguna membuka ${prd.project_name}, When menjalankan ${featureTitle}, Then hasil tampil akurat tanpa error.`
        ],
        priority: "should",
        scope: "mvp"
      }
    }
  ];

  if (prd.storage_mode === "database" || prd.storage_mode === "hybrid") {
    const slug = slugifyKey(featureTitle).replace(/_/g, "-");
    patches.push({
      document: "prd",
      collection: "api_contracts",
      action: "add",
      target_id: `/api/${slug}`,
      object: {
        method: "POST",
        path: `/api/${slug}`,
        auth: "user",
        summary: `Endpoint pendukung fitur ${featureTitle}.`,
        request_body: JSON.stringify({ action: slug }),
        response_sample: JSON.stringify({ ok: true }),
        feature_ref: featureTitle
      }
    });
  }

  return {
    reply: `Fitur "${featureTitle}" (${nextFid}) dan requirement ${nextRid} sudah ditambahkan ke PRD. Cascade Auto-Sync juga langsung menautkannya ke Roadmap Milestone serta membuat Task implementasi baru sehingga Health tetap 0 Blocker.`,
    patches,
    sync_notes: [`Menambahkan ${nextFid} (${featureTitle}) dan menyelaraskannya ke Roadmap & Tasks.`]
  };
}

/**
 * Builds a lean, ID-aware system + user prompt for live BYOK AI chat refinement.
 */
export function buildRefinePrompt(
  userMessage: string,
  history: Array<{ role: string; content: string }>,
  bundle: PlanBundle,
  config: Partial<PlanConfig>
): PromptMessage[] {
  const prd = bundle.prd;
  const compactSnapshot = {
    project_name: prd?.project_name || config.projectName || "Proyek",
    storage_mode: prd?.storage_mode || "database",
    starter_note: prd?.starter_note || "tidak ada",
    features: (prd?.features || []).map((f) => ({ id: f.id, name: f.name, phase: f.phase })),
    requirements: (prd?.requirements || []).map((r) => ({ id: r.id, title: r.title, scope: r.scope })),
    entities: (prd?.data_schema || []).map((e) => e.entity),
    local_storage_keys: (prd?.local_storage_schema || []).map((l) => l.key),
    api_contracts: (prd?.api_contracts || []).map((a) => `${a.method} ${a.path}`),
    milestones: (bundle.roadmap?.milestones || []).map((m) => ({
      id: m.id,
      title: m.title,
      feature_refs: m.feature_refs
    })),
    tasks: (bundle.tasks?.tasks || []).map((t) => ({
      id: t.id,
      title: t.title,
      feature: t.feature,
      milestone_ref: t.milestone_ref,
      layer: t.layer
    }))
  };

  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 320)}`)
    .join("\n");

  const system = [
    "Kamu adalah Principal Product Architect PlanForge v2 yang bertugas merevisi rencana proyek (PRD, Roadmap, Tasks) berdasarkan permintaan chat user.",
    "Aturan WAJIB:",
    "1. Keluarkan HANYA JSON valid (tanpa markdown fence). STRICT LATIN-ONLY: DILARANG KERAS menyelipkan karakter CJK (Mandarin, Jepang, Korea) atau tanda baca full-width di field mana pun.",
    "2. Gunakan Bahasa Indonesia yang ringkas, jelas, dan teknis pada field `reply`.",
    "3. Lakukan perubahan secara sinkron lintas dokumen: jika menambah/menghapus fitur atau mengubah storage_mode/aturan bisnis/state machine, sertakan `prd_meta_updates` (termasuk field `blueprint_sop` bila arsitektur/SOP/state machine berubah) dan `patches` yang relevan untuk PRD, Roadmap, dan Tasks.",
    "4. Saat memakai `action: \"update\"`, HANYA isi field yang diubah dan JANGAN pernah mengosongkan `id`, `name`, `verification`, `acceptance_criteria`, atau `requirement_refs` yang sudah ada.",
    "5. Format output JSON WAJIB mengikuti struktur:",
    `{"reply":"Penjelasan singkat perubahan","prd_meta_updates":{"storage_mode":"...","blueprint_sop":{"state_machine_md":"..."}},"patches":[{"document":"prd|roadmap|tasks","collection":"features|requirements|non_functional|api_contracts|data_schema|local_storage_schema|folder_tree|tech_stack|milestones|tasks","action":"add|update|remove","target_id":"ID atau nama target","object":{}}],"sync_notes":["Ringkasan sinkronisasi 1"]}`,
    "6. Jangan mengubah hal yang tidak diminta user. Jika user hanya bertanya tanpa minta ubah dokumen, kembalikan patches: []."
  ].join("\n");

  const user = [
    `SNAPSHOT RENCANA AKTIF:\n${JSON.stringify(compactSnapshot)}`,
    recentHistory ? `RIWAYAT CHAT TERAKHIR:\n${recentHistory}` : "",
    `PERMINTAAN REVISI USER:\n${userMessage}`
  ]
    .filter(Boolean)
    .join("\n\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user }
  ];
}
