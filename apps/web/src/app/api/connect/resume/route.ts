import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildResumePromptV2,
  CONNECT_AGENTS,
  mcpServerNameV2,
  recommendedCallBudget,
  recommendedFullEvery
} from "@/lib/plan-engine/connect-bundle";
import {
  normalizeLedgerStatus,
  resolveWorkerCallMetrics,
  type WorkerStateDisk
} from "@/lib/plan-engine/monitor-helpers";
import type { PlanBundle, TaskItem } from "@/lib/plan-engine/schema";
import { isScaffoldTask } from "@/lib/plan-engine/worker-contract";
import { detectLiveMcpWorkerProcess } from "@/lib/plan-engine/worker-diagnostics";
import {
  formatSafeServerError,
  isLocalFsBridgeAllowed,
  safeReadJsonFile,
  validateSafeProjectPath
} from "@/lib/security";

export const runtime = "nodejs";

const execFileAsync = promisify(execFile);

const ResumeRequestSchema = z.object({
  projectDir: z.string().trim().min(3, "Masukkan path folder proyek yang terhubung."),
  agentKey: z.string().trim().optional().default("agy"),
  connectMode: z.enum(["global-mcp", "cli-only", "project-mcp"]).optional(),
  optimizeAntiTimeout: z.boolean().optional().default(true)
});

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
    maxCallsPerRun?: number;
    maxCalls?: number;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

interface DiskStateExtended extends WorkerStateDisk {
  giliran?: {
    id?: string;
    gagal?: boolean;
  } | null;
}

export async function POST(req: Request) {
  try {
    if (!isLocalFsBridgeAllowed(req)) {
      return NextResponse.json(
        { ok: false, error: "Fitur Pulihkan & Lanjut lokal hanya aktif di lingkungan lokal." },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = ResumeRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload resume tidak valid." }, { status: 400 });
    }

    const pathCheck = validateSafeProjectPath(parsed.data.projectDir);
    if (!pathCheck.ok) {
      return NextResponse.json({ ok: false, error: pathCheck.reason }, { status: 400 });
    }

    const projectDir = pathCheck.normalized;
    const pfDir = path.join(projectDir, ".planforge");
    const planFile = path.join(pfDir, "plan.json");
    const stateFile = path.join(pfDir, "state.json");
    const gatesFile = path.join(pfDir, "gates.json");
    const pkgFile = path.join(projectDir, "package.json");
    const workerFile = path.join(projectDir, "worker.mjs");

    if (!fs.existsSync(planFile)) {
      return NextResponse.json(
        {
          ok: false,
          error: "File .planforge/plan.json belum ditemukan di folder proyek. Jalankan 1-Klik Connect dulu."
        },
        { status: 404 }
      );
    }

    const diskPlan = safeReadJsonFile<DiskPlanWithMeta | null>(planFile, null);
    if (!diskPlan) {
      return NextResponse.json(
        { ok: false, error: "File .planforge/plan.json sedang ditulis atau rusak. Coba ulangi sesaat lagi." },
        { status: 409 }
      );
    }
    const diskState = safeReadJsonFile<DiskStateExtended>(stateFile, {});
    const tasks: TaskItem[] = Array.isArray(diskPlan?.tasks?.tasks) ? diskPlan.tasks!.tasks : [];
    const ledgerTasks = diskState.tasks || {};

    const agentKey = CONNECT_AGENTS[parsed.data.agentKey] ? parsed.data.agentKey : "agy";
    const actionsApplied: string[] = [];

    // 1. Check disk package.json scripts to see if `npm test` is available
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

    // 2. Auto-heal anti-timeout guardrails on disk (WITHOUT ever wiping state.json progress!)
    if (parsed.data.optimizeAntiTimeout) {
      const hasWorkerV2 = fs.existsSync(path.join(pfDir, "worker-core.mjs"));
      const safeFullEvery = hasWorkerV2
        ? 10
        : recommendedFullEvery(diskPlan, diskPlan.meta?.starterId || "");
      const budget = recommendedCallBudget(tasks.length, hasWorkerV2 ? 5 : safeFullEvery);

      if (fs.existsSync(gatesFile)) {
        try {
          const gates = JSON.parse(fs.readFileSync(gatesFile, "utf8")) as DiskGatesShape;
          const limits = (gates.limits && typeof gates.limits === "object" ? gates.limits : {}) as NonNullable<
            DiskGatesShape["limits"]
          >;
          let gatesChanged = false;

          const curFullEvery = Math.max(1, Number(limits.fullEvery ?? gates.fullEvery ?? 5));
          if (!hasWorkerV2 && curFullEvery > safeFullEvery) {
            limits.fullEvery = safeFullEvery;
            gates.fullEvery = safeFullEvery;
            gatesChanged = true;
            actionsApplied.push(
              `Optimasi fullEvery ${curFullEvery} -> ${safeFullEvery} di gates.json (anti-timeout MCP 3 menit)`
            );
          } else if (hasWorkerV2 && curFullEvery <= 2) {
            limits.fullEvery = 5;
            gates.fullEvery = 5;
            limits.fullAtMilestoneEnd = false;
            gatesChanged = true;
            actionsApplied.push(
              `Upgrade ritme Worker v2: fullEvery ${curFullEvery} -> 5 di gates.json (hemat panggilan GILIRAN)`
            );
          }

          const curPerRun = Number(limits.maxCallsPerRun || 0);
          if (curPerRun < budget.maxCallsPerRun) {
            limits.maxCallsPerRun = budget.maxCallsPerRun;
            gatesChanged = true;
            actionsApplied.push(`Naikkan batas maxCallsPerRun -> ${budget.maxCallsPerRun}`);
          }

          const curMax = Number(limits.maxCalls || 0);
          if (curMax < budget.maxCalls) {
            limits.maxCalls = budget.maxCalls;
            gatesChanged = true;
          }

          if (gatesChanged) {
            gates.limits = limits;
            fs.writeFileSync(gatesFile, JSON.stringify(gates, null, 2), "utf8");
          }
        } catch {
          // ignore unreadable gates.json
        }
      }

      // Deduplicate `npm run build` on UNFINISHED UI tasks so GILIRAN won't run `npm run build` 4x in a row
      if (hasNpmTestScript && tasks.length > 0) {
        let optTasks = 0;
        tasks.forEach((t, idx) => {
          const st = normalizeLedgerStatus(ledgerTasks[t.id]?.status || t.status, "belum mulai");
          if (st === "selesai" || idx === 0 || isScaffoldTask(t)) return;
          if (t.behavior && /^npm\s+run\s+build$/i.test(String(t.verification || "").trim())) {
            t.verification = "npm test";
            optTasks++;
          }
        });
        if (optTasks > 0) {
          fs.writeFileSync(planFile, JSON.stringify(diskPlan, null, 2), "utf8");
          actionsApplied.push(
            `Optimasi ${optTasks} task UI tersisa: ganti verifikasi dobel 'npm run build' -> 'npm test'`
          );
        }
      }
    }

    // 3. Probe live MCP worker process & safely refresh if stale
    let workerProcess = await detectLiveMcpWorkerProcess(projectDir, { bypassCache: true });
    if (workerProcess.state === "stale" && fs.existsSync(workerFile)) {
      try {
        await execFileAsync(process.execPath, [workerFile, "refresh", "--dir", projectDir], {
          cwd: projectDir,
          timeout: 15_000,
          windowsHide: true
        });
        actionsApplied.push("Menyegarkan proses connector MCP lama via worker.mjs refresh");
        workerProcess = await detectLiveMcpWorkerProcess(projectDir, { bypassCache: true });
      } catch {
        // non-fatal; IDE reload will respawn fresh worker
      }
    }

    // 4. Compute exact remaining progress from disk ledger
    const resolvedRows = tasks.map((t) => ({
      id: t.id,
      title: t.title,
      layer: t.layer,
      status: normalizeLedgerStatus(ledgerTasks[t.id]?.status || t.status, "belum mulai")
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

    const resumePrompt = buildResumePromptV2({
      projectDir,
      agentKey,
      connectMode: parsed.data.connectMode,
      doneTasks: done,
      totalTasks: total,
      lastTask: diskState.lastTask || null,
      nextTaskId: nextRow?.id || null,
      nextTaskTitle: nextRow?.title || null,
      giliranCount: callMetrics.giliranCount,
      pendingGiliranId
    });

    try {
      fs.writeFileSync(path.join(pfDir, "RESUME.txt"), resumePrompt, "utf8");
    } catch {
      // ignore optional file write error
    }

    const serverName = mcpServerNameV2(projectDir);
    const needsIdeReload = workerProcess.state !== "running" || actionsApplied.length > 0;

    return NextResponse.json({
      ok: true,
      projectDir,
      serverName,
      resumePrompt,
      actionsApplied,
      workerProcess,
      needsIdeReload,
      progress: {
        done,
        total,
        percent: total > 0 ? Math.round((done / total) * 100) : 0,
        lastTask: diskState.lastTask || null,
        nextTaskId: nextRow?.id || null,
        nextTaskTitle: nextRow?.title || null,
        giliranCount: callMetrics.giliranCount,
        pendingGiliranId
      }
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memulihkan sesi proyek lokal.") },
      { status: 500 }
    );
  }
}
