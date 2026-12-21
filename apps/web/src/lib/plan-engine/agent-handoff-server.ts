import { ProjectConflict, type ProjectInstall } from "./project-install.ts";
import { projectEvidence } from "./worker-evidence.ts";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  CONNECT_AGENTS,
  recommendedCallBudget,
  recommendedFullEvery
} from "./connect-bundle.ts";
import {
  classifyStoppageFromMetrics,
  type ExecutionStoppageSignal
} from "./agent-handoff.ts";
import {
  normalizeLedgerStatus,
  resolveWorkerCallMetrics,
  type WorkerProcessStatus,
  type WorkerStateDisk
} from "./monitor-helpers.ts";
import type { PlanBundle, TaskItem } from "./schema.ts";
import { isScaffoldTask } from "./worker-contract.ts";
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

export interface DiskStateWithGiliran extends WorkerStateDisk {
  giliran?: {
    id?: string;
    dibuka?: string;
    diserahkan?: string;
    gagal?: boolean;
  } | null;
}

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
  } catch {
    return false;
  }
}

export function analyzeDiskExecutionStoppage(opts: {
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
 * optimizes `gates.json` anti-timeout guardrails, deduplicates `npm run build` on unfinished
 * UI tasks, safely refreshes stale local MCP workers, and extracts accurate remaining progress
 * from the evidence applicable to the proposed installation.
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
  workerProcess: WorkerProcessStatus;
  progress: {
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
  const pkgFile = path.join(opts.projectDir, "package.json");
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

  const diskState: DiskStateWithGiliran = opts.install?.executionState() ?? safeReadJsonFile<DiskStateWithGiliran>(stateFile, {});
  if (!opts.install) projectEvidence(opts.projectDir, diskPlan, diskState);
  const tasks: TaskItem[] = Array.isArray(diskPlan?.tasks?.tasks) ? diskPlan.tasks!.tasks : [];
  const ledgerTasks = diskState.tasks || {};
  const actionsApplied: string[] = [];

  let hasNpmTestScript = false;
  if (fs.existsSync(pkgFile)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as {
        scripts?: Record<string, string>;
      };
      hasNpmTestScript = Boolean(pkg?.scripts && typeof pkg.scripts.test === "string" && pkg.scripts.test.trim());
    } catch {
      // ignore malformed package.json
    }
  }

  if (opts.optimizeAntiTimeout !== false) {
    const hasWorkerV2 = fs.existsSync(path.join(pfDir, "worker-core.mjs"));
    if (fs.existsSync(gatesFile)) {
      try {
        const gates = JSON.parse(fs.readFileSync(gatesFile, "utf8")) as DiskGatesShape;
        const limits = (
          gates.limits && typeof gates.limits === "object" ? gates.limits : {}
        ) as NonNullable<DiskGatesShape["limits"]>;
        let gatesChanged = false;

        const curFullEvery = [limits.fullEvery, gates.fullEvery].map(Number)
          .find(n => Number.isSafeInteger(n) && n > 0) ?? 5;
        // Only the synchronous legacy worker needs a shorter interval to avoid MCP timeouts.
        const safeFullEvery = hasWorkerV2
          ? curFullEvery
          : Math.min(curFullEvery, recommendedFullEvery(diskPlan, diskPlan.meta?.starterId || ""));
        const budget = recommendedCallBudget(tasks.length, safeFullEvery);
        // The Worker scheduler reads only limits.fullEvery. Keep both representations in sync.
        if (limits.fullEvery !== safeFullEvery || gates.fullEvery !== safeFullEvery) {
          limits.fullEvery = safeFullEvery;
          gates.fullEvery = safeFullEvery;
          gatesChanged = true;
          actionsApplied.push(
            `Optimasi fullEvery ${curFullEvery} -> ${safeFullEvery} di gates.json (anti-timeout MCP 3 menit)`
          );
        }

        const curPerRun = Number(limits.maxCallsPerRun || 0);
        if (limits.maxCallsPerRun !== null && curPerRun < budget.maxCallsPerRun) {
          limits.maxCallsPerRun = budget.maxCallsPerRun;
          gatesChanged = true;
          actionsApplied.push(`Naikkan batas maxCallsPerRun -> ${budget.maxCallsPerRun}`);
        }

        const curMax = Number(limits.maxCalls || 0);
        if (limits.maxCalls !== null && curMax < budget.maxCalls) {
          limits.maxCalls = budget.maxCalls;
          gatesChanged = true;
        }

        if (gatesChanged) {
          gates.limits = limits;
          const content = JSON.stringify(gates, null, 2);
          if (opts.install) opts.install.document(".planforge/gates.json", content);
          else fs.writeFileSync(gatesFile, content, "utf8");
        }
      } catch {
        if (opts.install) throw new ProjectConflict(".planforge/gates.json");
      }
    }

    if (hasNpmTestScript && tasks.length > 0) {
      let optTasks = 0;
      tasks.forEach((t, idx) => {
        const st = normalizeLedgerStatus(ledgerTasks[t.id]?.status);
        if (st === "selesai" || idx === 0 || isScaffoldTask(t)) return;
        if (t.behavior && /^npm\s+run\s+build$/i.test(String(t.verification || "").trim())) {
          t.verification = "npm test";
          optTasks++;
        }
      });
      if (optTasks > 0) {
        const content = JSON.stringify(diskPlan, null, 2);
        if (opts.install) opts.install.document(".planforge/plan.json", content);
        else fs.writeFileSync(planFile, content, "utf8");
        actionsApplied.push(
          `Optimasi ${optTasks} task UI tersisa: ganti verifikasi dobel 'npm run build' -> 'npm test'`
        );
      }
    }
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

  if (opts.install) Object.assign(diskState, opts.install.executionState());
  const resolvedRows = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    layer: t.layer,
    status: normalizeLedgerStatus(diskState.tasks?.[t.id]?.status)
  }));
  const done = resolvedRows.filter((r) => r.status === "selesai").length;
  const total = resolvedRows.length;
  const nextRow =
    resolvedRows.find((r) => r.status === "dikerjakan") ||
    resolvedRows.find((r) => r.status === "gagal" || r.status === "terkendala") ||
    resolvedRows.find((r) => r.status === "belum mulai") ||
    null;
  const callMetrics = resolveWorkerCallMetrics(diskState);
  const pendingGiliranId = diskState.giliran?.id || null;

  return {
    ok: true,
    diskPlan,
    diskState,
    actionsApplied,
    workerProcess,
    progress: {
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
