import type { TaskItem, TasksDoc } from "./schema";

export interface LedgerHardGateEntry {
  id?: string;
  status?: "passed" | "failed" | "unavailable" | "deferred" | "skipped";
  pass?: boolean | null;
  deferred?: boolean;
  code?: number | null;
  blocking?: boolean;
}

export interface LedgerGateObject {
  fullContract?: string;
  hard?: LedgerHardGateEntry[];
  verify?: { pass?: boolean | null; dilewati?: boolean; hasil?: { cached?: boolean; status?: string }[] };
  behavior?: { pass?: boolean | null; dilewati?: boolean; wajib?: boolean };
  at?: string;
}

export interface GitDelivery {
  status: "committed" | "disabled" | "unavailable" | "failed" | "partial" | "ownership_conflict" | "pending";
  sha?: string;
}

function deliverySha(entry: { git?: GitDelivery; commit?: string }, fallback?: string) {
  if (!entry.git) return entry.commit || fallback;
  return entry.git.status === "committed" && /^[0-9a-f]{40,64}$/.test(entry.git.sha || "") ? entry.git.sha : undefined;
}

export function gitSummary(state: WorkerStateDisk) {
  const counts = new Map<string, number>();
  for (const entry of Object.values(state.tasks || {})) {
    if (entry?.status !== "selesai") continue;
    const status = deliverySha(entry) && entry.git ? "committed" :
      entry.git && ["disabled", "unavailable", "failed", "partial", "ownership_conflict", "pending"].includes(entry.git.status)
        ? entry.git.status : "unknown";
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return "Git (task): " + ([...counts].map(([name, n]) => name + "=" + n).join(", ") || "belum ada bukti");
}

export interface LedgerTaskEntry {
  evidence?: { status: string; jobId?: string; contract?: string; seal?: string };
  pendingReview?: boolean;
  status?: string;
  tries?: number;
  gate?: LedgerGateObject | string | null;
  note?: string;
  finishedAt?: string;
  startedAt?: string;
  git?: GitDelivery;
  commit?: string;
}

export interface WorkerHistoryEntry {
  coverage?: [string, string, string][];
  contract?: string;
  candidate?: string;
  seal?: string;
  final?: boolean;
  checks?: Record<string, LedgerGateObject>;
  assurance?: string;
  jobId?: string;
  previous?: LedgerTaskEntry;
  at?: string;
  gate?: string;
  from?: string;
  to?: string;
  cek?: string[];
  out?: string;
  // Legacy / generic shape fallback
  task?: string;
  status?: string;
  note?: string;
  git?: GitDelivery;
  commit?: string;
}

export interface WorkerStateDisk {
  giliran?: { id?: string; from?: string; to?: string; langkah?: string[]; gagal?: boolean | string;
    recheck?: string[]; coverage?: string[]; dibuka?: string; diserahkan?: string; tries?: number; note?: string } | null;
  fullHalt?: unknown;
  runId?: string;
  startedAt?: string;
  runStartedAt?: string;
  calls?: number;
  callsThisRun?: number;
  mcpCalls?: number;
  mcpCallsAtRunStart?: number;
  giliranKe?: number;
  lastFullMark?: string | null;
  doneTasks?: number;
  sinceFull?: number;
  consecFails?: number;
  lastTask?: string | null;
  rev?: number;
  planFingerprint?: string;
  tasks?: Record<string, LedgerTaskEntry>;
  history?: WorkerHistoryEntry[];
}

export interface MonitorTaskGateSummary {
  hardPassed: number;
  hardTotal: number;
  verifyPass: boolean | null;
  behaviorPass: boolean | null;
  finishedAt: string | null;
}

export interface MonitorActivityEvent {
  id: string;
  kind: "giliran" | "task" | "commit" | "gate" | "info";
  title: string;
  badge: string;
  tone: "ok" | "warn" | "error" | "info";
  detail: string;
  commit?: string;
  timeLabel?: string;
  at?: string;
}

export interface WorkerProcessStatus {
  state: "running" | "stale" | "standby" | "not_installed";
  pid: number | null;
  workerInstalled: boolean;
  mcpConfigPresent: boolean;
  ageMinutes: number | null;
  label: string;
  detail: string;
}

const VALID_TASK_STATUSES = new Set<TaskItem["status"]>([
  "belum mulai",
  "dikerjakan",
  "selesai",
  "terkendala",
  "gagal"
]);

export function normalizeLedgerStatus(raw: unknown, fallback: TaskItem["status"] = "belum mulai"): TaskItem["status"] {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "done") return "selesai";
  if (s === "blocked") return "terkendala";
  if (s === "failed") return "gagal";
  if (VALID_TASK_STATUSES.has(s as TaskItem["status"])) {
    return s as TaskItem["status"];
  }
  return fallback;
}

/**
 * In MCP mode, worker.mjs leaves `tries: 0` when a task succeeds on the first pass
 * (and only increments `tries` on retries/failures). Surface a clear human count:
 * at least 1 attempt once completed or failed.
 */
export function resolveTaskAttempts(status: string, rawTries: unknown): number {
  const n = Math.max(0, Number(rawTries) || 0);
  if (n > 0) return n;
  if (status === "selesai" || status === "gagal" || status === "terkendala") return 1;
  return 0;
}

export function extractGateSummary(entry?: LedgerTaskEntry | null): MonitorTaskGateSummary {
  const gate = entry && entry.gate && typeof entry.gate === "object" ? entry.gate : null;
  const hardList = Array.isArray(gate?.hard) ? gate.hard : [];
  const hardPassed = hardList.filter((h) => h && h.pass === true && !h.deferred).length;
  const verifyPass =
    gate?.verify && typeof gate.verify.pass === "boolean" && !gate.verify.dilewati
      ? gate.verify.pass
      : null;
  const behaviorPass =
    gate?.behavior && typeof gate.behavior.pass === "boolean" && !gate.behavior.dilewati
      ? gate.behavior.pass
      : null;
  return {
    hardPassed,
    hardTotal: hardList.length,
    verifyPass,
    behaviorPass,
    finishedAt: entry?.finishedAt || (entry?.status === "selesai" && gate?.at) || null
  };
}

export function resolveWorkerCallMetrics(state: WorkerStateDisk): {
  totalCalls: number;
  cliCalls: number;
  mcpCalls: number;
  giliranCount: number;
  mode: "mcp" | "cli" | "idle";
} {
  const cliCalls = Math.max(0, Number(state.calls) || 0);
  const mcpCalls = Math.max(0, Number(state.mcpCalls) || 0);
  const historyGiliran = Array.isArray(state.history)
    ? state.history.filter((h) => Boolean(h?.gate && /GILIRAN/i.test(h.gate))).length
    : 0;
  const giliranCount = Math.max(0, Number(state.giliranKe) || 0, historyGiliran + Number(Boolean(state.giliran?.id)));
  // Connector work includes the Supervisor CLI. Only the core agent runner
  // increments calls. Task completion alone cannot establish either count.
  const totalCalls = cliCalls + mcpCalls;
  const mode: "mcp" | "cli" | "idle" =
    mcpCalls > 0 ? "mcp" : cliCalls > 0 ? "cli" : "idle";
  return { totalCalls, cliCalls, mcpCalls, giliranCount, mode };
}

function formatClockLabel(iso?: string): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function summarizeGiliranOutput(out?: string): string {
  const text = String(out || "").trim();
  if (!text) return "Tidak ada laporan review tersimpan.";

  const parts: string[] = [];
  const fixedMatch = /"fixed"\s*:\s*\[([^\]]*)\]/.exec(text);
  if (fixedMatch) {
    const count = (fixedMatch[1].match(/"[^"]+"/g) || []).length;
    if (count > 0) parts.push(`${count} perbaikan`);
  }
  const measuredMatch = /"measured"\s*:\s*"([^"]{4,160})"/.exec(text);
  if (measuredMatch) {
    parts.push(measuredMatch[1]);
  }
  if (parts.length > 0) {
    return parts.join(" · ").slice(0, 180);
  }
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > 150 ? `${compact.slice(0, 147)}...` : compact;
}

function summarizeTaskNote(note?: string, gate?: MonitorTaskGateSummary): string {
  const chips: string[] = [];
  if (gate && gate.hardTotal > 0) chips.push(`gerbang ${gate.hardPassed}/${gate.hardTotal} OK`);
  if (gate?.verifyPass === true) chips.push("verifikasi OK");
  else if (gate?.verifyPass === false) chips.push("verifikasi gagal");
  if (gate?.behaviorPass === true) chips.push("browser OK");
  else if (gate?.behaviorPass === false) chips.push("browser gagal");

  const raw = String(note || "").replace(/\s+/g, " ").trim();
  if (chips.length > 0) {
    return chips.join(" · ");
  }
  if (raw) {
    return raw.length > 140 ? `${raw.slice(0, 137)}...` : raw;
  }
  return "Task tercatat selesai di ledger worker.";
}

export function parseRunLogCommits(runLogText: string): Map<string, string> {
  const map = new Map<string, string>();
  const lines = String(runLogText || "").split(/\r?\n/);
  for (const line of lines) {
    const m = /commit\s+([A-Z]+-\d+)\s*:\s*\[[^\]]*\s([0-9a-f]{7,40})\]/i.exec(line);
    if (m) {
      map.set(m[1].toUpperCase(), m[2].slice(0, 8));
    }
  }
  return map;
}

/**
 * Parses recent high-signal lines from `.planforge/RUN_LOG.md` when state.history/tasks lack granular details.
 */
export function parseRunLogEvents(runLogText: string, limit = 16): MonitorActivityEvent[] {
  const lines = String(runLogText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: MonitorActivityEvent[] = [];

  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    const line = lines[i];
    const m = /^-\s*\[(\d{2}:\d{2}:\d{2})\]\s*(.+)$/.exec(line);
    if (!m) continue;
    const timeLabel = m[1].slice(0, 5);
    const body = m[2].trim();

    const commitMatch = /^commit\s+([A-Z]+-\d+)\s*:\s*\[[^\]]*\s([0-9a-f]{7,40})\]\s*([^·]+)/i.exec(body);
    if (commitMatch) {
      out.push({
        id: `runlog-commit-${i}`,
        kind: "commit",
        title: commitMatch[1].toUpperCase(),
        badge: "commit",
        tone: "ok",
        detail: commitMatch[3].trim().slice(0, 130),
        commit: commitMatch[2].slice(0, 8),
        timeLabel
      });
      continue;
    }

    const doneMatch = /^([A-Z]+-\d+)\s+mark_done\s+lewat\s+MCP:\s*(DITERIMA|DITOLAK)\s*(.*)$/i.exec(body);
    if (doneMatch) {
      const accepted = doneMatch[2].toUpperCase() === "DITERIMA";
      const rest = doneMatch[3].replace(/^[\s—·-]+/, "").trim();
      out.push({
        id: `runlog-done-${i}`,
        kind: doneMatch[1].toUpperCase().startsWith("GILIRAN") ? "giliran" : "task",
        title: doneMatch[1].toUpperCase(),
        badge: accepted ? "diterima" : "ditolak",
        tone: accepted ? "ok" : "warn",
        detail: rest ? rest.slice(0, 140) : accepted ? "Diverifikasi dan diterima oleh worker." : "Ditolak gerbang verifikasi.",
        timeLabel
      });
    }
  }
  return out;
}

/**
 * Builds a rich, human-readable worker activity feed from `state.json` (`history` + `tasks`)
 * enriched with commit SHAs from `.planforge/RUN_LOG.md`. Never emits blank "EVENT" boxes.
 */
export function buildMonitorActivityLog(
  state: WorkerStateDisk,
  taskTitleById: Record<string, string>,
  runLogText = "",
  limit = 25
): MonitorActivityEvent[] {
  const commitMap = parseRunLogCommits(runLogText);
  const combined: Array<MonitorActivityEvent & { sortMs: number }> = [];

  // 1. Real worker Full Gate (GILIRAN-n) history entries (plus legacy generic entries)
  for (let i = 0; i < (state.history || []).length; i++) {
    const h = state.history![i];
    if (!h) continue;
    const at = h.at || "";
    const sortMs = at ? Date.parse(at) || 0 : 0;

    if (h.gate) {
      const gateId = h.gate.toUpperCase();
      const range = h.coverage?.map(([id]) => id).join(", ") ||
        (h.from && h.to ? `${h.from}..${h.to}` : h.from || h.to || "Full Gate");
      const cekOk = Array.isArray(h.cek) ? h.cek.filter((c) => /=OK/i.test(c)).length : 0;
      const cekTotal = Array.isArray(h.cek) ? h.cek.length : 0;
      const badge = cekTotal > 0 ? `${range} · ${cekOk}/${cekTotal} OK` : range;
      combined.push({
        id: `hist-${gateId}-${i}`,
        kind: "giliran",
        title: gateId,
        badge,
        tone: h.assurance === "declared" && cekTotal > 0 && cekOk === cekTotal ? "ok" : "warn",
        detail: h.assurance === "declared" ? "Deklarasi agen dan cek ulang Worker. Independensi belum diautentikasi." :
          summarizeGiliranOutput(h.out),
        commit: deliverySha(h, commitMap.get(gateId)),
        timeLabel: formatClockLabel(at),
        at,
        sortMs
      });
    } else if (h.task || h.note) {
      const taskId = h.task || "WORKER";
      combined.push({
        id: `hist-legacy-${i}`,
        kind: "task",
        title: taskId,
        badge: h.status || "update",
        tone: h.status === "gagal" ? "error" : h.status === "terkendala" ? "warn" : "ok",
        detail: h.note || "Pembaruan eksekusi worker.",
        commit: deliverySha(h, commitMap.get(taskId.toUpperCase())),
        timeLabel: formatClockLabel(at),
        at,
        sortMs
      });
    }
  }

  // 2. Per-task ledger completions & failures with timestamps
  for (const [taskId, entry] of Object.entries(state.tasks || {})) {
    if (!entry || !entry.status || entry.status === "belum mulai") continue;
    const gate = extractGateSummary(entry);
    const at = entry.finishedAt || gate.finishedAt || entry.startedAt || "";
    const sortMs = at ? Date.parse(at) || 0 : 0;
    const titleSuffix = taskTitleById[taskId] ? `${taskTitleById[taskId]} — ` : "";
    const summary = summarizeTaskNote(entry.note, gate);
    combined.push({
      id: `task-${taskId}`,
      kind: "task",
      title: taskId,
      badge: entry.status + (entry.git ? " · Git " + entry.git.status : ""),
      tone:
        entry.status === "selesai"
          ? "ok"
          : entry.status === "gagal"
            ? "error"
            : entry.status === "terkendala"
              ? "warn"
              : "info",
      detail: `${titleSuffix}${summary}`.slice(0, 170),
      commit: deliverySha(entry, commitMap.get(taskId.toUpperCase())),
      timeLabel: formatClockLabel(at),
      at,
      sortMs
    });
  }

  if (combined.length === 0 && runLogText.trim()) {
    return parseRunLogEvents(runLogText, limit);
  }

  combined.sort((a, b) => b.sortMs - a.sortMs || b.title.localeCompare(a.title));
  return combined.slice(0, limit).map(({ sortMs: _omit, ...ev }) => ev);
}

/**
 * Merges live worker ledger task statuses into the Studio `TasksDoc` while preserving
 * all rich Studio fields (`behavior`, `acceptance_criteria`, `files_or_areas`, etc.).
 */
export function mergeDiskStatusesIntoTasks(
  tasksDoc: TasksDoc,
  diskRows: Array<{ id: string; status: string; evidence?: string }>
): { updated: TasksDoc; changedCount: number } {
  if (!tasksDoc?.tasks?.length || !diskRows.length) {
    return { updated: tasksDoc, changedCount: 0 };
  }
  const byId = new Map<string, TaskItem["status"]>();
  for (const row of diskRows) {
    // An empty Worker slot says nothing about manually reported planning progress.
    if (row.evidence === "missing" && row.status === "belum mulai") continue;
    if (row?.id) {
      byId.set(row.id.trim().toUpperCase(), normalizeLedgerStatus(row.status));
    }
  }

  let changedCount = 0;
  const nextTasks = tasksDoc.tasks.map((t) => {
    const nextStatus = byId.get(t.id.trim().toUpperCase());
    if (nextStatus && nextStatus !== t.status) {
      changedCount++;
      return { ...t, status: nextStatus };
    }
    return t;
  });

  if (changedCount === 0) {
    return { updated: tasksDoc, changedCount: 0 };
  }

  return {
    updated: {
      ...tasksDoc,
      tasks: nextTasks
    },
    changedCount
  };
}
