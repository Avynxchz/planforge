import type { ProjectInstall } from "./project-install.ts";
import { projectEvidence } from "./worker-evidence.ts";
import { describeDelivery, type Delivery } from "./delivery.ts";
// @ts-expect-error The shared Worker modules ship as untyped JavaScript.
import { sisaBudget } from "../../../../../src/worker/workflow/budget.mjs";
// @ts-expect-error Use the same legacy defaults as core.loadCtx.
import { defaultGates } from "../../../../../src/worker/agents/defaults.mjs";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  CONNECT_AGENTS,
  recommendedCallBudget
} from "./connect-bundle.ts";
import {
  classifyStoppageFromMetrics,
  type ExecutionStoppageSignal
} from "./agent-handoff.ts";
import {
  gitSummary,
  normalizeLedgerStatus,
  resolveWorkerCallMetrics,
  type WorkerProcessStatus,
  type WorkerStateDisk
} from "./monitor-helpers.ts";
import type { PlanBundle, TaskItem } from "./schema.ts";
import { detectLiveMcpWorkerProcess } from "./worker-diagnostics.ts";
import { safeReadJsonFile } from "../security.ts";

const execFileAsync = promisify(execFile);

export interface DiskVerifyJob {
  jobId?: string;
  id?: string;
  status?: string;
  phase?: string;
  progress?: string;
  startedAt?: string;
  updatedAt?: string;
  text?: string;
  pid?: number;
}

interface DiskPlanWithMeta extends PlanBundle {
  meta?: {
    starterId?: string;
    domainPack?: string;
    fingerprint?: string;
  };
}

interface DiskGatesShape {
  fullEvery?: number;
  limits?: {
    fullEvery?: number;
    maxCallsPerRun?: number | null;
    maxCalls?: number | null;
    fullAtMilestoneEnd?: boolean;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export type DiskStateWithGiliran = WorkerStateDisk;

const RATE_LIMIT_RE =
  /(rate\s*limit|quota\s*(?:exceeded|exhausted|habis)|429|too\s+many\s+requests|insufficient\s*(?:credits?|quota|balance)|token\s*limit|kredit\s*habis|limit\s*token)/i;

export function detectCurrentAgentOnDisk(projectDir: string, preferredAgentKey?: string | null): string {
  if (preferredAgentKey && CONNECT_AGENTS[preferredAgentKey]) {
    return preferredAgentKey;
  }

  // Check project setup banner or agent-specific config files on disk
  const setupFile = path.join(projectDir, ".planforge", "SETUP.md");
  if (fs.existsSync(setupFile)) {
    try {
      const txt = fs.readFileSync(setupFile, "utf8");
      if (/OpenCode/i.test(txt)) return "opencode";
      if (/Cursor/i.test(txt)) return "cursor";
      if (/Claude Code/i.test(txt)) return "claude";
      if (/VS Code/i.test(txt)) return "vscode";
      if (/Windsurf/i.test(txt)) return "windsurf";
      if (/Cline/i.test(txt)) return "cline";
      if (/WorkBuddy/i.test(txt)) return "workbuddy";
      if (/Codex/i.test(txt)) return "codex";
      if (/Antigravity/i.test(txt)) return "agy";
    } catch {
      // ignore read errors
    }
  }

  if (fs.existsSync(path.join(projectDir, "opencode.json"))) return "opencode";
  if (fs.existsSync(path.join(projectDir, ".cursor", "mcp.json")) || fs.existsSync(path.join(projectDir, ".cursorrules"))) {
    return "cursor";
  }
  if (fs.existsSync(path.join(projectDir, ".mcp.json")) || fs.existsSync(path.join(projectDir, "CLAUDE.md"))) {
    return "claude";
  }
  if (
    fs.existsSync(path.join(projectDir, ".vscode", "mcp.json")) ||
    fs.existsSync(path.join(projectDir, ".github", "copilot-instructions.md"))
  ) {
    return "vscode";
  }
  if (fs.existsSync(path.join(projectDir, ".windsurfrules"))) return "windsurf";
  if (fs.existsSync(path.join(projectDir, ".clinerules"))) return "cline";
  if (fs.existsSync(path.join(projectDir, ".agents", "mcp_config.json"))) return "agy";

  const kickoffFile = path.join(projectDir, ".planforge", "KICKOFF.txt");
  if (fs.existsSync(kickoffFile)) {
    try {
      const kickoff = fs.readFileSync(kickoffFile, "utf8");
      if (/node worker\.mjs cli/i.test(kickoff)) return "codex";
    } catch {
      // ignore
    }
  }

  return "agy";
}

function isPidAlive(pid?: number): boolean {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

export function diskDelivery(state: WorkerStateDisk, evidence: ReturnType<typeof projectEvidence>) {
  const limits = { ...defaultGates("agy").limits, ...evidence.limits };
  const { totalCalls, mcpCalls } = resolveWorkerCallMetrics(state);
  const callsThisRun = (state.callsThisRun ?? state.calls ?? 0) + mcpCalls - (state.mcpCallsAtRunStart ?? 0);
  const limit = sisaBudget({ gates: { limits }, state: { ...state, calls: totalCalls, callsThisRun } });
  const job = evidence.last;
  return describeDelivery(state, evidence, limit, job?.status === "running" && isPidAlive(job.pid));
}

export function analyzeDiskExecutionStoppage(opts: {
  delivery?: Delivery;
  reviewBlocked?: boolean;
  projectDir: string;
  diskState: DiskStateWithGiliran;
  verifyJob?: DiskVerifyJob | null;
  runLogText?: string;
  done: number;
  inProgress: number;
  failed: number;
  total: number;
  workerProcess: WorkerProcessStatus;
  preferredAgentKey?: string | null;
  nowMs?: number;
}): ExecutionStoppageSignal {
  const { diskState, verifyJob } = opts;
  const metrics = resolveWorkerCallMetrics(diskState);
  const detectedAgentKey = detectCurrentAgentOnDisk(opts.projectDir, opts.preferredAgentKey);

  // Determine latest activity timestamp across ledger, tasks, verify-job, and history
  const timestampCandidates: number[] = [];
  const pushIso = (iso?: string | null) => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) timestampCandidates.push(ms);
  };
  pushIso(diskState.startedAt);
  pushIso(diskState.runStartedAt);
  pushIso(diskState.giliran?.dibuka);
  pushIso(diskState.giliran?.diserahkan);
  pushIso(verifyJob?.startedAt);
  pushIso(verifyJob?.updatedAt);
  for (const entry of Object.values(diskState.tasks || {})) {
    pushIso(entry?.startedAt);
    pushIso(entry?.finishedAt);
    if (entry?.gate && typeof entry.gate === "object") {
      pushIso(entry.gate.at);
    }
  }
  for (const hist of diskState.history || []) {
    pushIso(hist?.at);
  }

  const maxMs = timestampCandidates.length > 0 ? Math.max(...timestampCandidates) : null;
  const nowMs = opts.nowMs ?? Date.now();
  const idleMinutes =
    maxMs !== null ? Math.max(0, Math.floor((nowMs - maxMs) / 60_000)) : null;
  const lastActivityAt = maxMs !== null ? new Date(maxMs).toISOString() : null;

  // Check rate-limit / quota exhaustion signals in verify-job output, task notes, or RUN_LOG tail
  let rateLimitEvidence: string | null = null;
  const tailLines = String(opts.runLogText || "")
    .split(/\r?\n/)
    .slice(-45)
    .reverse();
  for (const line of tailLines) {
    if (RATE_LIMIT_RE.test(line)) {
      rateLimitEvidence = line.trim().slice(0, 140);
      break;
    }
  }
  if (!rateLimitEvidence && verifyJob?.text && RATE_LIMIT_RE.test(verifyJob.text)) {
    rateLimitEvidence = verifyJob.text.trim().slice(0, 140);
  }
  if (!rateLimitEvidence) {
    for (const entry of Object.values(diskState.tasks || {})) {
      if (entry?.note && RATE_LIMIT_RE.test(entry.note)) {
        rateLimitEvidence = entry.note.trim().slice(0, 140);
        break;
      }
    }
  }

  const hasActiveVerifyJob = Boolean(
    verifyJob && verifyJob.status === "running" && isPidAlive(verifyJob.pid)
  );

  return classifyStoppageFromMetrics({
    delivery: opts.delivery,
    reviewBlocked: opts.reviewBlocked,
    workerProcess: opts.workerProcess,
    done: opts.done,
    inProgress: opts.inProgress,
    failed: opts.failed,
    total: opts.total,
    calls: metrics.totalCalls,
    consecFails: Number(diskState.consecFails || 0),
    pendingGiliranId: diskState.giliran?.id || null,
    idleMinutes,
    lastActivityAt,
    rateLimitEvidence,
    detectedAgentKey,
    hasActiveVerifyJob
  });
}

/**
 * Shared disk preparation used by both `/api/connect/resume` and `/api/connect/handoff`:
 * Restore missing legacy settings only. Explicit limits and task proof belong to the user.
 */
export async function prepareSafeResumeAndHandoffOnDisk(opts: {
  projectDir: string;
  optimizeAntiTimeout?: boolean;
  install?: ProjectInstall;
}): Promise<{
  ok: true;
  diskPlan: DiskPlanWithMeta;
  diskState: DiskStateWithGiliran;
  actionsApplied: string[];
  recommendations: string[];
  workerProcess: WorkerProcessStatus;
  progress: {
    delivery: Delivery;
    done: number;
    total: number;
    percent: number;
    lastTask: string | null;
    nextTaskId: string | null;
    nextTaskTitle: string | null;
    giliranCount: number;
    pendingGiliranId: string | null;
  };
} | { ok: false; status: number; error: string }> {
  const pfDir = path.join(opts.projectDir, ".planforge");
  const planFile = path.join(pfDir, "plan.json");
  const stateFile = path.join(pfDir, "state.json");
  const gatesFile = path.join(pfDir, "gates.json");
  const workerFile = path.join(opts.projectDir, "worker.mjs");

  if (!fs.existsSync(planFile)) {
    return {
      ok: false,
      status: 404,
      error: "File .planforge/plan.json belum ditemukan di folder proyek. Jalankan 1-Klik Connect dulu."
    };
  }

  const diskPlan = safeReadJsonFile<DiskPlanWithMeta | null>(planFile, null);
  if (!diskPlan) {
    return {
      ok: false,
      status: 409,
      error: "File .planforge/plan.json sedang ditulis atau rusak. Coba ulangi sesaat lagi."
    };
  }

  const snapshot = opts.install?.executionSnapshot();
  const diskState = snapshot?.state ?? safeReadJsonFile<WorkerStateDisk>(stateFile, {});
  const evidence = snapshot?.evidence ?? projectEvidence(opts.projectDir, diskPlan, diskState);
  const delivery = diskDelivery(diskState, evidence);
  const tasks: TaskItem[] = Array.isArray(diskPlan?.tasks?.tasks) ? diskPlan.tasks!.tasks : [];
  const actionsApplied: string[] = [];
  const recommendations: string[] = [];

  if (opts.optimizeAntiTimeout !== false && fs.existsSync(gatesFile)) {
    const raw = fs.readFileSync(gatesFile, "utf8");
    const gates = JSON.parse(raw) as DiskGatesShape;
    const limits = gates.limits ?? {};
    const cadence = [limits.fullEvery, gates.fullEvery].find(n => n != null && Number.isSafeInteger(n) && n > 0) ?? 5;
    const budget = recommendedCallBudget(tasks.length, cadence);
    const missing = limits.fullEvery === undefined || gates.fullEvery !== cadence ||
      limits.maxCallsPerRun === undefined || limits.maxCalls === undefined;
    // Only generated documents with a matching receipt may be upgraded in place.
    if (missing && (!opts.install || opts.install.ownsDocument(".planforge/gates.json", raw))) {
      gates.fullEvery = limits.fullEvery = cadence;
      if (limits.maxCallsPerRun === undefined) limits.maxCallsPerRun = budget.maxCallsPerRun;
      if (limits.maxCalls === undefined) limits.maxCalls = budget.maxCalls;
      gates.limits = limits;
      const content = JSON.stringify(gates, null, 2);
      if (opts.install) opts.install.document(".planforge/gates.json", content);
      else fs.writeFileSync(gatesFile, content, "utf8");
      actionsApplied.push("Melengkapi konfigurasi lama di gates.json sesuai interval " + cadence);
    }
    const changes = (["maxCallsPerRun", "maxCalls"] as const)
      .filter(key => limits[key] != null && limits[key]! < budget[key])
      .map(key => key + " " + limits[key] + " -> " + budget[key]);
    if (changes.length) recommendations.push(
      "Batas mungkin menghentikan pekerjaan sebelum semua task dan GILIRAN selesai. " +
      "Jika ingin menambah batas, pilih sendiri di Gates atau .planforge/gates.json (" + changes.join(", ") + ")."
    );
    const heavy = tasks.find(t => t.behavior && normalizeLedgerStatus(diskState.tasks?.[t.id]?.status) !== "selesai" &&
      /^npm\s+run\s+build$/i.test(t.verification?.trim() || ""));
    if (heavy) recommendations.push(
      heavy.id + " tetap menjalankan npm run build. Jika build berulang terlalu lama, tinjau verifikasi task di Tasks " +
      "dan pilih npm test hanya jika bukti yang disyaratkan tetap terpenuhi."
    );
  }

  let workerProcess = await detectLiveMcpWorkerProcess(opts.projectDir, { bypassCache: true });
  if (!opts.install && workerProcess.state === "stale" && fs.existsSync(workerFile)) {
    try {
      await execFileAsync(process.execPath, [workerFile, "refresh", "--dir", opts.projectDir], {
        cwd: opts.projectDir,
        timeout: 15_000,
        windowsHide: true
      });
      actionsApplied.push("Menyegarkan proses connector MCP lama via worker.mjs refresh");
      workerProcess = await detectLiveMcpWorkerProcess(opts.projectDir, { bypassCache: true });
    } catch {
      // non-fatal; IDE reload handles refresh
    }
  }

  const resolvedRows = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    layer: t.layer,
    status: normalizeLedgerStatus(diskState.tasks?.[t.id]?.status)
  }));
  const done = resolvedRows.filter((r) => r.status === "selesai").length;
  const total = resolvedRows.length;
  const nextRow = delivery.retryTaskId ? resolvedRows.find(r => r.id === delivery.retryTaskId) :
    !delivery.canResume || diskState.giliran ? null :
    resolvedRows.find((r) => r.status === "dikerjakan") ||
    resolvedRows.find((r) => r.status === "belum mulai") ||
    null;
  const callMetrics = resolveWorkerCallMetrics(diskState);
  const pendingGiliranId = diskState.giliran?.id || null;

  return {
    ok: true,
    diskPlan,
    diskState,
    actionsApplied,
    recommendations,
    workerProcess,
    progress: {
      delivery,
      done,
      total,
      percent: total ? Math.round((done / total) * 100) : 0,
      lastTask: diskState.lastTask || null,
      nextTaskId: nextRow?.id || null,
      nextTaskTitle: nextRow?.title || null,
      giliranCount: callMetrics.giliranCount,
      pendingGiliranId
    }
  };
}

// A handoff can change the reviewed source (agent rules, config or Worker).
// When no work can be dispatched, report the observation without installing.
export function recoveryStatus(prepared: Extract<Awaited<ReturnType<typeof prepareSafeResumeAndHandoffOnDisk>>, { ok: true }>) {
  const { progress, workerProcess, diskState } = prepared;
  const { delivery } = progress;
  if (delivery.canResume) return null;
  const summary = [
    delivery.headline + ". " + delivery.reasonText,
    progress.done + "/" + progress.total + " task selesai",
    progress.giliranCount + " GILIRAN dibuka, " + delivery.acceptedGiliranCount + " diterima",
    gitSummary(diskState)
  ].join("\n");
  const busy = delivery.reasonCode === "verifying";
  return {
    ok: !busy, statusOnly: true, progress, workerProcess, actionsApplied: [], recommendations: [], needsIdeReload: false,
    ...(busy ? { code: "verification_running", error: summary, file: ".planforge/verify-job.json" } : {}),
    summary
  };
}
