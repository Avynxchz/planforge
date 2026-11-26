import { ensureWorkerReadyPlan } from "./connect-bundle.ts";
import { detectDomainPack, getDomainPack } from "./domains.ts";
import { evaluatePlanHealthV2 } from "./health.ts";
import {
  extractJson,
  normalizePlanV2,
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "./normalize.ts";
import { buildMasterSystemPrompt, estimateScopeProfile } from "./prompts.ts";
import type {
  DomainPackId,
  HealthReport,
  PlanBundle,
  PlanConfig
} from "./schema.ts";
import { getStarterBlueprint } from "./starters.ts";

export interface WebChatProvider {
  id: string;
  label: string;
  badge: string;
  url: string;
  note: string;
}

export const WEBCHAT_PROVIDERS: WebChatProvider[] = [
  {
    id: "claude",
    label: "Claude.ai",
    badge: "Sonnet / Opus",
    url: "https://claude.ai/new",
    note: "Arsitektur & kualitas kode sangat tajam"
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    badge: "V3 / R1",
    url: "https://chat.deepseek.com/",
    note: "Gratis, reasoning panjang & JSON rapi"
  },
  {
    id: "kimi",
    label: "Kimi",
    badge: "K-Series",
    url: "https://www.kimi.com/",
    note: "Context panjang, kuat untuk full-stack"
  },
  {
    id: "qwen",
    label: "Qwen Chat",
    badge: "Qwen Max / Coder",
    url: "https://chat.qwen.ai/",
    note: "Gratis, sangat kuat di spesifikasi teknis"
  },
  {
    id: "chatgpt",
    label: "ChatGPT",
    badge: "GPT / o-Series",
    url: "https://chatgpt.com/",
    note: "Serba bisa untuk produk & UX"
  },
  {
    id: "gemini",
    label: "Gemini Web",
    badge: "Gemini Pro",
    url: "https://gemini.google.com/app",
    note: "Cepat & output panjang anti-potong"
  },
  {
    id: "glm",
    label: "GLM (Z.ai)",
    badge: "GLM Flagship",
    url: "https://chat.z.ai/",
    note: "Alternatif gratis kuat untuk coding"
  }
];

export const WEBCHAT_START_MARKER = "<<<PLANFORGE_JSON_START>>>";
export const WEBCHAT_END_MARKER = "<<<PLANFORGE_JSON_END>>>";

const ONE_SHOT_SCHEMA = {
  brief: {
    project_name: "string",
    one_liner: "string (1 kalimat nilai produk)",
    domain_pack: "web-fullstack|pos-fnb|mobile-app|game-3d|ai-cli-api|landing-static",
    audience: "string",
    first_win: "string",
    brief: "string (<=140 kata)",
    primary_workflows: ["string"],
    assumptions: [{ text: "string", confidence: "high|medium|low", validate: "string" }],
    defaults_chosen: [{ question: "string", decision: "string", reason: "string" }],
    cut_from_mvp: ["string"],
    success_signals: ["string"],
    questions: [],
    ai_questions: [],
    user_answers: [{ question_id: "Q-001", question: "string", answer: "string" }]
  },
  prd: {
    version: "1.0",
    project_name: "string",
    one_liner: "string",
    summary: "string (<=160 kata)",
    first_win: "string",
    storage_mode: "database|local_storage|hybrid|stateless",
    problem: { statement: "string", who: "string", current_alternatives: ["string"] },
    personas: [{ name: "string", role: "string", goals: ["string"], pains: ["string"] }],
    goals: ["string"],
    non_goals: ["string"],
    requirements: [
      {
        id: "R-001",
        title: "string",
        description: "string",
        acceptance_criteria: ["Given/When/Then terukur"],
        priority: "must|should|could",
        scope: "mvp|v2"
      }
    ],
    non_functional: [{ id: "N-001", category: "Performance|Security|Reliability|UX", title: "string", target: "angka terukur" }],
    features: [
      {
        id: "F-001",
        name: "Nama Fitur 2-4 kata",
        summary: "string ringkas",
        goal: "tujuan user",
        done_when: ["3-4 kriteria selesai konkret"],
        priority: "high|medium|low",
        phase: "Fase 1",
        sub_features: [{ name: "string", description: "string singkat" }]
      }
    ],
    flows: [{ name: "A. Nama alur", actor: "User|Admin|Kasir", phase_ref: "Fase 1", steps: ["langkah berurut"] }],
    architecture_summary: "string (arsitektur sistem + DESIGN DIRECTION: mood, palet hex, tipografi, layout)",
    data_schema: [
      {
        entity: "nama_tabel",
        description: "kegunaan",
        fields: [{ name: "id", type: "UUID", constraints: "PK", note: "" }],
        relations: [{ target: "tabel_lain", type: "1:N", via: "foreign_key_id" }]
      }
    ],
    local_storage_schema: [{ key: "appState", description: "isi key", sample_json: "{\"version\":1}" }],
    api_contracts: [
      {
        method: "GET|POST|PUT|PATCH|DELETE",
        path: "/api/...",
        auth: "public|user|admin|api_key",
        summary: "string",
        request_body: "contoh JSON singkat",
        response_sample: "contoh JSON singkat",
        feature_ref: "Nama Fitur persis dari prd.features"
      }
    ],
    folder_tree: [{ path: "src/app/page.tsx", purpose: "Halaman utama" }],
    tech_stack: [{ layer: "Frontend|Backend|Database|Auth|Deploy", decision: "Nama + versi", rationale: "alasan", alternatives_rejected: ["alternatif — alasan ditolak"] }],
    starter_note: "string",
    risks: [{ risk: "string", impact: "low|medium|high", mitigation: "string" }],
    metrics: [{ name: "string", target: "string" }]
  },
  roadmap: {
    milestones: [
      {
        id: "M-001",
        order: 1,
        title: "string",
        outcome: "hasil nyata yang bisa didemokan",
        feature_refs: ["Nama Fitur persis dari prd.features"],
        requirement_refs: ["R-001"],
        exit_criteria: ["kriteria objektif"],
        effort: "S|M|L"
      }
    ],
    sequencing_notes: ["string"],
    release_plan: [{ milestone_ref: "M-001", what_ships: "string" }]
  },
  tasks: {
    tasks: [
      {
        id: "T-001",
        title: "Kalimat kerja pendek (Inisialisasi scaffold / Buat / Sambungkan ...)",
        feature: "Nama Fitur persis dari prd.features",
        milestone_ref: "M-001",
        requirement_refs: ["R-001"],
        status: "belum mulai",
        priority: "utama|penting|tambahan",
        layer: "scaffold|ui|data|api|integration|polish|test",
        description: "1-2 kalimat fokus kontrak perilaku",
        files_or_areas: ["path/file.ts"],
        acceptance_criteria: ["1-3 butir yang bisa diuji"],
        verification: "satu perintah shell aman (mis. npm run build atau npm test)",
        agent_prompt: "1-2 kalimat kontrak wajib + izin improvisasi cara internal/UI Y > X",
        depends_on: [],
        size: "XS|S|M|L",
        agent_hint: "1 kalimat jebakan/edge-case nyata",
        behavior: {
          url: "http://127.0.0.1:5173/ (WAJIB untuk task UI, hapus untuk backend/scaffold murni)",
          viewport: { width: 1280, height: 800 },
          server: { cmd: "npm run dev -- --host 127.0.0.1 --port 5173", ready: "http://127.0.0.1:5173/", timeoutSec: 60 },
          checks: [{ type: "visible", selector: "body" }, { type: "noConsoleError" }, { type: "noHorizontalOverflow" }]
        }
      }
    ]
  }
};

/**
 * Generates ONE complete, copy-ready Mega-Prompt for ANY external AI Web Chat
 * (Claude.ai, DeepSeek, Kimi, Qwen, ChatGPT, Gemini, GLM).
 * Supports both direct 1-shot output and optional in-chat 5-question discovery.
 */
export function buildWebChatMegaPrompt(
  cfg: PlanConfig,
  opts?: { includeDiscoveryInChat?: boolean }
): string {
  const domainId = detectDomainPack(cfg.idea, cfg.constraints, cfg.domainPack);
  const domain = getDomainPack(domainId);
  const scope = estimateScopeProfile(domainId, cfg);
  const starter = getStarterBlueprint(cfg.starterId);
  const sys = buildMasterSystemPrompt(cfg);
  const includeDiscovery = Boolean(opts?.includeDiscoveryInChat);

  const flowInstructions = includeDiscovery
    ? [
        "=== ALUR INTERAKSI (WAJIB IKUTI 2 LANGKAH INI) ===",
        "LANGKAH 1 (BALASAN PERTAMAMU SEKARANG): JANGAN keluarkan JSON dulu. Ajukan TEPAT 5 pertanyaan klarifikasi singkat berformat pilihan ganda (1A/1B/1C/1D ... 5A/5B/5C/5D) spesifik untuk ide di atas (cakup: persona pengguna, momen aha/first win, 3 fitur wajib MVP, keunggulan utama, dan alasan retensi). Sertakan juga 1-2 saran upgrade arsitektur (Y > X) jika kamu melihat celah dari ide awal. Tunggu jawaban singkat user (mis. '1A 2C 3B 4A 5B').",
        `LANGKAH 2 (SETELAH USER MENJAWAB): Jadikan jawaban user sebagai sumber kebenaran utama (catat juga di brief.user_answers), lalu keluarkan SATU objek JSON valid lengkap berisi { brief, prd, roadmap, tasks } di dalam SATU blok kode \`\`\`json (atau file/artifact \`planforge-plan.json\` jika platform mendukung) yang dibungkus penanda:\n${WEBCHAT_START_MARKER}\n\`\`\`json\n{ ...JSON valid... }\n\`\`\`\n${WEBCHAT_END_MARKER}\nPastikan tidak ada newline mentah di dalam string JSON agar tombol Copy bekerja bersih.`
      ]
    : [
        "=== ALUR OUTPUT (1-SHOT LANGSUNG JADI) ===",
        `Keluarkan SATU objek JSON valid lengkap berisi { brief, prd, roadmap, tasks } secara utuh dalam SATU blok kode \`\`\`json (atau file/artifact \`planforge-plan.json\` jika platform mendukung), dibungkus penanda:\n${WEBCHAT_START_MARKER}\n\`\`\`json\n{ ...JSON valid... }\n\`\`\`\n${WEBCHAT_END_MARKER}`,
        "JANGAN memotong daftar task, jangan menulis komentar '...' di dalam JSON, dan jangan menyelipkan newline mentah di dalam nilai string JSON."
      ];

  const scaffoldRule = !starter
    ? "- T-001 WAJIB berupa `layer: \"scaffold\"` (inisialisasi `package.json` dengan skrip `dev`/`build`/`test`, `.gitignore`, dan konfigurasi TypeScript/bundler) karena proyek mulai dari folder kosong."
    : `- Ikuti Starter Terkunci (${starter.name}) tanpa mengganti stack inti.`;

  const lines = [
    sys,
    "",
    "=== BRIEF PENGGUNA ===",
    `Nama proyek: ${cfg.projectName?.trim() || "(usulkan nama singkat & kuat)"}`,
    `Target pengguna: ${cfg.audience?.trim() || "(identifikasi persona utama)"}`,
    `Ide proyek:\n${cfg.idea.trim()}`,
    `Batasan & preferensi:\n${cfg.constraints?.trim() || "(tidak ada batasan tambahan)"}`,
    "",
    ...flowInstructions,
    "",
    `=== STANDAR KUALITAS & SKALA (${scope.label}) ===`,
    `- Requirements: ${scope.requirementsRange} butir (R-001 dst) | Non-functional: ${scope.nonFunctionalRange} butir (N-001 dst) | Fitur: ${scope.featuresRange} butir (F-001 dst) | Milestone: ${scope.milestonesRange} butir (M-001 dst) | Folder tree: ${scope.folderTreeRange} entri.`,
    `- Target jumlah task: ${scope.targetTasksHint}.`,
    `- DESIGN DIRECTION WAJIB di akhir prd.architecture_summary: mood visual, palet warna hex (dominan + aksen), arah tipografi, kepadatan layout mobile/desktop, dan standar UI anti-generik.`,
    `- ATURAN DOMAIN (${domain.id}):`,
    ...domain.prdGuidance.map((g) => `  * ${g}`),
    ...domain.taskGuidance.map((g) => `  * ${g}`),
    "- ATURAN KONTRAK WORKER & 4-KUADRAN:",
    scaffoldRule,
    "- Pastikan `feature` pada setiap task dan `feature_refs` pada roadmap sama PERSIS dengan `name` di `prd.features`.",
    "- Pastikan setiap fitur PRD dan setiap requirement scope 'mvp' dicakup minimal 1 milestone dan minimal 1 task.",
    "- Semua task UI (.tsx/.jsx/.html/.css, components/, pages/) WAJIB punya objek `behavior` (url http://127.0.0.1:PORT/..., viewport, server, checks). Task backend/scaffold murni tidak perlu `behavior`.",
    "- `verification` WAJIB berupa 1 perintah shell nyata & aman: pakai `npm run build` HANYA pada `T-001` scaffold, sedangkan untuk task UI/fitur berikutnya (`T-002` dst) gunakan `npm test` (atau `node --test`) agar tidak mengulang `npm run build` berkali-kali saat GILIRAN (gerbang keras sudah menjalankan `npm run build`). DILARANG kalimat manual, DILARANG `|| true`, DILARANG skrip npm khayalan (kecuali task tersebut menyentuh `package.json` untuk membuatnya), dan DILARANG perintah destruktif/download eksternal.",
    "- Di `agent_prompt` tiap task: sebutkan kontrak wajib sekaligus beri ruang improvisasi implementasi internal / kualitas UI (Y > X) selama kontrak publik & tes tetap hijau.",
    "",
    "=== SKEMA JSON TARGET (1 OBJEK UTUH) ===",
    JSON.stringify(ONE_SHOT_SCHEMA)
  ];

  return lines.join("\n");
}

export function buildWebChatContinuePrompt(partialRaw: string): string {
  const cleaned = stripThinkingAndMarkers(partialRaw).trim();
  const tail = cleaned.slice(-120);
  return [
    `Jawaban JSON sebelumnya terpotong. Lanjutkan TEPAT setelah potongan terakhir berikut tanpa mengulang dari awal dan akhiri dengan penanda ${WEBCHAT_END_MARKER}:`,
    "```",
    tail,
    "```"
  ].join("\n");
}

function stripThinkingAndMarkers(raw: string): string {
  let s = String(raw || "")
    .replace(/^\uFEFF/, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, "")
    .trim();

  const startIdx = s.indexOf(WEBCHAT_START_MARKER);
  if (startIdx >= 0) {
    s = s.slice(startIdx + WEBCHAT_START_MARKER.length);
    const endIdx = s.indexOf(WEBCHAT_END_MARKER);
    if (endIdx >= 0) {
      s = s.slice(0, endIdx);
    }
  }
  return s.trim();
}

/**
 * Stitches a truncated Part 1 response with its Part 2 continuation cleanly,
 * trimming duplicate code fences and small overlapping tails if the LLM repeated a few tokens.
 */
export function mergeWebChatContinuation(part1: string, part2: string): string {
  const a = stripThinkingAndMarkers(part1)
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "");
  const b = stripThinkingAndMarkers(part2)
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "")
    .replace(new RegExp(`${WEBCHAT_END_MARKER}\\s*$`), "");

  if (!a) return b;
  if (!b) return a;

  // Detect small overlap (up to 80 chars) between tail of part 1 and head of part 2
  const maxOverlap = Math.min(80, a.length, b.length);
  for (let len = maxOverlap; len >= 6; len--) {
    if (a.slice(-len) === b.slice(0, len)) {
      return a + b.slice(len);
    }
  }
  return a + b;
}

function looksTruncatedJson(raw: string): boolean {
  const s = stripThinkingAndMarkers(raw);
  const hasStartMarkerWithoutEnd =
    raw.includes(WEBCHAT_START_MARKER) && !raw.includes(WEBCHAT_END_MARKER);
  const firstBrace = s.indexOf("{");
  if (firstBrace < 0) return false;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = firstBrace; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === "\"") inStr = false;
      continue;
    }
    if (ch === "\"") inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") depth--;
  }
  return depth > 0 || inStr || hasStartMarkerWithoutEnd;
}

export interface WebChatParseResult {
  ok: boolean;
  bundle?: PlanBundle;
  health?: HealthReport;
  domainPack?: DomainPackId;
  autoFixes?: string[];
  stats?: {
    features: number;
    requirements: number;
    milestones: number;
    tasks: number;
    healthScore: number;
    blockers: number;
  };
  error?: string;
  isTruncated?: boolean;
  continuePrompt?: string;
}

/**
 * Parses a pasted Web Chat response into a normalized, worker-ready PlanForge v2 bundle
 * validated by Smart Health v2 (including Shell Safety Guard & anti-CJK checks).
 */
export function parseWebChatBundleText(rawText: string, cfg: PlanConfig): WebChatParseResult {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Teks balasan dari Web Chat masih kosong. Salin balasan AI lalu tempel di sini."
    };
  }

  const candidate = stripThinkingAndMarkers(trimmed);
  let parsedObj: unknown;
  try {
    parsedObj = extractJson(candidate);
  } catch (err) {
    const truncated = looksTruncatedJson(trimmed);
    if (truncated) {
      return {
        ok: false,
        isTruncated: true,
        continuePrompt: buildWebChatContinuePrompt(trimmed),
        error:
          "Balasan JSON dari chatweb terlihat terpotong di tengah jalan. Klik 'Salin Prompt Lanjutkan' lalu tempel sambungannya di bawah."
      };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: `Belum menemukan blok JSON PlanForge yang valid (${msg}). Pastikan AI chatweb sudah mengeluarkan JSON final (bukan baru pertanyaan 5x).`
    };
  }

  if (!parsedObj || typeof parsedObj !== "object" || Array.isArray(parsedObj)) {
    return {
      ok: false,
      error: "JSON yang ditempel harus berupa objek { brief, prd, roadmap, tasks }."
    };
  }

  const rec = parsedObj as Record<string, unknown>;
  const hasAnySection = Boolean(rec.brief || rec.prd || rec.roadmap || rec.tasks);
  if (!hasAnySection) {
    return {
      ok: false,
      error:
        "JSON valid, tetapi tidak memiliki kunci `prd`, `roadmap`, atau `tasks`. Pastikan kamu memakai Mega-Prompt PlanForge dari Langkah 1."
    };
  }

  const rawBundle: PlanBundle = {
    brief: rec.brief ? parseBriefDoc(rec.brief) : undefined,
    prd: rec.prd ? parsePrdDoc(rec.prd) : undefined,
    roadmap: rec.roadmap ? parseRoadmapDoc(rec.roadmap) : undefined,
    tasks: rec.tasks
      ? parseTasksDoc(Array.isArray(rec.tasks) ? { tasks: rec.tasks } : rec.tasks)
      : undefined
  };

  if (!rawBundle.prd && !rawBundle.tasks?.tasks.length) {
    return {
      ok: false,
      error: "JSON belum memuat `prd` maupun `tasks`. Minta chatweb mengeluarkan 1 objek JSON lengkap."
    };
  }

  const { bundle: normalizedBundle, fixes: normFixes } = normalizePlanV2(rawBundle);
  const prepared = ensureWorkerReadyPlan(normalizedBundle, {
    starterId: cfg.starterId,
    hasExistingProject: false
  });
  const readyBundle = prepared.bundle;
  const health = evaluatePlanHealthV2(readyBundle, cfg.starterId);
  const domainPack = detectDomainPack(
    cfg.idea || readyBundle.prd?.summary || readyBundle.brief?.brief || "",
    cfg.constraints || "",
    cfg.domainPack
  );

  return {
    ok: true,
    bundle: readyBundle,
    health,
    domainPack,
    autoFixes: [...normFixes, ...prepared.autoFixes],
    stats: {
      features: readyBundle.prd?.features.length || 0,
      requirements: readyBundle.prd?.requirements.length || 0,
      milestones: readyBundle.roadmap?.milestones.length || 0,
      tasks: readyBundle.tasks?.tasks.length || 0,
      healthScore: health.score,
      blockers: health.blockers.length
    }
  };
}
