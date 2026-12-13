import { ensureWorkerReadyPlan } from "./worker-contract.ts";
import { detectDomainPack, getDomainPack } from "./domains.ts";
import { evaluatePlanHealthV2 } from "./health.ts";
import { extractJson, normalizePlanV2, parsePlanBundle } from "./normalize.ts";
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
    axes_profile: {
      runtime_target: "string (mis. Web Full-Stack SSR, Static Browser, Mobile Expo, CLI/API)",
      state_persistence: "string (mis. PostgreSQL + Transaksi Atomik, Hybrid IndexedDB, LocalStorage, Stateless)",
      concurrency_risk: "string (mis. Tinggi: bentrok booking & stok, Rendah: state tunggal lokal)",
      ux_surface: "string (mis. Katalog publik + dashboard admin multi-role, Landing page 1 halaman)",
      scale_tier: "nano|lean|standard|deep"
    },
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
    blueprint_sop: {
      stack_rationale_md: "Markdown bersih (###, -, **) alasan stack & batas beban",
      database_locks_md: "Markdown bersih (###, -, **) constraint anti-bentrok/atomic lock/integer money atau validasi state lokal",
      state_machine_md: "Markdown bersih (###, -, **) siklus status entitas & transisi terlarang",
      ui_states_contract_md: "Markdown bersih (###, -, **) kontrak 5 kondisi UI (Loading/Empty/Populated/Error/Offline-Guard)",
      pro_builder_sop_md: "Markdown bersih (###, -, **) 5 hukum wajib agen eksekutor",
      conflict_matrix_md: "Markdown bersih (###, -, **) 3-5 skenario batas/balapan data & pertahanannya",
      rollback_plan_md: "Markdown bersih (###, -, **) strategi rollback & seed/reset aman"
    },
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
        description: "2-3 kalimat konkret: tujuan fungsional, batas scope, dan koneksi ke alur sistem",
        files_or_areas: ["path/file.ts"],
        acceptance_criteria: ["2-4 butir perilaku konkret yang bisa diuji"],
        verification: "satu perintah shell aman (mis. npm run build atau npm test)",
        agent_prompt: "3-6 kalimat Resep Eksekusi: file & kontrak input/output eksak, aturan pengaman blueprint_sop (5 kondisi UI / validasi batas), kebebasan internal 4-Kuadran (pendekatan Y > X), dan skenario uji nyata",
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
    "Challenge the user's underlying job rather than merely the requested feature. Use applicable domain methods (e.g. operations research, human factors) to compare simpler workflows and a no-new-feature alternative when useful; treat five-second first value as a stretch hypothesis, not a universal target. Preserve user agency and accessibility; separate observations, assumptions and measurable success.",
    "Prefer mechanisms that prevent entire defect classes, not recurring symptom patches; compare a simpler alternative, define ownership, transitions, enforcement, detection and recovery. Preserve authorized contracts. Extract material implicit invariants and authoritative enforcement points. Map each critical failure scenario to reproducible regression/property or stateful tests; specify bounded/formal verification only where suitable, and record missing evidence rather than claiming proof. For existing systems, use available historical bug evidence; for greenfield, never invent history.",
    "For risky edits, include pre-change characterization or a failing regression, then the smallest durable mechanism and risk-relevant proof. For routine tasks stay concise; do not invent test tooling, results or dependencies.",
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

const STEP1_SPEC_SCHEMA = {
  brief: ONE_SHOT_SCHEMA.brief,
  prd: ONE_SHOT_SCHEMA.prd,
  roadmap: ONE_SHOT_SCHEMA.roadmap
};

const STEP2_TASKS_SCHEMA = {
  tasks: {
    tasks: [
      {
        id: "T-001",
        title: "Kalimat kerja pendek (Inisialisasi scaffold / Buat / Sambungkan ...)",
        feature: "Nama Fitur PERSIS dari prd.features",
        milestone_ref: "M-001",
        requirement_refs: ["R-001"],
        status: "belum mulai",
        priority: "utama|penting|tambahan",
        layer: "scaffold|ui|data|api|integration|polish|test",
        description: "2-4 kalimat konkret: tujuan fungsional, batas scope, dan koneksi ke alur sistem",
        files_or_areas: ["path/file.ts"],
        acceptance_criteria: [
          "Skenario utama berhasil dengan input/output terukur",
          "Skenario batas/gagal/konflik ditolak dengan benar (400/409/422 atau guard)",
          "Kriteria tipe data / 5 kondisi UI / responsivitas"
        ],
        verification: "satu perintah shell aman (mis. npm run build untuk T-001, npm test untuk task berikutnya)",
        agent_prompt:
          "WAJIB 4-8 kalimat Resep Bedah Eksekusi: sebutkan file & kontrak input/output eksak (tabel/kolom/endpoint/props), gembok wajib dari blueprint_sop (transaksi atomik/state machine/uang integer/5 kondisi UI), tegaskan kebebasan internal 4-Kuadran (pendekatan Y > X), dan skenario uji positif + negatif yang harus dibuktikan lewat verification.",
        depends_on: [],
        size: "XS|S|M|L",
        agent_hint: "1 kalimat jebakan teknis paling mematikan spesifik task ini",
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
 * PlanForge V3 2-Step Anti-Fatigue WebChat (Step 1 of 2):
 * Dedicates 100% of the first WebChat message's output budget ONLY to `{ brief, prd, roadmap }`
 * including deep 7-pillar `prd.blueprint_sop` (NO tasks yet, so nothing gets truncated or rushed!).
 */
export function buildWebChatStep1SpecPrompt(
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
        "=== ALUR MODE 2-LANGKAH ANTI-LOYO — BAGIAN 1 (DISCOVERY -> SPEC & SOP) ===",
        "LANGKAH 1A (BALASAN PERTAMA): JANGAN keluarkan JSON dulu. Ajukan TEPAT 5 pertanyaan klarifikasi singkat berformat pilihan ganda (1A/1B/1C/1D ... 5A/5B/5C/5D) spesifik konteks ide user + 1-2 pertanyaan/saran upgrade arsitektur (Y > X) jika ada celah race-condition, stok, atau UX.",
        `LANGKAH 1B (SETELAH USER MENJAWAB): Curahkan 100% kuota output HANYA untuk menghasilkan JSON { brief, prd, roadmap } lengkap dengan 7 Pilar prd.blueprint_sop (JANGAN buat tasks dulu — tasks akan dibuat khusus pada pesan ke-2!). Bungkus dengan:\n${WEBCHAT_START_MARKER}\n\`\`\`json\n{ "brief": {...}, "prd": {...}, "roadmap": {...} }\n\`\`\`\n${WEBCHAT_END_MARKER}`
      ]
    : [
        "=== ALUR MODE 2-LANGKAH ANTI-LOYO — BAGIAN 1 (BRIEF, PRD, 7-PILAR BLUEPRINT SOP & ROADMAP) ===",
        `Curahkan 100% kapasitas output pesan ini HANYA untuk menghasilkan SATU objek JSON valid berisi { brief, prd, roadmap } (TANPA tasks dulu — tasks akan dibuat dengan fokus penuh pada pesan ke-2!). Bungkus hasilnya dengan penanda:\n${WEBCHAT_START_MARKER}\n\`\`\`json\n{ "brief": {...}, "prd": {...}, "roadmap": {...} }\n\`\`\`\n${WEBCHAT_END_MARKER}`,
        "DILARANG memotong JSON atau menyelipkan newline mentah di dalam nilai string JSON."
      ];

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
    `=== STANDAR KEDALAMAN BAGIAN 1 (${scope.label}) ===`,
    "Challenge the user's underlying job rather than merely the requested feature. Use applicable domain methods (e.g. operations research, human factors) to compare simpler workflows and a no-new-feature alternative when useful; treat five-second first value as a stretch hypothesis, not a universal target. Preserve user agency and accessibility; separate observations, assumptions and measurable success.",
    "Prefer mechanisms that prevent entire defect classes, not recurring symptom patches; compare a simpler alternative, define ownership, transitions, enforcement, detection and recovery. Preserve authorized contracts. Extract material implicit invariants and authoritative enforcement points. Map each critical failure scenario to reproducible regression/property or stateful tests; specify bounded/formal verification only where suitable, and record missing evidence rather than claiming proof. For existing systems, use available historical bug evidence; for greenfield, never invent history.",
    `- Evaluasi 5 Poros Universal di brief.axes_profile (runtime_target, state_persistence, concurrency_risk, ux_surface, scale_tier).`,
    `- Requirements: ${scope.requirementsRange} butir (R-001 dst) dengan 2-4 acceptance_criteria Given/When/Then | Non-functional: ${scope.nonFunctionalRange} butir (N-001 dst) dengan angka terukur | Fitur: ${scope.featuresRange} butir (F-001 dst) | Milestone: ${scope.milestonesRange} butir (M-001 dst) urut Contract-First Vertical Slice | Folder tree: ${scope.folderTreeRange} entri.`,
    "- DESIGN DIRECTION WAJIB di `prd.architecture_summary`: mood visual, kode warna hex utama + aksen, tipografi, maks 2 CTA Hero, zero orphan wrap desktop, dan kontras >= 4.5:1 Terang & Gelap.",
    "- WAJIB ISI PENUH SELURUH 7 PILAR `prd.blueprint_sop` dalam Markdown bersih (gunakan ###, -, ** SAJA; DILARANG tabel Markdown |...|): `stack_rationale_md`, `database_locks_md` (constraint anti-bentrok, stok atomik, uang INTEGER tanpa float), `state_machine_md`, `ui_states_contract_md` (5 kondisi UI), `pro_builder_sop_md` (5 hukum wajib), `conflict_matrix_md` (3-5 simulasi skenario jahat/balapan data), dan `rollback_plan_md`.",
    `- ATURAN DOMAIN (${domain.id}):`,
    ...domain.prdGuidance.map((g) => `  * ${g}`),
    ...(starter ? [`- STARTER TERKUNCI (${starter.name}):`, ...starter.lockPromptLines.map((l) => `  * ${l}`)] : []),
    "- Pastikan `roadmap.milestones` mencakup 100% fitur PRD dan 100% requirement MVP.",
    "",
    "=== SKEMA JSON TARGET BAGIAN 1 (TANPA TASKS) ===",
    JSON.stringify(STEP1_SPEC_SCHEMA)
  ];

  return lines.join("\n");
}

/**
 * PlanForge V3 2-Step Anti-Fatigue WebChat (Step 2 of 2):
 * Short, surgical follow-up prompt pasted in the SAME WebChat thread so the AI devotes 100%
 * of its second response purely to deep, non-truncated `tasks` with 4-8 sentence `agent_prompt` recipes.
 */
export function buildWebChatStep2TasksPrompt(
  cfg: PlanConfig,
  partialBundle?: PlanBundle | null
): string {
  const domainId = detectDomainPack(cfg.idea, cfg.constraints, cfg.domainPack);
  const domain = getDomainPack(domainId);
  const scope = estimateScopeProfile(domainId, cfg);
  const starter = getStarterBlueprint(cfg.starterId);
  const language = cfg.language || "Bahasa Indonesia";

  const prd = partialBundle?.prd;
  const roadmap = partialBundle?.roadmap;
  const featNames = (prd?.features || []).map((f) => f.name);
  const reqIds = (prd?.requirements || []).map((r) => r.id);
  const milestoneList = (roadmap?.milestones || []).map(
    (m) => `${m.id} (${m.title}) -> features=${JSON.stringify(m.feature_refs)}, reqs=${JSON.stringify(m.requirement_refs)}`
  );

  const lockedContextLines =
    prd && roadmap && roadmap.milestones.length > 0
      ? [
          "=== REFERENSI RESMI TERKUNCI DARI BAGIAN 1 (WAJIB SALIN PERSIS) ===",
          `Proyek: ${prd.project_name} | storage_mode: ${prd.storage_mode}`,
          `feature = ${JSON.stringify(featNames)}`,
          `requirement_refs = ${JSON.stringify(reqIds)}`,
          "milestone_ref:",
          ...milestoneList.map((line) => `  - ${line}`)
        ]
      : [
          "=== REFERENSI DARI PESAN SEBELUMNYA ===",
          "Gunakan persis objek JSON `{ brief, prd, roadmap }` (termasuk `prd.features`, `prd.requirements`, `prd.data_schema`, `prd.api_contracts`, `prd.blueprint_sop`, dan `roadmap.milestones`) yang baru saja kamu hasilkan pada pesan sebelumnya."
        ];

  const scaffoldRule = !starter
    ? "- WAJIB SCAFFOLD T-001: Task pertama `T-001` WAJIB ber-`layer: \"scaffold\"` (inisialisasi `package.json` dengan skrip `dev`/`build`/`test`, `.gitignore`, dan konfigurasi TypeScript/bundler) karena folder proyek mulai kosong."
    : `- Ikuti Starter Terkunci (${starter.name}) tanpa mengganti stack inti.`;

  const lines = [
    "=== MODE 2-LANGKAH ANTI-LOYO — BAGIAN 2: BEDAH DAFTAR TASKS FOKUS PENUH ===",
    `Sekarang curahkan 100% kuota output pesan ini HANYA untuk mengeluarkan JSON { "tasks": { "tasks": [ ... ] } } secara utuh dari T-001 sampai task terakhir TANPA dipotong, dalam ${language} (STRICT LATIN-ONLY, 0 karakter CJK).`,
    `Target proporsional (${scope.label}): ${scope.targetTasksHint}.`,
    "",
    ...lockedContextLines,
    "",
    "=== STANDAR RESEP BEDAH EKSEKUSI V3 (ANTI-DANGKAL) ===",
    "For risky edits, include pre-change characterization or a failing regression, then the smallest durable mechanism and risk-relevant proof. For routine tasks stay concise; do not invent test tooling, results or dependencies.",
    scaffoldRule,
    "- Urutkan Contract-First Vertical Slice: pondasi/skema/constraint dulu -> irisan fitur end-to-end (API/domain + state machine + 5 kondisi UI) -> integrasi konflik & pengujian penuh.",
    "- `description`: 2-4 kalimat konkret (tujuan fungsional, batas scope, koneksi ke alur sistem).",
    "- `agent_prompt` (WAJIB 4-8 kalimat padat per task, BUKAN 1-2 kalimat dangkal!): sebutkan file/modul & kontrak input/output eksak (tabel/kolom/constraint atau endpoint/payload/status code atau state komponen), aturan pengaman wajib dari `blueprint_sop` (transaksi atomik anti-bentrok, transisi state machine, uang integer, atau 5 kondisi UI), tegaskan kebebasan internal 4-Kuadran (pendekatan Y > X), serta skenario uji positif + negatif yang harus dibuktikan lewat `verification`.",
    "- `acceptance_criteria` (3-5 butir tajam): minimal 1 skenario utama berhasil, 1 skenario batas/konflik ditolak benar, dan 1 kriteria kualitas tipe data/UI.",
    "- `agent_hint`: jebakan teknis paling mematikan spesifik task ini.",
    "- Semua task UI (.tsx/.jsx/.html/.css, components/, pages/) WAJIB punya objek `behavior` (url http://127.0.0.1:PORT/..., viewport, server, checks). Task backend/data/scaffold murni hapus `behavior`.",
    "- `verification`: satu perintah shell nyata & aman (`npm run build` di T-001 scaffold & task akhir; `npm test` / `node --test` untuk task tengah). DILARANG manual prose, `|| true`, `curl|sh`, `rm -rf /`, atau skrip npm khayalan.",
    `- ATURAN DOMAIN (${domain.id}):`,
    ...domain.taskGuidance.map((g) => `  * ${g}`),
    "",
    `Bungkus hasilnya HANYA dalam satu blok JSON dengan penanda:\n${WEBCHAT_START_MARKER}\n\`\`\`json\n{ "tasks": { "tasks": [ ... ] } }\n\`\`\`\n${WEBCHAT_END_MARKER}`,
    "",
    "=== SKEMA JSON TARGET BAGIAN 2 ===",
    JSON.stringify(STEP2_TASKS_SCHEMA)
  ];

  return lines.join("\n");
}

/**
 * Generates a compact Web Chat revision prompt from an existing plan so users without a BYOK key
 * can still iterate inside `Chat & Revisi` via Claude/DeepSeek/Gemini/ChatGPT and paste JSON back.
 */
export function buildWebChatRevisionPrompt(params: {
  instruction: string;
  bundle: PlanBundle;
}): string {
  const title = params.bundle.prd?.project_name || params.bundle.brief?.project_name || "Proyek PlanForge";
  const storage = params.bundle.prd?.storage_mode || "database";
  const features = (params.bundle.prd?.features || []).map((f) => `${f.id}: ${f.name}`).join(" | ");
  const tasks = (params.bundle.tasks?.tasks || []).map((t) => `${t.id} (${t.feature}): ${t.title}`).join(" | ");

  return [
    `Revisi rencana proyek PlanForge v2: "${title}" (storage_mode saat ini: ${storage}).`,
    features ? `Fitur saat ini: ${features}` : "",
    tasks ? `Ringkasan task saat ini: ${tasks}` : "",
    "",
    `PERMINTAAN REVISI PENGGUNA:\n${params.instruction.trim()}`,
    "",
    "WAJIB KELUARKAN SATU OBJEK JSON VALID DI DALAM ```json ... ``` DENGAN FORMAT PATCH:",
    `{"reply":"Ringkasan perubahan","patches":[{"document":"prd","collection":"features","action":"add","object":{"name":"Ekspor laporan","summary":"Unduh laporan dalam format CSV"}}]}`,
    "Sesuaikan contoh dengan permintaan. Gunakan document prd, roadmap atau tasks, nama collection, dan action add/update/remove. Untuk update/remove sertakan target_id yang ada. Untuk add/update sertakan object berisi perubahan.",
    'Untuk metadata gunakan "prd_meta_updates" seperti {"storage_mode":"local_storage"} di samping "patches".',
    "ATAU kirim dokumen lengkap yang diperbarui dalam objek `{ prd, roadmap, tasks }` tanpa patches atau prd_meta_updates. Abaikan dokumen yang tidak berubah.",
    `Bungkus JSON final dengan ${WEBCHAT_START_MARKER} ... ${WEBCHAT_END_MARKER}.`
  ]
    .filter(Boolean)
    .join("\n");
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

export function stripThinkingAndMarkers(raw: string): string {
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

function tryExtractWebChatJson(raw: string): unknown | null {
  const cleaned = stripThinkingAndMarkers(raw)
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "")
    .trim();
  if (!cleaned) return null;
  if (cleaned.startsWith("[")) {
    try {
      return JSON.parse(cleaned.replace(/,\s*([}\]])/g, "$1"));
    } catch {
      return null;
    }
  }
  try {
    return extractJson(cleaned);
  } catch {
    return null;
  }
}

function hasNonEmptyTasks(val: unknown): boolean {
  if (!val) return false;
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === "object") {
    const rec = val as Record<string, unknown>;
    return Array.isArray(rec.tasks) && rec.tasks.length > 0;
  }
  return false;
}

/**
 * Merges either:
 * 1) A planned V3 2-Step WebChat response (Part 1 `{ brief, prd, roadmap }` + Part 2 `{ tasks }`) structurally, OR
 * 2) A truncated 1-shot Part 1 response with its Part 2 continuation via overlap string stitching.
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

  // Smart structural merge for V3 2-Step Anti-Fatigue mode (Part 1 Spec + Part 2 Tasks)
  const parsed1 = tryExtractWebChatJson(part1);
  if (parsed1 && typeof parsed1 === "object" && !Array.isArray(parsed1)) {
    const obj1 = parsed1 as Record<string, unknown>;
    const part1HasSpec = Boolean(obj1.prd || obj1.roadmap);
    const part1HasTasks = hasNonEmptyTasks(obj1.tasks);

    if (part1HasSpec && !part1HasTasks) {
      const parsed2 = tryExtractWebChatJson(part2);
      let extractedTasks: { tasks: unknown[] } | null = null;
      if (Array.isArray(parsed2) && parsed2.length > 0) {
        extractedTasks = { tasks: parsed2 };
      } else if (parsed2 && typeof parsed2 === "object" && !Array.isArray(parsed2)) {
        const obj2 = parsed2 as Record<string, unknown>;
        if (Array.isArray(obj2.tasks) && obj2.tasks.length > 0) {
          extractedTasks = { tasks: obj2.tasks };
        } else if (
          obj2.tasks &&
          typeof obj2.tasks === "object" &&
          !Array.isArray(obj2.tasks) &&
          Array.isArray((obj2.tasks as Record<string, unknown>).tasks) &&
          ((obj2.tasks as Record<string, unknown>).tasks as unknown[]).length > 0
        ) {
          extractedTasks = { tasks: (obj2.tasks as Record<string, unknown>).tasks as unknown[] };
        }
      }

      if (extractedTasks) {
        return JSON.stringify({
          ...(obj1.brief !== undefined ? { brief: obj1.brief } : {}),
          ...(obj1.prd !== undefined ? { prd: obj1.prd } : {}),
          ...(obj1.roadmap !== undefined ? { roadmap: obj1.roadmap } : {}),
          tasks: extractedTasks
        });
      }

      // Part 1 is already a complete Step 1 JSON object, so never fall through to raw `a + b`
      // concatenation (which would let findBalancedJsonObject silently discard Part 2).
      if (looksTruncatedJson(part2)) {
        return part2.trim();
      }
      return JSON.stringify({
        __planforgePart2Error:
          'Bagian 2 belum memuat daftar tasks JSON yang valid. Pastikan kamu menempel balasan dari Prompt Langkah 2 ({ "tasks": { "tasks": [...] } }).'
      });
    }
  }

  // Legacy truncated 1-shot fallback: detect small overlap (up to 80 chars) between tail of part 1 and head of part 2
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
  isStep1Only?: boolean;
  step1Notice?: string;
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
  if (typeof rec.__planforgePart2Error === "string" && rec.__planforgePart2Error.trim()) {
    return {
      ok: false,
      error: rec.__planforgePart2Error.trim()
    };
  }
  const hasAnySection = Boolean(rec.brief || rec.prd || rec.roadmap || rec.tasks);
  if (!hasAnySection) {
    return {
      ok: false,
      error:
        "JSON valid, tetapi tidak memiliki kunci `prd`, `roadmap`, atau `tasks`. Pastikan kamu memakai Mega-Prompt PlanForge dari Langkah 1."
    };
  }

  const rawBundle = parsePlanBundle(rec);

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

  const isStep1Only = Boolean(
    readyBundle.prd &&
      readyBundle.roadmap?.milestones?.length &&
      !(readyBundle.tasks?.tasks?.length)
  );

  return {
    ok: true,
    bundle: readyBundle,
    health,
    domainPack,
    autoFixes: [...normFixes, ...prepared.autoFixes],
    ...(isStep1Only
      ? {
          isStep1Only: true,
          step1Notice:
            "Bagian 1 (Brief, PRD, Blueprint SOP & Roadmap) berhasil terbaca! Sekarang salin Prompt Langkah 2 untuk menghasilkan daftar Tasks mendalam, lalu tempel di Kotak Bagian 2."
        }
      : {}),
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
