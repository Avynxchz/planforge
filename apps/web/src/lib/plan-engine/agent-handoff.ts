import { CONNECT_AGENTS, mcpServerNameV2, type ConnectMode } from "./connect-bundle.ts";
import type { WorkerProcessStatus } from "./monitor-helpers.ts";
import type { Delivery } from "./delivery.ts";

export interface HandoffTutorialStep {
  step: number;
  title: string;
  detail: string;
  done?: boolean;
}

export interface ExecutionStoppageSignal {
  state: "active" | "likely_stopped" | "idle_standby" | "not_started" | "completed";
  reasonCode:
    | Delivery["reasonCode"]
    | "none"
    | "completed"
    | "not_started"
    | "rate_limit"
    | "failed_gate"
    | "worker_stopped"
    | "idle_timeout";
  headline: string;
  reasonText: string;
  detectedAgentKey: string;
  lastActivityAt: string | null;
  idleMinutes: number | null;
  rateLimitDetected: boolean;
  rateLimitEvidence: string | null;
  doneTasks: number;
  totalTasks: number;
  remainingTasks: number;
  pendingGiliranId: string | null;
  recommendedTargets: string[];
}

export const HANDOFF_AGENT_PRIORITY: string[] = [
  "agy",
  "cursor",
  "claude",
  "codex",
  "vscode",
  "opencode",
  "windsurf",
  "cline",
  "workbuddy",
  "generic"
];

export function recommendTargetAgents(currentAgentKey: string): string[] {
  const cur = CONNECT_AGENTS[currentAgentKey] ? currentAgentKey : "opencode";
  const preferred: Record<string, string[]> = {
    opencode: ["agy", "cursor", "claude", "codex", "vscode", "windsurf"],
    agy: ["cursor", "claude", "opencode", "codex", "vscode", "windsurf"],
    cursor: ["agy", "claude", "opencode", "codex", "vscode", "windsurf"],
    claude: ["agy", "cursor", "codex", "opencode", "vscode", "windsurf"],
    vscode: ["agy", "cursor", "claude", "opencode", "codex", "windsurf"],
    codex: ["agy", "cursor", "claude", "opencode", "vscode", "windsurf"]
  };
  const base = preferred[cur] || HANDOFF_AGENT_PRIORITY;
  const filtered = base.filter((k) => k !== cur && Boolean(CONNECT_AGENTS[k]));
  for (const fallback of HANDOFF_AGENT_PRIORITY) {
    if (fallback !== cur && !filtered.includes(fallback) && CONNECT_AGENTS[fallback]) {
      filtered.push(fallback);
    }
  }
  return filtered;
}

export function buildAgentHandoffPrompt(params: {
  delivery?: Delivery;
  projectDir: string;
  fromAgentKey?: string | null;
  targetAgentKey: string;
  connectMode: ConnectMode;
  doneTasks: number;
  totalTasks: number;
  gitSummary?: string;
  lastTask?: string | null;
  nextTaskId?: string | null;
  nextTaskTitle?: string | null;
  giliranCount?: number;
  pendingGiliranId?: string | null;
}): string {
  const targetAgent = CONNECT_AGENTS[params.targetAgentKey] || CONNECT_AGENTS.generic;
  const fromAgent = params.fromAgentKey ? CONNECT_AGENTS[params.fromAgentKey] : null;
  const normDir = params.projectDir.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  const remaining = Math.max(0, params.totalTasks - params.doneTasks);

  const progressSummary = [
    `${params.doneTasks}/${params.totalTasks} task selesai`,
    remaining > 0 ? `${remaining} task tersisa` : "semua task dikerjakan",
    params.gitSummary || "Git: belum dikonfirmasi, periksa state.json dan git status",
    params.lastTask ? `terakhir ${params.lastTask}` : "",
    params.delivery ? `${params.giliranCount ?? 0} GILIRAN dibuka, ${params.delivery.acceptedGiliranCount} diterima` :
      params.giliranCount ? `${params.giliranCount} GILIRAN tercatat` : "",
    params.delivery && params.delivery.reasonCode !== "work" ? params.delivery.reasonText : ""
  ]
    .filter(Boolean)
    .join(" · ");

  if (params.delivery?.retryTaskId) return `Folder ${normDir}. Baca ${targetAgent.rules}. ${progressSummary}\nCek node worker.mjs cli status sebelum melanjutkan.`;
  const nextLabel = params.pendingGiliranId
    ? `${params.pendingGiliranId} (gerbang penuh)`
    : params.nextTaskId
      ? `${params.nextTaskId}${params.nextTaskTitle ? ` (${params.nextTaskTitle})` : ""}`
      : "task berikutnya";

  const handoffOrigin = fromAgent
    ? `Estafet proyek dari ${fromAgent.label} ke ${targetAgent.label}. `
    : `Lanjutkan estafet PlanForge di ${targetAgent.label}. `;

  if (params.connectMode === "cli-only") {
    return [
      `${handoffOrigin}Baca ${targetAgent.rules} & .planforge/DESIGN.md di folder ${normDir} (Mode Tanpa-MCP / Terminal CLI).`,
      `Status ledger saat ini: ${progressSummary}. Pekerjaan berikutnya: ${nextLabel}.`,
      `1. Jalankan \`node worker.mjs cli status\` di terminal dan pastikan folder proyek cocok.`,
      `2. JANGAN mengulang atau merusak ${params.doneTasks} task yang sudah selesai; langsung jalankan \`node worker.mjs cli next\`, kerjakan tugas/GILIRAN tersebut sampai hijau, lalu laporkan \`node worker.mjs cli done <ID> --proof "<bukti nyata>"\` berulang hingga Worker mengonfirmasi semua task dan GILIRAN wajib lulus. Jika verifikasi berjalan, tunggu hasilnya. Patuhi BERHENTI.`
    ].join("\n");
  }

  if (params.connectMode === "global-mcp") {
    return [
      `${handoffOrigin}Baca ${targetAgent.rules} & .planforge/DESIGN.md, gunakan connector MCP global \`planforge\` dengan parameter projectDir: "${normDir}".`,
      `Status ledger saat ini: ${progressSummary}. Pekerjaan berikutnya: ${nextLabel}.`,
      `1. Panggil plan_status({ projectDir: "${normDir}" }) untuk memastikan folder proyek cocok. Jika berbeda, STOP.`,
      `2. JANGAN mengulang ${params.doneTasks} task yang sudah selesai; langsung panggil next_task({ projectDir: "${normDir}" }) lalu ulangi loop otomatis (kerjakan -> verifikasi -> mark_done -> pantau verify_status jika status running) sampai Worker mengonfirmasi semua task dan GILIRAN wajib lulus. Jika verifikasi berjalan, tunggu hasilnya. Patuhi BERHENTI.`
    ].join("\n");
  }

  const serverName = mcpServerNameV2(normDir);
  return [
    `${handoffOrigin}Baca ${targetAgent.rules} & .planforge/DESIGN.md, gunakan connector ${serverName}.`,
    `Status ledger saat ini: ${progressSummary}. Pekerjaan berikutnya: ${nextLabel}.`,
    `1. Panggil plan_status dan pastikan folder proyek cocok (${normDir}). Jika tidak cocok, STOP.`,
    `2. JANGAN mengulang ${params.doneTasks} task yang sudah selesai; langsung panggil next_task lalu lanjutkan loop otomatis (kerjakan -> verifikasi -> mark_done -> pantau verify_status jika status running) sampai Worker mengonfirmasi semua task dan GILIRAN wajib lulus. Jika verifikasi berjalan, tunggu hasilnya. Patuhi BERHENTI.`
  ].join("\n");
}

export function buildBeginnerHandoffTutorial(params: {
  projectDir: string;
  fromAgentKey?: string | null;
  targetAgentKey: string;
  connectMode: ConnectMode;
  doneTasks: number;
  totalTasks: number;
  nextLabel: string;
  needsIdeReload: boolean;
  globalAutoInstalled?: boolean;
}): HandoffTutorialStep[] {
  const fromLabel =
    (params.fromAgentKey && CONNECT_AGENTS[params.fromAgentKey]?.label) || "Agen sebelumnya";
  const targetAgent = CONNECT_AGENTS[params.targetAgentKey] || CONNECT_AGENTS.generic;
  const remaining = Math.max(0, params.totalTasks - params.doneTasks);

  let step3Title = "Cek Koneksi Connector";
  let step3Detail = "";
  if (params.connectMode === "cli-only") {
    step3Title = "Tanpa Pengaturan MCP (Siap Langsung!)";
    step3Detail = `Mode Tanpa-MCP aktif: ${targetAgent.label} tidak butuh konfigurasi MCP apa pun, cukup akses terminal di folder proyek.`;
  } else if (params.connectMode === "global-mcp") {
    step3Title = params.globalAutoInstalled
      ? `Reload MCP 1x di ${targetAgent.label}`
      : `Global MCP \`planforge\` Siap Pakai`;
    step3Detail = params.globalAutoInstalled
      ? `Router Global MCP 'planforge' baru saja otomatis didaftarkan ke ${targetAgent.label}. Klik Reload/Refresh MCP di ${targetAgent.label} (1x ini saja), lalu lanjut ke langkah 4.`
      : `Router Global MCP 'planforge' sudah terhubung ke folder ini. Kalau baru menyalakan ${targetAgent.label}, cukup pastikan toggle MCP 'planforge' aktif (klik Refresh jika belum hijau).`;
  } else {
    step3Title = `Reload MCP Proyek di ${targetAgent.label}`;
    step3Detail = `File konfigurasi ${targetAgent.file || "MCP"} sudah diperbarui di folder proyek. ${targetAgent.hint}`;
  }

  return [
    {
      step: 1,
      done: true,
      title: `Progres dari ${fromLabel} di Ledger`,
      detail: `${params.doneTasks} dari ${params.totalTasks} task sudah tercatat di .planforge/state.json. Periksa status Git secara terpisah. Sisa ${remaining} task. Periksa ${params.nextLabel}.`
    },
    {
      step: 2,
      title: `Buka Folder Proyek di ${targetAgent.label}`,
      detail: `Tutup/pause chat ${fromLabel}, lalu buka folder "${params.projectDir}" di ${targetAgent.label} (File -> Open Folder).`
    },
    {
      step: 3,
      title: step3Title,
      detail: step3Detail
    },
    {
      step: 4,
      title: `Tempel Prompt Sambung di Chat ${targetAgent.label}`,
      detail: `Prompt sambung sudah otomatis disalin ke clipboard (bisa salin ulang di bawah). Buka chat baru di ${targetAgent.label} -> tekan Ctrl+V -> Enter. Cek status sebelum melanjutkan dari ${params.nextLabel}.`
    }
  ];
}

export function classifyStoppageFromMetrics(params: {
  delivery?: Delivery;
  workerProcess: WorkerProcessStatus;
  done: number;
  inProgress: number;
  failed: number;
  total: number;
  calls: number;
  consecFails: number;
  pendingGiliranId: string | null;
  idleMinutes: number | null;
  lastActivityAt: string | null;
  rateLimitEvidence: string | null;
  detectedAgentKey: string;
  hasActiveVerifyJob?: boolean;
  reviewBlocked?: boolean;
}): ExecutionStoppageSignal {
  const remainingTasks = Math.max(0, params.total - params.done);
  const allCompleted = params.delivery ? params.delivery.reasonCode === "completed" :
    params.total > 0 && remainingTasks === 0 && params.failed === 0 &&
    !params.hasActiveVerifyJob && !params.pendingGiliranId && !params.reviewBlocked;
  const agentLabel = CONNECT_AGENTS[params.detectedAgentKey]?.label || params.detectedAgentKey;
  const recommendedTargets = recommendTargetAgents(params.detectedAgentKey);
  const hasStarted =
    params.done > 0 ||
    params.inProgress > 0 ||
    params.failed > 0 ||
    params.calls > 0 ||
    Boolean(params.pendingGiliranId);

  const delivery = params.delivery;
  if (delivery && delivery.reasonCode !== "work") {
    const state = allCompleted ? "completed" : delivery.reasonCode === "verifying" ? "active" : "likely_stopped";
    return {
      state, reasonCode: delivery.reasonCode, headline: delivery.headline, reasonText: delivery.reasonText,
      detectedAgentKey: params.detectedAgentKey, lastActivityAt: params.lastActivityAt, idleMinutes: params.idleMinutes,
      rateLimitDetected: false, rateLimitEvidence: null, doneTasks: params.done, totalTasks: params.total,
      remainingTasks, pendingGiliranId: params.pendingGiliranId, recommendedTargets: delivery.canResume ? recommendedTargets : []
    };
  }
  if (params.reviewBlocked && remainingTasks === 0) {
    return {
      state: "likely_stopped", reasonCode: "failed_gate", headline: "Review belum disetujui",
      reasonText: "Gerbang penuh dihentikan atau dilewati manusia. Periksa status Worker sebelum delivery.",
      detectedAgentKey: params.detectedAgentKey, lastActivityAt: params.lastActivityAt, idleMinutes: params.idleMinutes,
      rateLimitDetected: false, rateLimitEvidence: null, doneTasks: params.done, totalTasks: params.total,
      remainingTasks, pendingGiliranId: params.pendingGiliranId, recommendedTargets
    };
  }
  if (allCompleted) {
    return {
      state: "completed",
      reasonCode: "completed",
      headline: "Seluruh Task Proyek Selesai",
      reasonText: `Semua ${params.total} task sudah selesai dikerjakan dan terverifikasi.`,
      detectedAgentKey: params.detectedAgentKey,
      lastActivityAt: params.lastActivityAt,
      idleMinutes: params.idleMinutes,
      rateLimitDetected: false,
      rateLimitEvidence: null,
      doneTasks: params.done,
      totalTasks: params.total,
      remainingTasks: 0,
      pendingGiliranId: null,
      recommendedTargets
    };
  }

  if (!hasStarted) {
    return {
      state: "not_started",
      reasonCode: "not_started",
      headline: "Belum Mulai Dijalankan Agen",
      reasonText: `Folder proyek sudah siap untuk ${agentLabel}. Tempel Prompt Kickoff di chat IDE untuk memulai dari T-001.`,
      detectedAgentKey: params.detectedAgentKey,
      lastActivityAt: params.lastActivityAt,
      idleMinutes: params.idleMinutes,
      rateLimitDetected: false,
      rateLimitEvidence: null,
      doneTasks: params.done,
      totalTasks: params.total,
      remainingTasks,
      pendingGiliranId: params.pendingGiliranId,
      recommendedTargets
    };
  }

  const rateLimitDetected = Boolean(params.rateLimitEvidence);
  const workerInactive =
    !params.hasActiveVerifyJob &&
    (params.workerProcess.state === "standby" ||
      params.workerProcess.state === "not_installed" ||
      params.workerProcess.state === "stale");
  const idleStalled =
    !params.hasActiveVerifyJob && params.idleMinutes !== null && params.idleMinutes >= 5;

  if (rateLimitDetected) {
    return {
      state: "likely_stopped",
      reasonCode: "rate_limit",
      headline: `Limit / Kuota Agen Terdeteksi — Siap Pindah ke Agen Lain`,
      reasonText: `${agentLabel} kemungkinan kehabisan token atau terkena batas limit saat ${params.done}/${params.total} task selesai. Progres tercatat di ledger — pindahkan sisa ${remainingTasks} task dalam 1 klik.`,
      detectedAgentKey: params.detectedAgentKey,
      lastActivityAt: params.lastActivityAt,
      idleMinutes: params.idleMinutes,
      rateLimitDetected: true,
      rateLimitEvidence: params.rateLimitEvidence,
      doneTasks: params.done,
      totalTasks: params.total,
      remainingTasks,
      pendingGiliranId: params.pendingGiliranId,
      recommendedTargets
    };
  }

  if (params.failed > 0 || params.consecFails > 0) {
    return {
      state: "likely_stopped",
      reasonCode: "failed_gate",
      headline: `Eksekusi Terhenti (${params.failed || params.consecFails} kendala)`,
      reasonText: `Pekerjaan berhenti di tengah jalan pada ${params.done}/${params.total} task. Kamu bisa langsung memulihkan di agen yang sama atau memindahkan sisa ${remainingTasks} task ke agen lain.`,
      detectedAgentKey: params.detectedAgentKey,
      lastActivityAt: params.lastActivityAt,
      idleMinutes: params.idleMinutes,
      rateLimitDetected: false,
      rateLimitEvidence: null,
      doneTasks: params.done,
      totalTasks: params.total,
      remainingTasks,
      pendingGiliranId: params.pendingGiliranId,
      recommendedTargets
    };
  }

  if (idleStalled) {
    return {
      state: "likely_stopped",
      reasonCode: "idle_timeout",
      headline: `Agen Berhenti / Idle ${params.idleMinutes} Menit — Sisa ${remainingTasks} Task Siap Dilanjutkan`,
      reasonText: `Tidak ada pembaruan progres dari ${agentLabel} selama ${params.idleMinutes} menit (sering terjadi saat kuota/token chat habis atau sesi timeout). Progres ${params.done}/${params.total} task aman dan siap dipindahkan ke agen lain dalam 1 klik.`,
      detectedAgentKey: params.detectedAgentKey,
      lastActivityAt: params.lastActivityAt,
      idleMinutes: params.idleMinutes,
      rateLimitDetected: false,
      rateLimitEvidence: null,
      doneTasks: params.done,
      totalTasks: params.total,
      remainingTasks,
      pendingGiliranId: params.pendingGiliranId,
      recommendedTargets
    };
  }

  if (workerInactive) {
    return {
      state: "likely_stopped",
      reasonCode: "worker_stopped",
      headline: `${agentLabel} Tidak Sedang Berjalan · Sisa ${remainingTasks} Task Siap Lanjut`,
      reasonText: `${params.done}/${params.total} task tercatat selesai${
        params.pendingGiliranId ? ` (menunggu ${params.pendingGiliranId})` : ""
      }, dan proses ${agentLabel} sedang tidak aktif. Bila token/limit di ${agentLabel} habis, pindahkan ke agen lain dengan 1 klik di bawah.`,
      detectedAgentKey: params.detectedAgentKey,
      lastActivityAt: params.lastActivityAt,
      idleMinutes: params.idleMinutes,
      rateLimitDetected: false,
      rateLimitEvidence: null,
      doneTasks: params.done,
      totalTasks: params.total,
      remainingTasks,
      pendingGiliranId: params.pendingGiliranId,
      recommendedTargets
    };
  }

  return {
    state: "active",
    reasonCode: "none",
    headline: `Worker ${agentLabel} Aktif Mengerjakan Proyek`,
    reasonText: `${params.done}/${params.total} task selesai. Jika chat ${agentLabel} tiba-tiba kena limit token, kamu tetap bisa pindah agen kapan saja dari panel ini.`,
    detectedAgentKey: params.detectedAgentKey,
    lastActivityAt: params.lastActivityAt,
    idleMinutes: params.idleMinutes,
    rateLimitDetected: false,
    rateLimitEvidence: null,
    doneTasks: params.done,
    totalTasks: params.total,
    remainingTasks,
    pendingGiliranId: params.pendingGiliranId,
    recommendedTargets
  };
}
