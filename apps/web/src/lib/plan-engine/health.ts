import { getStarterBlueprint } from "./starters.ts";
import { normId, normalizePlanV2 } from "./normalize.ts";
import {
  detectVerificationIssues,
  extractVerificationCwdPrefix,
  findUndeclaredNpmScripts,
  isScaffoldTask,
  NEEDS_BUILD_RE,
  validateTaskBehavior
} from "./worker-contract.ts";
import type {
  TaskItem,
  HealthIssue,
  HealthReport,
  PlanBundle,
  RepairPatchBundle,
  StarterBlueprintId
} from "./schema.ts";

const MANUAL_VERIFICATION_RE =
  /^(buka|lihat|cek manual|pastikan secara visual|amati|klik|scroll|coba manual|screenshot|uji manual|test manual)\b/i;
const CJK_RE = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
const CJK_STRIP_RE = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g;
const FULLWIDTH_PUNCT_MAP: Record<string, string> = {
  "\uFF0C": ", ",
  "\u3002": ". ",
  "\u3001": ", ",
  "\uFF1A": ": ",
  "\uFF1B": "; ",
  "\uFF08": " (",
  "\uFF09": ") ",
  "\uFF1F": "? ",
  "\uFF01": "! ",
  "\u300C": '"',
  "\u300D": '"',
  "\u300E": '"',
  "\u300F": '"',
  "\u3010": "[",
  "\u3011": "]"
};
const FULLWIDTH_PUNCT_RE = /[\uFF0C\u3002\u3001\uFF1A\uFF1B\uFF08\uFF09\uFF1F\uFF01\u300C\u300D\u300E\u300F\u3010\u3011]/g;
const BACKEND_TASK_RE =
  /\b(skema database|tabel database|migrasi database|endpoint api|route api|rest api|backend api|postgresql|mysql|sqlite|drizzle|prisma)\b/i;
const MEASURABLE_UNIT_RE =
  /[<>≤≥]=?\s*\d|\d+(?:\.\d+)?\s*%|\d+\s*[x×]\s*\d+|\d+(?:\.\d+)?\s*(ms|s|detik|menit|jam|hari|kb|mb|gb|persen|px|piksel|pixel|pt|rem|em|vw|vh|fps|hz|skor|score|poin|point|req|request|user|pengguna|transaksi|kali)\b|\b(minimal|maksimal|min|max|setidaknya|paling\s+(?:banyak|sedikit|lama)|kurang\s+dari|lebih\s+dari|di\s+bawah|di\s+atas|hingga|sampai|at\s+least|at\s+most|under|below|above|score|skor|lighthouse)\s+\d+|\b(0|nol|zero|tanpa|tidak\s+ada)\s+(error|galat|crash|bug|warning|kebocoran|downtime|duplikasi)\b|\bwcag\s*[\d.]*\s*(a|aa|aaa)\b/i;

/**
 * Strips stray CJK ideographs/kana/hangul and converts full-width East Asian punctuation
 * leaked by Chinese-pretrained LLMs (e.g. MiniMax, Qwen, DeepSeek, Kimi) into clean Latin text.
 */
export function sanitizeStrayCjkText(text: string): { text: string; changed: boolean } {
  if (!text || (!CJK_RE.test(text) && !FULLWIDTH_PUNCT_RE.test(text))) {
    return { text, changed: false };
  }
  const replaced = text
    .replace(FULLWIDTH_PUNCT_RE, (ch) => FULLWIDTH_PUNCT_MAP[ch] || " ")
    .replace(CJK_STRIP_RE, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
  return { text: replaced, changed: replaced !== text };
}

/**
 * Recursively cleans stray CJK tokens from any parsed plan document or bundle.
 */
export function sanitizeStrayCjkDeep<T>(value: T): { value: T; cleanedCount: number } {
  let cleanedCount = 0;
  function walk(node: unknown): unknown {
    if (typeof node === "string") {
      const res = sanitizeStrayCjkText(node);
      if (res.changed) cleanedCount++;
      return res.text;
    }
    if (Array.isArray(node)) {
      return node.map(walk);
    }
    if (node && typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        out[k] = ["verification", "behavior", "depends_on"].includes(k) ? v : walk(v);
      }
      return out;
    }
    return node;
  }
  return { value: walk(value) as T, cleanedCount };
}

const UNSAFE_SHELL_RULES: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(curl|wget|iwr|invoke-webrequest)\b[^|;&\n]*\|\s*(sh|bash|zsh|cmd|pwsh|powershell|iex|invoke-expression)\b/i,
    reason: "mengunduh dan langsung mengeksekusi skrip jarak jauh melalui pipe"
  },
  {
    pattern: /\b(invoke-expression|iex)\s*(\(|\$|["'`])/i,
    reason: "menjalankan evaluasi perintah dinamis PowerShell (Invoke-Expression/iex)"
  },
  {
    pattern: /\b(powershell|pwsh)\b[^\n]*\s-(enc|encodedcommand)\b/i,
    reason: "menjalankan perintah PowerShell terenkode (-EncodedCommand)"
  },
  {
    pattern: /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+(\/(\s|$)|~(\/|\s|$)|\*(\s|$))|\brm\s+-[a-z]*f[a-z]*r[a-z]*\s+(\/(\s|$)|~(\/|\s|$)|\*(\s|$))/i,
    reason: "menghapus direktori root/home secara destruktif (rm -rf)"
  },
  {
    pattern: /\b(rd|rmdir|del)\s+[^\n]*\/[sqf][^\n]*[a-z]:\\|\bremove-item\b[^\n]*-recurse[^\n]*[a-z]:\\/i,
    reason: "menghapus drive/direktori Windows secara destruktif"
  },
  {
    pattern: /\b(mkfs\.[a-z0-9]+|dd\s+if=|format\s+[a-z]:|shutdown\s+(\/[sr]|-[hr]))\b/i,
    reason: "perintah sistem/disk berbahaya (mkfs/dd/format/shutdown)"
  }
];

/**
 * Shell Safety Guard: catches prompt-injected or destructive shell commands before worker execution.
 */
export function detectUnsafeShellCommand(cmd: string): string | null {
  const text = String(cmd || "").trim();
  if (!text) return null;
  for (const rule of UNSAFE_SHELL_RULES) {
    if (rule.pattern.test(text)) {
      return rule.reason;
    }
  }
  return null;
}

function findDependencyCycle(edges: Array<[string, string[]]>): string[] {
  const graph = new Map(edges);
  const stack: string[] = [];
  const onStack = new Set<string>();
  const visited = new Set<string>();

  function dfs(node: string): string[] | null {
    if (onStack.has(node)) {
      return stack.slice(stack.indexOf(node)).concat(node);
    }
    if (visited.has(node)) return null;
    visited.add(node);
    onStack.add(node);
    stack.push(node);
    for (const next of graph.get(node) || []) {
      const cyc = dfs(next);
      if (cyc) return cyc;
    }
    stack.pop();
    onStack.delete(node);
    return null;
  }

  for (const [node] of graph) {
    const cyc = dfs(node);
    if (cyc) return cyc;
  }
  return [];
}

/**
 * Smart Health v2: separates true structural/sync BLOCKERS (red) from advisory SUGGESTIONS (amber).
 * Zero brittle false positives on Next.js filenames (page.tsx/route.ts), Indonesian vs English field names,
 * or non-Node stacks.
 */
export function evaluatePlanHealthV2(
  bundle: PlanBundle,
  starterId?: StarterBlueprintId | string
): HealthReport {
  const blockers: HealthIssue[] = [];
  const suggestions: HealthIssue[] = [];
  let seq = 1;
  const push = (
    severity: "blocker" | "suggestion",
    code: string,
    stage: HealthIssue["stage"],
    message: string,
    fixHint: string,
    targetId?: string
  ) => {
    const entry: HealthIssue = {
      id: `H-${String(seq++).padStart(3, "0")}`,
      severity,
      code,
      stage,
      targetId,
      message,
      fixHint
    };
    if (severity === "blocker") blockers.push(entry);
    else suggestions.push(entry);
  };

  const prd = bundle.prd;
  const roadmap = bundle.roadmap;
  const tasksDoc = bundle.tasks;
  const reqs = prd?.requirements || [];
  const feats = prd?.features || [];
  const milestones = roadmap?.milestones || [];
  const tasks = tasksDoc?.tasks || [];

  if (bundle.brief) {
    const briefText = [
      bundle.brief.project_name,
      bundle.brief.one_liner,
      bundle.brief.first_win,
      bundle.brief.brief,
      ...(bundle.brief.questions || []).map((q) => `${q.question} ${(q.options || []).join(" ")}`),
      ...(bundle.brief.ai_questions || []).map((q) => `${q.question} ${(q.options || []).join(" ")}`)
    ].join(" ");
    if (CJK_RE.test(briefText)) {
      push(
        "blocker",
        "stray-cjk",
        "prd",
        "Brief/Discovery mengandung karakter non-Latin/CJK nyasar dari respons AI.",
        "Buat ulang tahap Brief atau bersihkan teks agar murni sesuai bahasa proyek."
      );
    }
  }

  if (!prd) {
    push("blocker", "missing-prd", "prd", "Dokumen PRD belum dibuat.", "Jalankan tahap PRD terlebih dahulu.");
  } else {
    if (!reqs.length) {
      push("blocker", "empty-requirements", "prd", "PRD belum memiliki requirements fungsional.", "Tambahkan minimal 4-6 requirement (R-001 dst).");
    }
    if (!feats.length) {
      push("blocker", "empty-features", "prd", "PRD belum memiliki daftar fitur utama.", "Tambahkan 4-8 fitur inti agar Roadmap dan Task bisa terstruktur.");
    }

    // Duplicate requirement IDs & CJK guard across PRD + Blueprint SOP
    const sopText = prd.blueprint_sop
      ? Object.values(prd.blueprint_sop).join(" ")
      : "";
    const prdText = [
      prd.project_name,
      prd.one_liner,
      prd.summary,
      prd.first_win,
      sopText,
      ...feats.map((f) => `${f.name} ${f.summary} ${f.goal}`),
      ...reqs.map((r) => `${r.title} ${r.description}`)
    ].join(" ");
    if (CJK_RE.test(prdText)) {
      push(
        "blocker",
        "stray-cjk",
        "prd",
        "Dokumen PRD mengandung karakter non-Latin/CJK nyasar dari respons AI.",
        "Bersihkan teks PRD atau jalankan Auto-Repair agar konsisten dengan bahasa proyek."
      );
    }

    const reqIdSet = new Set<string>();
    for (const r of reqs) {
      const id = normId(r.id, "R");
      if (reqIdSet.has(id)) {
        push("blocker", "duplicate-req-id", "prd", `ID requirement duplikat: ${id}.`, "Beri ID unik berurutan pada setiap requirement.", id);
      }
      reqIdSet.add(id);
    }

    // Starter stack conflict check
    const starter = getStarterBlueprint(starterId);
    if (starter) {
      const stackText = (prd.tech_stack || [])
        .map((t) => `${t.layer} ${t.decision}`)
        .join("; ");
      for (const forbidden of starter.forbiddenSubstitutions) {
        const hit = forbidden.exec(stackText);
        if (hit) {
          push(
            "blocker",
            "starter-conflict",
            "prd",
            `Tech stack PRD menyebut "${hit[0]}" yang bertentangan dengan starter terkunci "${starter.name}".`,
            "Selaraskan tech_stack dengan starter terpilih atau lepas kunci starter."
          );
          break;
        }
      }
    }

    // Schema rigor: catch table-name-only gaps (like competitor's Raf Store)
    if (prd.storage_mode === "database" || prd.storage_mode === "hybrid") {
      if (!prd.data_schema.length) {
        push(
          "blocker",
          "missing-data-schema",
          "prd",
          `storage_mode adalah "${prd.storage_mode}" tetapi data_schema masih kosong.`,
          "Tambahkan entitas tabel lengkap dengan kolom, tipe data, dan PK/FK."
        );
      } else {
        for (const entity of prd.data_schema) {
          if (!entity.fields || entity.fields.length < 2) {
            push(
              "blocker",
              "incomplete-schema",
              "prd",
              `Tabel "${entity.entity}" belum memiliki definisi kolom yang lengkap (${entity.fields?.length || 0} kolom).`,
              "Tambahkan kolom lengkap (id PK, kolom bisnis inti, created_at) beserta tipe data.",
              entity.entity
            );
          }
        }
      }
      if (!prd.api_contracts.length) {
        push(
          "suggestion",
          "missing-api-contracts",
          "prd",
          "Kontrak API (api_contracts) belum terisi untuk proyek berbasis backend.",
          "Tambahkan daftar endpoint GET/POST/PUT/DELETE beserta auth & contoh payload."
        );
      }
    }

    if (prd.storage_mode === "local_storage" && !prd.local_storage_schema.length) {
      push(
        "suggestion",
        "missing-local-storage-schema",
        "prd",
        "storage_mode adalah local_storage tetapi local_storage_schema masih kosong.",
        "Tambahkan key penyimpanan lokal + contoh payload JSON agar agen coding tidak menebak struktur."
      );
    }

    if (!prd.first_win?.trim()) {
      push("suggestion", "missing-first-win", "prd", "PRD belum menyebut 'Kemenangan Pertama' (First Win).", "Tambahkan 1 kalimat target hasil pertama yang langsung bisa dicoba user.");
    }
    if (!prd.folder_tree.length) {
      push("suggestion", "missing-folder-tree", "prd", "Folder Blueprint (folder_tree) masih kosong.", "Tambahkan peta file/folder inti agar struktur kode konsisten lintas task.");
    }
    if (
      (prd.storage_mode === "database" || prd.storage_mode === "hybrid") &&
      (!prd.blueprint_sop?.conflict_matrix_md?.trim() || !prd.blueprint_sop?.pro_builder_sop_md?.trim())
    ) {
      push(
        "suggestion",
        "missing-blueprint-sop",
        "prd",
        `Proyek dengan storage_mode="${prd.storage_mode}" belum memiliki dokumen Blueprint & SOP lengkap (pro_builder_sop_md / conflict_matrix_md).`,
        "Jalankan tahap Blueprint & SOP untuk mengunci gembok data, state machine, dan simulasi konflik."
      );
    }
    for (const nf of prd.non_functional || []) {
      if (!MEASURABLE_UNIT_RE.test(nf.target || "")) {
        push(
          "suggestion",
          "unmeasurable-nfr",
          "prd",
          `${nf.id}: target non-fungsional "${nf.target}" belum mencantumkan angka & satuan terukur.`,
          "Gunakan angka terukur seperti '< 1.5 detik', '60 FPS', atau '< 200ms'.",
          nf.id
        );
      }
    }
  }

  // Roadmap checks
  const featNames = new Set(feats.map((f) => f.name.trim().toLowerCase()));
  const reqIdSet = new Set(reqs.map((r) => normId(r.id, "R")));
  const milestoneIds = new Set<string>();
  for (const m of milestones) {
    const mid = normId(m.id, "M");
    if (milestoneIds.has(mid)) {
      push("blocker", "duplicate-milestone-id", "roadmap", `ID milestone duplikat: ${mid}.`, "Pastikan setiap milestone punya ID M-001 dst yang unik.", mid);
    }
    milestoneIds.add(mid);
    for (const r of m.requirement_refs || []) {
      const nr = normId(r, "R");
      if (reqIdSet.size && !reqIdSet.has(nr)) {
        push("blocker", "unknown-milestone-req", "roadmap", `${mid} merujuk requirement "${r}" yang tidak ada di PRD.`, "Gunakan ID requirement resmi dari PRD.", mid);
      }
    }
    for (const f of m.feature_refs || []) {
      if (featNames.size && !featNames.has(f.trim().toLowerCase())) {
        push("blocker", "unknown-milestone-feature", "roadmap", `${mid} merujuk fitur "${f}" yang tidak ada di PRD.`, "Cocokkan nama fitur persis dengan prd.features.", mid);
      }
    }
  }

  // Task & Cross-Document Sync checks (mirrored with worker.mjs auditPlan!)
  if (prd && !tasks.length) {
    push("blocker", "empty-tasks", "tasks", "Belum ada daftar task eksekusi.", "Jalankan tahap Task List terlebih dahulu.");
  }

  if (tasks.length) {
    const firstTask = tasks[0];
    if (normId(firstTask.id, "T") !== "T-001") {
      push(
        "blocker",
        "first-task-not-t001",
        "tasks",
        `Task pertama ber-ID ${firstTask.id}, bukan T-001.`,
        "Urutkan kembali ID task mulai dari T-001.",
        firstTask.id
      );
    }
    if (!isScaffoldTask(firstTask) && NEEDS_BUILD_RE.test(String(firstTask.verification || ""))) {
      push(
        "blocker",
        "missing-scaffold",
        "tasks",
        `${firstTask.id} ("${firstTask.title}") bukan task scaffold padahal membutuhkan build; worker.mjs akan menolaknya pada folder kosong.`,
        "Tambahkan task T-001 scaffold (package.json, .gitignore, konfigurasi build) atau klik Connect agar otomatis ditambahkan.",
        firstTask.id
      );
    }
  }

  const cwdPrefixes = new Map<string, string[]>();
  const seenTasks = new Set<string>();
  const coveredReqs = new Set<string>();
  const featureTaskCount = new Map<string, number>();
  for (const f of feats) featureTaskCount.set(f.name.trim().toLowerCase(), 0);

  const isClientOnly = prd?.storage_mode === "local_storage" || prd?.storage_mode === "stateless";

  for (const t of tasks) {
    const tid = normId(t.id, "T");
    if (seenTasks.has(tid)) {
      push("blocker", "duplicate-task-id", "tasks", `ID task duplikat: ${tid}.`, "Beri ID unik berurutan pada setiap task.", tid);
    }

    const fKey = (t.feature || "").trim().toLowerCase();
    if (!fKey) {
      push("blocker", "missing-task-feature", "tasks", `${tid}: belum memiliki nama fitur.`, "Isi field feature sesuai prd.features.", tid);
    } else if (featNames.size && !featNames.has(fKey)) {
      push("blocker", "unknown-task-feature", "tasks", `${tid}: fitur "${t.feature}" tidak ditemukan di prd.features.`, "Cocokkan nama feature persis dengan PRD.", tid);
    } else {
      featureTaskCount.set(fKey, (featureTaskCount.get(fKey) || 0) + 1);
    }

    if (milestoneIds.size && t.milestone_ref && !milestoneIds.has(normId(t.milestone_ref, "M"))) {
      push("blocker", "unknown-task-milestone", "tasks", `${tid}: milestone_ref "${t.milestone_ref}" tidak ada di Roadmap.`, "Gunakan ID milestone valid dari Roadmap.", tid);
    }

    if (!t.requirement_refs?.length) {
      push("blocker", "missing-task-req", "tasks", `${tid}: tidak merujuk requirement PRD mana pun.`, "Tambahkan minimal 1 requirement_ref yang relevan.", tid);
    } else {
      for (const r of t.requirement_refs) {
        const nr = normId(r, "R");
        if (reqIdSet.size && !reqIdSet.has(nr)) {
          push("blocker", "unknown-task-req", "tasks", `${tid}: requirement_ref "${r}" tidak ada di PRD.`, "Ganti dengan ID requirement resmi dari PRD.", tid);
        } else {
          coveredReqs.add(nr);
        }
      }
    }

    for (const dep of t.depends_on || []) {
      const nd = normId(dep, "T");
      if (!seenTasks.has(nd)) {
        push("blocker", "invalid-dependency", "tasks", `${tid}: depends_on "${dep}" belum ada di task sebelumnya.`, "Pastikan dependensi hanya merujuk task bernomor lebih kecil.", tid);
      }
    }

    const ver = String(t.verification || "").trim();
    const cwdPrefix = extractVerificationCwdPrefix(ver);
    if (!cwdPrefixes.has(cwdPrefix)) cwdPrefixes.set(cwdPrefix, []);
    cwdPrefixes.get(cwdPrefix)!.push(tid);

    if (!ver) {
      push("blocker", "empty-verification", "tasks", `${tid}: perintah verification masih kosong.`, "Isi 1 perintah terminal nyata (mis. npm run typecheck && npm test).", tid);
    } else if (MANUAL_VERIFICATION_RE.test(ver)) {
      push("blocker", "manual-verification", "tasks", `${tid}: verification berupa instruksi manual ("${ver.slice(0, 50)}").`, "Ganti dengan perintah otomatis di terminal (test/build/typecheck).", tid);
    } else {
      const unsafeReason = detectUnsafeShellCommand(ver);
      if (unsafeReason) {
        push(
          "blocker",
          "unsafe-verification-cmd",
          "tasks",
          `${tid}: perintah verification ditolak karena berbahaya (${unsafeReason}).`,
          "Ganti dengan perintah build/test proyek yang aman (mis. npm test atau npm run build).",
          tid
        );
      } else {
        const verIssues = detectVerificationIssues(ver);
        if (verIssues.length) {
          push(
            "blocker",
            "invalid-verification",
            "tasks",
            `${tid}: ${verIssues[0]}`,
            "Gunakan perintah shell yang benar-benar bisa gagal bila error, tanpa || true / ; echo, dan gunakan kutip dua di Windows.",
            tid
          );
        }
      }
    }

    const behaviorServerCmd = t.behavior?.server?.cmd || "";
    const unsafeServerReason = detectUnsafeShellCommand(behaviorServerCmd);
    if (unsafeServerReason) {
      push(
        "blocker",
        "unsafe-verification-cmd",
        "tasks",
        `${tid}: perintah behavior.server.cmd ditolak karena berbahaya (${unsafeServerReason}).`,
        "Gunakan perintah dev/preview server proyek yang aman (mis. npm run dev -- --host 127.0.0.1 --port 5173).",
        tid
      );
    }

    // Worker UI Behavior Contract (matches worker.mjs audit_plan 100%)
    const behaviorIssues = validateTaskBehavior(t);
    if (behaviorIssues.length) {
      push(
        "blocker",
        "missing-ui-behavior",
        "tasks",
        `${tid}: ${behaviorIssues[0]}`,
        "Periksa url, server, dan checks. Worker memerlukan assertion yang valid.",
        tid
      );
    }

    // Critical Cross-Document Desync Guard (fixes competitor's Game 3D bug!)
    if (isClientOnly) {
      const taskText = `${t.title} ${t.description} ${(t.files_or_areas || []).join(" ")}`;
      if (t.layer === "api" || BACKEND_TASK_RE.test(taskText)) {
        push(
          "blocker",
          "storage-desync",
          "sync",
          `${tid} ("${t.title}") menyebut backend/database padahal PRD berstatus storage_mode="${prd?.storage_mode}".`,
          "Hapus task backend/DB ini atau ubah ke penyimpanan localStorage agar sinkron dengan PRD.",
          tid
        );
      }
    }

    // Stray CJK check
    const combinedText = `${t.title} ${t.description} ${t.agent_prompt || ""} ${t.agent_hint} ${(t.acceptance_criteria || []).join(" ")}`;
    if (CJK_RE.test(combinedText)) {
      push("blocker", "stray-cjk", "tasks", `${tid}: terdapat karakter CJK nyasar pada teks task.`, "Bersihkan teks task ke Bahasa Indonesia/Inggris yang konsisten.", tid);
    }

    // Helpful non-blocking suggestions
    if ((t.files_or_areas || []).length > 6) {
      push("suggestion", "large-task-scope", "tasks", `${tid}: menyentuh ${t.files_or_areas.length} file/area; pertimbangkan dipecah agar lebih fokus untuk 1 sesi agen.`, "Ideal 1-5 file per task.", tid);
    }
    if (!t.agent_prompt?.trim()) {
      push("suggestion", "missing-agent-prompt", "tasks", `${tid}: belum memiliki prompt siap tempel (agent_prompt).`, "Isi 4-8 kalimat resep eksekusi lengkap untuk agen coding.", tid);
    } else if (t.agent_prompt.trim().length < 40) {
      push(
        "suggestion",
        "shallow-agent-prompt",
        "tasks",
        `${tid}: agent_prompt terlalu dangkal (${t.agent_prompt.trim().length} karakter) sehingga agen eksekutor rawan menebak kontrak.`,
        "Lengkapi agent_prompt menjadi 4-8 kalimat yang menyebut file/kontrak data/API, aturan SOP, dan skenario uji.",
        tid
      );
    }

    seenTasks.add(tid);
  }

  if (cwdPrefixes.size > 1) {
    const detail = [...cwdPrefixes].map(([p, ids]) => `"${p}" (${ids.join(", ")})`).join("; ");
    push(
      "blocker",
      "inconsistent-verification-cwd",
      "tasks",
      `Perintah verification memakai asumsi folder kerja (cd) yang tidak konsisten antar task: ${detail}.`,
      "Samakan seluruh perintah verification agar berjalan dari root proyek."
    );
  }

  for (const miss of findUndeclaredNpmScripts(tasks)) {
    push(
      "blocker",
      "missing-npm-script",
      "tasks",
      `${miss.taskId}: skrip npm "${miss.scriptName}" tidak standar dan belum dideklarasikan di package.json oleh task ini atau dependensinya.`,
      `Ganti ke skrip standar (npm run build / npm test) atau tambahkan package.json ke files_or_areas beserta rencana penambahan skrip "${miss.scriptName}".`,
      miss.taskId
    );
  }

  // Coverage checks
  const mvpReqs = reqs.filter((r) => r.scope === "mvp" || r.priority === "must");
  if (tasks.length) {
    for (const r of mvpReqs) {
      const id = normId(r.id, "R");
      if (!coveredReqs.has(id)) {
        push("blocker", "uncovered-mvp-req", "sync", `Requirement MVP ${id} ("${r.title}") belum dicakup task mana pun.`, "Tambahkan requirement_ref ini ke task terkait atau buat task baru.", id);
      }
    }
    for (const f of feats) {
      if ((featureTaskCount.get(f.name.trim().toLowerCase()) || 0) === 0) {
        push("blocker", "uncovered-feature", "sync", `Fitur "${f.name}" belum memiliki task implementasi.`, "Tambahkan minimal 1 task untuk fitur ini.", f.id || f.name);
      }
    }
  }

  const cycle = findDependencyCycle(tasks.map((t) => [normId(t.id, "T"), (t.depends_on || []).map((d) => normId(d, "T"))]));
  if (cycle.length) {
    push("blocker", "dependency-cycle", "tasks", `Ditemukan siklus dependensi task: ${cycle.join(" -> ")}.`, "Putus siklus agar urutan task berupa DAG satu arah.");
  }

  const score = Math.max(0, 100 - blockers.length * 15 - Math.min(10, suggestions.length * 2));
  const ready = blockers.length === 0 && tasks.length > 0 && Boolean(prd);
  const label = !prd
    ? "Belum ada rencana"
    : ready
      ? suggestions.length
        ? "Siap dieksekusi (ada saran opsional)"
        : "Siap dieksekusi · 100% Sinkron"
      : `Perlu perbaikan (${blockers.length} blocker)`;

  return {
    ready,
    score,
    label,
    blockers,
    suggestions,
    stats: {
      features: feats.length,
      requirementsMvp: mvpReqs.length,
      milestones: milestones.length,
      tasks: tasks.length,
      apiContracts: prd?.api_contracts?.length || 0,
      entities: prd?.data_schema?.length || prd?.local_storage_schema?.length || 0
    }
  };
}

function applyRawPatches(bundle: PlanBundle, patchBundle: RepairPatchBundle): { bundle: PlanBundle; applied: number; skipped: string[] } {
  const next: PlanBundle = structuredClone(bundle);
  let applied = 0;
  const skipped: string[] = [];

  for (const patch of patchBundle.patches || []) {
    const doc = next[patch.document] as Record<string, unknown> | null | undefined;
    if (!doc) {
      skipped.push(`Dokumen ${patch.document} belum ada`);
      continue;
    }
    const coll = doc[patch.collection];
    if (!Array.isArray(coll)) {
      skipped.push(`Koleksi ${patch.document}.${patch.collection} bukan array`);
      continue;
    }

    const matchIndex = coll.findIndex((item) => {
      if (!item || typeof item !== "object") return false;
      const rec = item as Record<string, unknown>;
      const target = String(patch.target_id || "").trim().toLowerCase();
      if (!target) return false;
      return (
        String(rec.id || "").trim().toLowerCase() === target ||
        String(rec.entity || "").trim().toLowerCase() === target ||
        String(rec.name || "").trim().toLowerCase() === target ||
        String(rec.key || "").trim().toLowerCase() === target
      );
    });

    if (patch.document === "tasks" && matchIndex >= 0) {
      const original = coll[matchIndex] as TaskItem;
      const changes = patch.object as Partial<TaskItem> | undefined;
      const changed = (["id", "verification", "behavior", "depends_on", "acceptance_criteria"] as const).some(key =>
        changes && key in changes && original[key] && JSON.stringify(original[key]) !== JSON.stringify(changes[key])
      );
      if (patch.action === "remove" || changed) {
        skipped.push(original.id + ": tinjau perubahan kontrak secara manual di Tasks.");
        continue;
      }
    }

    if (patch.action === "remove") {
      if (matchIndex >= 0) {
        coll.splice(matchIndex, 1);
        applied++;
      } else {
        skipped.push(`Target hapus tidak ditemukan: ${patch.target_id}`);
      }
      continue;
    }

    if (!patch.object || typeof patch.object !== "object") {
      skipped.push(`Patch ${patch.target_id} tidak punya object`);
      continue;
    }

    if (patch.action === "update" && matchIndex >= 0) {
      coll[matchIndex] = { ...(coll[matchIndex] as Record<string, unknown>), ...patch.object };
      applied++;
    } else if (patch.action === "add" || (patch.action === "update" && matchIndex < 0)) {
      coll.push(patch.object);
      applied++;
    }
  }

  return { bundle: normalizePlanV2(next).bundle, applied, skipped };
}

/**
 * Applies AI repair patches with automatic Cherry-Pick Rescue:
 * If the full batch introduces a new blocker or fails to improve health (or eliminate a target issue),
 * each patch is tested individually so valid fixes are kept instead of rolling everything back to 0.
 */
export function applyRepairPatchesV2(
  bundle: PlanBundle,
  patchBundle: RepairPatchBundle,
  starterId?: StarterBlueprintId | string,
  options?: { targetIssue?: HealthIssue | null; allowSuggestionOnly?: boolean }
): {
  bundle: PlanBundle;
  health: HealthReport;
  applied: number;
  skipped: string[];
  beforeBlockers: number;
  afterBlockers: number;
} {
  const baseNormalized = normalizePlanV2(bundle).bundle;
  const before = evaluatePlanHealthV2(baseNormalized, starterId);
  const targetKey = options?.targetIssue
    ? `${options.targetIssue.code}:${options.targetIssue.targetId || ""}`
    : "";

  const isImproved = (cur: HealthReport, next: HealthReport): boolean => {
    const curCodes = new Set(cur.blockers.map((b) => `${b.code}:${b.targetId || ""}`));
    if (next.blockers.length > cur.blockers.length) return false;
    if (next.blockers.some((b) => !curCodes.has(`${b.code}:${b.targetId || ""}`))) return false;
    if (next.blockers.length < cur.blockers.length) return true;
    if (targetKey) {
      const allNext = [...next.blockers, ...next.suggestions].map(
        (i) => `${i.code}:${i.targetId || ""}`
      );
      if (!allNext.includes(targetKey) && next.score >= cur.score) return true;
    }
    if (options?.allowSuggestionOnly && next.suggestions.length < cur.suggestions.length && next.score >= cur.score) {
      return true;
    }
    return false;
  };

  const batchResult = applyRawPatches(baseNormalized, patchBundle);
  const batchHealth = evaluatePlanHealthV2(batchResult.bundle, starterId);

  if (batchResult.applied > 0 && isImproved(before, batchHealth)) {
    return {
      bundle: batchResult.bundle,
      health: batchHealth,
      applied: batchResult.applied,
      skipped: batchResult.skipped,
      beforeBlockers: before.blockers.length,
      afterBlockers: batchHealth.blockers.length
    };
  }

  // Cherry-pick rescue one patch at a time
  let currentBundle = baseNormalized;
  let currentHealth = before;
  let totalApplied = 0;
  const skipped: string[] = [];

  for (const single of patchBundle.patches || []) {
    const attempt = applyRawPatches(currentBundle, { patches: [single] });
    if (!attempt.applied) {
      skipped.push(...attempt.skipped);
      continue;
    }
    const nextHealth = evaluatePlanHealthV2(attempt.bundle, starterId);
    if (isImproved(currentHealth, nextHealth)) {
      currentBundle = attempt.bundle;
      currentHealth = nextHealth;
      totalApplied += attempt.applied;
    } else {
      skipped.push(`Patch ${single.document}.${single.collection}:${single.target_id || "new"} dilewati (tidak memperbaiki masalah)`);
    }
  }

  return {
    bundle: currentBundle,
    health: currentHealth,
    applied: totalApplied,
    skipped,
    beforeBlockers: before.blockers.length,
    afterBlockers: currentHealth.blockers.length
  };
}
