import { detectDomainPack, getDomainPack } from "./domains.ts";
import { getStarterBlueprint } from "./starters.ts";
import type {
  DomainPackId,
  HealthIssue,
  PlanBundle,
  PlanConfig,
  PlanStageKey
} from "./schema.ts";

export interface PromptMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ScopeProfile {
  tier: "lean" | "standard" | "deep";
  label: string;
  requirementsRange: string;
  nonFunctionalRange: string;
  featuresRange: string;
  milestonesRange: string;
  folderTreeRange: string;
  targetTasksHint: string;
}

const NEGATED_COMPLEXITY_RE =
  /\b(tanpa|no|without|bukan|tidak\s+perlu|nggak\s+perlu|gak\s+perlu)\s+(backend|database|db|auth|login|api|server|pembayaran|payment|admin\s?panel)\b/gi;

const DEEP_COMPLEXITY_RE =
  /\b(multi[-\s]?role|admin\s?panel|dashboard|backend|database|postgres|sqlite|drizzle|prisma|auth|login|payment|pembayaran|midtrans|stripe|xendit|checkout|booking|reservasi|qr\s?menu|restoran|kasir|pos|inventory|stok|api|webhook|realtime|websocket)\b/i;

/**
 * Computes proportional planning depth so a simple static page does not bloat into 25+ tasks
 * while serious full-stack / transactional apps still receive full architectural rigor.
 */
export function estimateScopeProfile(domainId: DomainPackId, cfg: PlanConfig): ScopeProfile {
  const combined = `${cfg.idea || ""} ${cfg.constraints || ""}`;
  const hasDeepSignals = DEEP_COMPLEXITY_RE.test(combined.replace(NEGATED_COMPLEXITY_RE, " "));
  const explicitStatic = /\b(statis|static|tanpa backend|no backend|without backend|single[-\s]?page|satu halaman|portofolio|portfolio|landing\s?page)\b/i.test(
    combined
  );

  if (domainId === "landing-static" && !hasDeepSignals) {
    return {
      tier: "lean",
      label: "Ringkas / MVP Cepat",
      requirementsRange: "4-7",
      nonFunctionalRange: "3-4",
      featuresRange: "3-5",
      milestonesRange: "2-3",
      folderTreeRange: "5-10",
      targetTasksHint: "6-12 task tajam (hindari over-engineering; fokus pada nilai inti yang cepat jadi)"
    };
  }

  if (
    (domainId === "web-fullstack" || domainId === "pos-fnb" || domainId === "mobile-app") &&
    !explicitStatic
  ) {
    return {
      tier: "deep",
      label: "Full-Stack / Produksi",
      requirementsRange: "6-12",
      nonFunctionalRange: "4-6",
      featuresRange: "5-8",
      milestonesRange: "3-5",
      folderTreeRange: "10-16",
      targetTasksHint: "14-24 task terstruktur vertikal (UI-First -> skema data -> API -> integrasi & tes)"
    };
  }

  return {
    tier: "standard",
    label: "Standar Terukur",
    requirementsRange: "5-9",
    nonFunctionalRange: "3-5",
    featuresRange: "4-6",
    milestonesRange: "2-4",
    folderTreeRange: "7-14",
    targetTasksHint: "9-16 task fokus (proporsional dengan kompleksitas ide, tanpa task basa-basi)"
  };
}

export interface TaskChunkFocus {
  milestone_ref: string;
  title: string;
  feature_refs: string[];
  requirement_refs: string[];
  existingIds: string[];
  startId: string;
  isFirst: boolean;
  isLast: boolean;
}

/**
 * Layer 1: Lean, sharp, universal Product Manager + Staff Engineer system prompt.
 * Designed for all 4 Planner x Executor model-tier quadrants (Contract-First, Implementation-Adaptive):
 * strict on public contracts, acceptance criteria, and real verification; flexible on internal implementation (Y > X).
 */
export function buildMasterSystemPrompt(cfg: PlanConfig): string {
  const language = cfg.language || "Bahasa Indonesia";
  const domainId = detectDomainPack(cfg.idea, cfg.constraints, cfg.domainPack);
  const domain = getDomainPack(domainId);
  const scope = estimateScopeProfile(domainId, cfg);
  const starter = getStarterBlueprint(cfg.starterId);

  const lines = [
    "Kamu adalah PlanForge v2: kolaborasi Principal Product Manager, Product Designer, dan Staff Software Architect.",
    "Tugasmu mengubah ide manusia menjadi spesifikasi arsitektur yang tajam, proporsional, anti-halu, dan optimal untuk semua tier agen eksekutor (model ringan aman mengikuti kontrak, model flagship bebas berimprovisasi lebih baik).",
    "",
    "KONTRAK OUTPUT:",
    "1. Balas HANYA satu objek JSON valid. Tanpa markdown code fence, tanpa prolog/epilog, tanpa trailing comma.",
    "2. STRICT LATIN-ONLY OUTPUT: Tulis semua teks penjelasan, pertanyaan discovery, opsi jawaban, PRD, roadmap, dan task secara murni dalam " +
      language +
      " memakai huruf Latin/ASCII saja. DILARANG KERAS menyelipkan 1 karakter pun aksara Mandarin/Hanzi/CJK atau tanda baca full-width Asia Timur. Nama kunci JSON, path file, kode, method HTTP, dan perintah shell tetap bahasa Inggris.",
    "3. ID berurutan dan stabil: R-001 (requirement), N-001 (non-functional), F-001 (fitur), M-001 (milestone), T-001 (task). Tanpa duplikat.",
    "",
    "PRINSIP 4-KUADRAN (KETAT DI KONTRAK & BUKTI, LUWES DI CARA):",
    "4. Utamakan 'Kemenangan Pertama' (First Win) dan skala proporsional (" + scope.label + "): jangan over-engineer proyek sederhana dan jangan potong fondasi kritis proyek bisnis.",
    "5. Berani menantang ide awal (Challenger): bila ada celah UX, keamanan, atau pendekatan Y yang lebih unggul/sederhana daripada ide mentah X, usulkan eksplisit sebagai keputusan/rekomendasi beserta alasannya.",
    "6. Kunci MATI kontrak publik (storage_mode, skema data, kontrak API, acceptance criteria terukur, dan perintah verifikasi nyata) agar agen model rendah tetap punya rel aman.",
    "7. JANGAN mikromanajemen kode/helper internal: beri ruang eksplisit bagi agen eksekutor untuk memilih cara implementasi atau kualitas UI (Y) yang lebih bersih/unggul daripada saran awal (X), selama kontrak publik, acceptance criteria, dan verifikasi tetap hijau.",
    "8. Pola eksekusi vertikal (UI-First): bangun UI utama dengan mock data dulu agar nilai cepat terlihat, lalu skema data/migrasi, lalu API/logika bisnis, lalu integrasi end-to-end. Semua requirement MVP & fitur wajib terlacak penuh ke Milestone & Task.",
    "9. Konsistensi harga mati: bila storage_mode='local_storage' atau 'stateless', DILARANG membuat task migrasi database atau API server.",
    "10. Disiplin Ponytail & Anti-Slop: usulkan dependensi seminimal mungkin (utamakan API native browser/CSS/Canvas 2D; JANGAN mencantumkan library berat seperti three/framer-motion jika tidak benar-benar dipakai), kunci hierarki CTA Hero maks 2 tombol, cegah orphan wrap pada bar filter/tab desktop, dan pastikan kontras tinggi pada mode Terang & Gelap.",
    "",
    `PROFIL DOMAIN AKTIF: ${domain.label} (${domain.id}) | Skala: ${scope.label}`,
    `Default storage_mode: ${domain.defaultStorageMode} | Stack rekomendasi default: ${domain.defaultStackSummary}`,
    `Agen eksekutor target: ${cfg.targetAgent || "Antigravity"}`
  ];

  if (starter) {
    lines.push("", `BLUEPRINT STARTER TERKUNCI: ${starter.name}`, ...starter.lockPromptLines);
  }

  return lines.join("\n");
}

function buildBriefContext(cfg: PlanConfig): string {
  return [
    "=== BRIEF PENGGUNA ===",
    `Nama proyek: ${cfg.projectName?.trim() || "(usulkan nama singkat & kuat)"}`,
    `Target pengguna: ${cfg.audience?.trim() || "(identifikasi persona utama)"}`,
    `Ide mentah:\n${cfg.idea.trim()}`,
    `Batasan & preferensi:\n${cfg.constraints?.trim() || "(tidak ada batasan tambahan)"}`
  ].join("\n");
}

const COMPACT_SCHEMAS = {
  clarify: {
    project_name: "string",
    one_liner: "string (1 kalimat nilai produk)",
    domain_pack: "web-fullstack|pos-fnb|mobile-app|game-3d|ai-cli-api|landing-static",
    audience: "string",
    first_win: "string (kemenangan pertama yang langsung bisa dicoba user)",
    brief: "string (<=160 kata)",
    primary_workflows: ["string"],
    assumptions: [{ text: "string", confidence: "high|medium|low", validate: "string" }],
    defaults_chosen: [{ question: "string", decision: "string", reason: "string" }],
    cut_from_mvp: ["string"],
    success_signals: ["string"],
    questions: [
      {
        id: "Q-001",
        slot: "persona|aha|mvp_features|value_prop|retention",
        question: "string spesifik untuk ide ini",
        type: "text|single|multi",
        options: ["3-4 opsi konkret; kosong bila type=text"]
      }
    ],
    ai_questions: [
      {
        id: "A-001",
        question: "string (opsional 0-3 hal teknis paling ambigu)",
        why: "alasan spesifik",
        type: "text|single|multi",
        options: ["string"]
      }
    ]
  },
  prd: {
    version: "1.0",
    project_name: "string",
    one_liner: "string",
    summary: "string (<=180 kata)",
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
    non_functional: [{ id: "N-001", category: "Performance|Security|Reliability|UX", title: "string", target: "target angka terukur" }],
    features: [
      {
        id: "F-001",
        name: "Nama Fitur 2-4 kata",
        summary: "string ringkas",
        goal: "tujuan fitur dari sudut user",
        done_when: ["kriteria selesai konkret (3-5 butir)"],
        priority: "high|medium|low",
        phase: "Fase 1",
        sub_features: [{ name: "string", description: "string singkat" }]
      }
    ],
    flows: [{ name: "A. Nama alur", actor: "Kasir|Customer|User", phase_ref: "Fase 1", steps: ["langkah konkret berurut"] }],
    architecture_summary: "string (arsitektur lapisan sistem yang koheren, tanpa kontradiksi)",
    data_schema: [
      {
        entity: "nama_tabel",
        description: "kegunaan tabel",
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
        request_body: "contoh JSON singkat atau kosong untuk GET",
        response_sample: "contoh JSON singkat",
        feature_ref: "Nama Fitur persis dari features"
      }
    ],
    folder_tree: [{ path: "src/app/page.tsx", purpose: "Halaman utama" }],
    tech_stack: [{ layer: "Frontend|Backend|Database|Auth|Deploy", decision: "Nama + versi mayor", rationale: "alasan konkret", alternatives_rejected: ["alternatif — alasan ditolak"] }],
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
        title: "Kalimat kerja pendek (Buat/Ubah/Sambungkan ...)",
        feature: "Nama Fitur persis dari prd.features",
        milestone_ref: "M-001",
        requirement_refs: ["R-001"],
        status: "belum mulai",
        priority: "utama|penting|tambahan",
        layer: "scaffold|ui|data|api|integration|polish|test",
        description: "1-2 kalimat konkret",
        files_or_areas: ["path/file.ts"],
        acceptance_criteria: ["1-3 butir yang bisa diuji"],
        verification: "satu perintah shell nyata yang mengembalikan exit code (mis. npm run typecheck && npm test)",
        agent_prompt: "1-2 kalimat instruksi langsung untuk coding agent",
        depends_on: ["T-000"],
        size: "XS|S|M|L",
        agent_hint: "1 kalimat jebakan yang harus dihindari",
        behavior: {
          url: "http://127.0.0.1:5173/ (WAJIB untuk task UI, kosongkan/hapus untuk task backend/scaffold murni)",
          viewport: { width: 1280, height: 800 },
          server: { cmd: "npm run dev -- --host 127.0.0.1 --port 5173", ready: "http://127.0.0.1:5173/", timeoutSec: 60 },
          checks: [
            { type: "visible", selector: "body" },
            { type: "noConsoleError" },
            { type: "noHorizontalOverflow" }
          ]
        }
      }
    ]
  },
  repair: {
    patches: [
      {
        document: "prd|roadmap|tasks",
        collection: "requirements|non_functional|features|data_schema|local_storage_schema|api_contracts|folder_tree|tech_stack|milestones|tasks",
        action: "add|update|remove",
        target_id: "ID target (R-001/M-001/T-001 atau nama entity/fitur)",
        object: {}
      }
    ]
  }
};

export function buildStagePrompt(
  stage: PlanStageKey,
  cfg: PlanConfig,
  docs: PlanBundle,
  focus?: TaskChunkFocus | null
): PromptMessage[] {
  const domainId = detectDomainPack(cfg.idea, cfg.constraints, cfg.domainPack);
  const domain = getDomainPack(domainId);
  const scope = estimateScopeProfile(domainId, cfg);
  const starter = getStarterBlueprint(cfg.starterId);
  const sys = buildMasterSystemPrompt(cfg);
  const parts: string[] = [buildBriefContext(cfg)];

  if (stage === "clarify") {
    parts.push(
      "=== TAHAP 1: DISCOVERY & BRIEF ===",
      `Domain terdeteksi: ${domain.label} (${domain.id}) | Profil skala: ${scope.label}.`,
      "Susun brief kerja ringkas + first_win ('Kemenangan Pertama') + TEPAT 5 pertanyaan discovery spesifik untuk ide ini:",
      "- Q-001 slot 'persona' (type: text): siapa pengguna utama & cara kerja mereka sekarang.",
      "- Q-002 slot 'aha' (type: single): momen pertama user langsung merasakan manfaat produk.",
      "- Q-003 slot 'mvp_features' (type: multi): 3 fitur inti wajib MVP.",
      "- Q-004 slot 'value_prop' (type: single): keunggulan utama dibanding alternatif sekarang.",
      "- Q-005 slot 'retention' (type: single): alasan user kembali memakai produk ini.",
      "CHALLENGER MINDSET: Bila ada bagian ide mentah yang berisiko lemah secara UX/arsitektur/keamanan, tuliskan saran upgrade (Y > X) secara jelas di `defaults_chosen` atau tanyakan lewat `ai_questions` (0-3 butir krusial). Jangan hanya mengiyakan tanpa memberi nilai tambah arsitek.",
      "Wording & options wajib menyebut konteks nyata ide user (bukan generik).",
      "Skema JSON target:\n" + JSON.stringify(COMPACT_SCHEMAS.clarify)
    );
  }

  if (stage === "prd") {
    parts.push(
      "=== TAHAP 2: PRD, DESIGN DIRECTION & ARSITEKTUR ===",
      `Profil skala proyek: ${scope.label} (${scope.targetTasksHint}).`,
      "Brief hasil discovery:\n" + JSON.stringify(docs.brief || {}, null, 1),
      "Jika brief memiliki user_answers, jawaban user WAJIB menjadi sumber kebenaran utama PRD.",
      "ATURAN KHUSUS DOMAIN:\n- " + domain.prdGuidance.join("\n- "),
      ...(starter ? ["ATURAN STARTER TERKUNCI:\n- " + starter.lockPromptLines.join("\n- ")] : []),
      "Syarat kualitas PRD (proporsional, ketat di kontrak & hasil):",
      `- requirements: ${scope.requirementsRange} butir (R-001 dst), tiap butir punya 2-4 acceptance_criteria konkret berbasis perilaku yang bisa diuji.`,
      `- non_functional: ${scope.nonFunctionalRange} butir (N-001 dst) dengan target angka terukur (ms, FPS, MB, %, detik).`,
      `- features: ${scope.featuresRange} fitur inti (F-001 dst), nama 2-4 kata (dipakai persis di Roadmap & Tasks), masing-masing wajib punya goal, 3-5 done_when ('Selesai bila'), dan 2-4 sub_features.`,
      "- flows: 2-4 alur utama untuk diagram Sequence.",
      `- folder_tree: ${scope.folderTreeRange} entri path utama proyek sebagai peta awal yang jelas (bukan belenggu helper internal).`,
      "- DESIGN DIRECTION WAJIB (tulis ringkas di akhir `architecture_summary`): cantumkan mood visual, palet warna dominan + aksen (hex), arah tipografi, aturan anti-slop (maks 2 CTA Hero, filter/tab 1 baris utuh di desktop, kontras logo/SVG tinggi pada mode Terang & Gelap), dan kepadatan layout mobile/desktop.",
      "- Di `tech_stack`, sertakan HANYA library yang benar-benar akan dipakai (prinsip Ponytail — jangan masukkan library berat yang tidak perlu) serta `alternatives_rejected` yang jujur apabila ada opsi Y yang lebih baik daripada asumsi awal X.",
      "Skema JSON target:\n" + JSON.stringify(COMPACT_SCHEMAS.prd)
    );
  }

  if (stage === "roadmap") {
    const prd = docs.prd;
    const featNames = (prd?.features || []).map((f) => f.name);
    const reqIds = (prd?.requirements || []).map((r) => r.id);
    parts.push(
      "=== TAHAP 3: ROADMAP MILESTONE ===",
      `Profil skala proyek: ${scope.label} (${scope.targetTasksHint}).`,
      "Ringkasan PRD:\n" + JSON.stringify(prd || {}, null, 1),
      "DAFTAR RESMI (WAJIB salin persis):",
      `feature_refs = ${JSON.stringify(featNames)}`,
      `requirement_refs = ${JSON.stringify(reqIds)}`,
      `Pecah pekerjaan MVP menjadi ${scope.milestonesRange} milestone berurutan (M-001 dst) secara proporsional. Setiap fitur di prd.features dan setiap requirement scope 'mvp' wajib masuk minimal 1 milestone.`,
      "Skema JSON target:\n" + JSON.stringify(COMPACT_SCHEMAS.roadmap)
    );
  }

  if (stage === "tasks") {
    const prd = docs.prd;
    const roadmap = docs.roadmap;
    const featNames = (prd?.features || []).map((f) => f.name);
    const reqIds = (prd?.requirements || []).map((r) => r.id);
    const mIds = (roadmap?.milestones || []).map((m) => m.id);
    const compactPrd = prd
      ? {
          project_name: prd.project_name,
          storage_mode: prd.storage_mode,
          first_win: prd.first_win,
          architecture_summary: prd.architecture_summary,
          requirements: prd.requirements,
          features: prd.features,
          data_schema: prd.data_schema,
          local_storage_schema: prd.local_storage_schema,
          api_contracts: prd.api_contracts,
          folder_tree: prd.folder_tree,
          tech_stack: prd.tech_stack
        }
      : {};

    const scopeLine = focus
      ? `FOKUS CHUNK: buat task HANYA untuk milestone ${focus.milestone_ref} (${focus.title}), fitur ${JSON.stringify(focus.feature_refs)}, dan requirement ${JSON.stringify(focus.requirement_refs)}. Lanjutkan ID mulai ${focus.startId}; task sebelumnya yang sudah ada: ${JSON.stringify(focus.existingIds)}. Buat jumlah task seefisien mungkin (umumnya 2-5 task per milestone, hindari memecah perubahan sepele jadi banyak task terpisah).`
      : `Buat daftar task lengkap yang menutup SEMUA fitur dan SEMUA requirement scope 'mvp'. Target proporsional: ${scope.targetTasksHint}.`;

    const scaffoldRule =
      !starter && (!focus || focus.isFirst)
        ? "- WAJIB SCAFFOLD T-001: Karena tidak ada Starter terkunci dan proyek mulai dari folder kosong, task PERTAMA (T-001) WAJIB berupa `layer: \"scaffold\"` dengan judul mengandung kata 'Inisialisasi scaffold' / 'Setup struktur dasar' yang membuat `package.json` (skrip dev & build), `.gitignore`, dan konfigurasi TypeScript/bundler dasar sebelum task lain menjalankan `npm run build`."
        : "- Bila Starter terkunci atau ini chunk lanjutan, jangan duplikasi scaffold; lanjutkan langsung ke delta fitur.";

    parts.push(
      "=== TAHAP 4: TASK LIST SIAP EKSEKUSI (4-KUADRAN) ===",
      "Kontrak PRD:\n" + JSON.stringify(compactPrd, null, 1),
      "Roadmap:\n" + JSON.stringify(roadmap || {}, null, 1),
      "DAFTAR RESMI (WAJIB salin persis):",
      `feature = ${JSON.stringify(featNames)}`,
      `requirement_refs = ${JSON.stringify(reqIds)}`,
      `milestone_ref = ${JSON.stringify(mIds)}`,
      scopeLine,
      "ATURAN KHUSUS DOMAIN:\n- " + domain.taskGuidance.join("\n- "),
      "Aturan eksekusi task (Kontrak Worker audit_plan + Prinsip 4-Kuadran):",
      scaffoldRule,
      "- KETAT DI KONTRAK & HASIL: `acceptance_criteria` harus menguji perilaku nyata (kontrak data/API, interaksi user, edge case) agar agen tier rendah tidak salah arah.",
      "- LUWES DI CARA INTERNAL (Y > X): `files_or_areas` adalah peta kerja awal yang konsisten dengan `folder_tree`, BUKAN larangan merapikan helper internal. Di `agent_prompt` (1-2 kalimat padat), sebutkan kontrak wajib sekaligus tegaskan bahwa agen boleh memilih pendekatan implementasi atau kualitas UI (Y) yang lebih baik dari saran awal (X) selama kontrak publik, acceptance criteria, dan verifikasi tetap hijau.",
      "- `agent_hint` berisi jebakan teknis/visual nyata (mis. floating-point Rupiah, double-submit, orphan wrap filter desktop, kontras SVG di mode terang/gelap, dependensi menganggur di package.json, overflow 360px) — bukan aturan mikromanajemen gaya kode.",
      "- depends_on hanya ke ID task yang lebih kecil, priority berimbang (utama/penting/tambahan), dan layer tepat (scaffold/ui/data/api/integration/polish/test).",
      "- WAJIB BEHAVIOR UI: Setiap task yang menyentuh file/halaman UI (.tsx/.jsx/.html/.css, components/, pages/, views/, canvas) WAJIB memiliki objek `behavior` berisi `url` (http://127.0.0.1:PORT/...), `viewport`, `server: { cmd, ready, timeoutSec }`, dan `checks` valid (`visible`, `text` dengan `contains`, `canvasNotBlank` untuk 3D/chart, `noConsoleError`, `noHorizontalOverflow`). Task backend/scaffold murni tidak perlu `behavior`.",
      "- verification wajib berupa satu perintah shell nyata yang aman & mengembalikan exit code (utamakan `npm test` atau `node --test ...` yang cepat untuk task UI/fitur karena gerbang keras sudah menjalankan `npm run build`, pakai `npm run build` pada task scaffold/akhir) — DILARANG instruksi manual, DILARANG akhiran `|| true` / `; echo ok`, DILARANG perintah destruktif/download eksternal (curl|sh, rm -rf /), DILARANG mengarang skrip npm yang tidak ada (mis. `npm run test:e2e`, `npm run test:lighthouse`) kecuali task tersebut secara eksplisit mencantumkan `package.json` di `files_or_areas` dan menambahkan skrip itu, serta hindari operator di dalam kutip tunggal (cmd.exe Windows).",
      "- Jaga tiap field ringkas dan padat agar JSON utuh tidak terpotong.",
      "Skema JSON target:\n" + JSON.stringify(COMPACT_SCHEMAS.tasks)
    );
  }

  return [
    { role: "system", content: sys },
    { role: "user", content: parts.join("\n\n") }
  ];
}

/**
 * Focused, token-efficient surgical repair prompt: sends ONLY the blocker issues
 * plus the exact affected slices instead of dumping 25k tokens of unrelated text.
 */
export function buildRepairPrompt(
  cfg: PlanConfig,
  docs: PlanBundle,
  blockers: HealthIssue[]
): PromptMessage[] {
  const sys = buildMasterSystemPrompt(cfg);
  const featNames = (docs.prd?.features || []).map((f) => f.name);
  const reqIds = (docs.prd?.requirements || []).map((r) => r.id);
  const mIds = (docs.roadmap?.milestones || []).map((m) => m.id);
  const taskIds = (docs.tasks?.tasks || []).map((t) => t.id);

  const affectedIds = new Set(blockers.map((b) => b.targetId).filter(Boolean));
  const focusedTasks =
    affectedIds.size > 0 && affectedIds.size < (docs.tasks?.tasks.length || 0)
      ? (docs.tasks?.tasks || []).filter((t) => affectedIds.has(t.id))
      : docs.tasks?.tasks || [];
  const focusedNfr = (docs.prd?.non_functional || []).filter(
    (nf) => affectedIds.size === 0 || affectedIds.has(nf.id)
  );

  const user = [
    "=== PERBAIKAN BEDAH (SURGICAL REPAIR) ===",
    "Perbaiki HANYA daftar masalah di bawah ini dengan patch minimal yang tepat sasaran. Jangan merusak bagian yang sudah benar dan DILARANG menyelipkan aksara non-Latin/CJK.",
    "MASALAH YANG HARUS DIPERBAIKI:\n" + JSON.stringify(blockers, null, 1),
    "REFERENSI RESMI:",
    `storage_mode = ${JSON.stringify(docs.prd?.storage_mode || "database")}`,
    `features = ${JSON.stringify(featNames)}`,
    `requirement_refs = ${JSON.stringify(reqIds)}`,
    `milestone_refs = ${JSON.stringify(mIds)}`,
    `existing_task_ids = ${JSON.stringify(taskIds)}`,
    "Task terkait:\n" + JSON.stringify(focusedTasks, null, 1),
    "Non-Functional terkait:\n" + JSON.stringify(focusedNfr, null, 1),
    "Data Schema & API Contracts saat ini:\n" +
      JSON.stringify(
        {
          data_schema: docs.prd?.data_schema || [],
          local_storage_schema: docs.prd?.local_storage_schema || [],
          api_contracts: docs.prd?.api_contracts || []
        },
        null,
        1
      ),
    "Balas HANYA objek JSON patches sesuai skema:\n" + JSON.stringify(COMPACT_SCHEMAS.repair)
  ].join("\n\n");

  return [
    { role: "system", content: sys },
    { role: "user", content: user }
  ];
}
