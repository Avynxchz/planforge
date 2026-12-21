import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  analyzeDiskExecutionStoppage,
  type DiskStateWithGiliran,
  type DiskVerifyJob
} from "@/lib/plan-engine/agent-handoff-server";
import { planFingerprintV2 } from "@/lib/plan-engine/connect-bundle";
import { projectEvidence } from "@/lib/plan-engine/worker-evidence";
import {
  buildMonitorActivityLog,
  extractGateSummary,
  normalizeLedgerStatus,
  resolveTaskAttempts,
  resolveWorkerCallMetrics
} from "@/lib/plan-engine/monitor-helpers";
import type { PlanBundle, TaskItem } from "@/lib/plan-engine/schema";
import { detectLiveMcpWorkerProcess } from "@/lib/plan-engine/worker-diagnostics";
import {
  formatSafeServerError,
  isLocalFsBridgeAllowed,
  safeReadJsonFile,
  validateSafeProjectPath
} from "@/lib/security";

export const runtime = "nodejs";

const MonitorQuerySchema = z.object({
  projectDir: z.string().optional().default(""),
  preferredAgentKey: z.string().optional().default(""),
  fallbackTasks: z.array(z.unknown()).optional().default([]),
  forceProbe: z.boolean().optional().default(false)
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = MonitorQuerySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload monitor tidak valid." }, { status: 400 });
    }

    const dir = parsed.data.projectDir.trim().replace(/^["']|["']$/g, "");
    const safePath = dir && isLocalFsBridgeAllowed(req) ? validateSafeProjectPath(dir) : { ok: false, normalized: "" };

    if (safePath.ok) {
      const pfDir = path.join(safePath.normalized, ".planforge");
      const planFile = path.join(pfDir, "plan.json");
      const stateFile = path.join(pfDir, "state.json");
      const runLogFile = path.join(pfDir, "RUN_LOG.md");

      if (fs.existsSync(planFile)) {
        const diskPlan = safeReadJsonFile<PlanBundle | null>(planFile, null);
        if (diskPlan) {
        const diskState = safeReadJsonFile<DiskStateWithGiliran>(stateFile, {});
        const evidence = projectEvidence(safePath.normalized, diskPlan, diskState);
        const verifyJob = safeReadJsonFile<DiskVerifyJob | null>(path.join(pfDir, "verify-job.json"), null);
        const runLogText = fs.existsSync(runLogFile) ? fs.readFileSync(runLogFile, "utf8") : "";

        const tasks = Array.isArray(diskPlan?.tasks?.tasks) ? diskPlan.tasks!.tasks : [];
        const ledgerTasks = diskState.tasks || {};
        const taskTitleById: Record<string, string> = {};
        for (const t of tasks) {
          taskTitleById[t.id] = t.title;
        }

        const merged = tasks.map((t) => {
          const entry = ledgerTasks[t.id] || {};
          const status = normalizeLedgerStatus(entry.status);
          const gateSummary = extractGateSummary(entry);
          return {
            id: t.id,
            title: t.title,
            feature: t.feature,
            milestone_ref: t.milestone_ref,
            layer: t.layer,
            priority: t.priority,
            planningStatus: t.status,
            evidence: entry.evidence?.status || "missing",
            status,
            tries: resolveTaskAttempts(status, entry.tries),
            rawTries: Math.max(0, Number(entry.tries) || 0),
            gate: entry.gate || null,
            gateSummary,
            note: entry.note || "",
            verification: t.verification || ""
          };
        });

        const done = merged.filter((t) => t.status === "selesai").length;
        const inProgress = merged.filter((t) => t.status === "dikerjakan").length;
        const failed = merged.filter((t) => t.status === "gagal" || t.status === "terkendala").length;
        const activeTask =
          merged.find((t) => t.status === "dikerjakan") ||
          merged.find((t) => t.status === "belum mulai") ||
          null;

        const currentFp = planFingerprintV2(diskPlan);
        const fingerprintMismatch = Boolean(
          diskState.planFingerprint && diskState.planFingerprint !== currentFp
        );

        const callMetrics = resolveWorkerCallMetrics(diskState);
        const activity = buildMonitorActivityLog(diskState, taskTitleById, runLogText, 28);
        const workerProcess = await detectLiveMcpWorkerProcess(safePath.normalized, {
          bypassCache: parsed.data.forceProbe
        });
        const stoppage = analyzeDiskExecutionStoppage({
          reviewBlocked: Boolean(diskState.fullHalt || diskState.giliran?.gagal || evidence.skipped.size),
          projectDir: safePath.normalized,
          diskState,
          verifyJob,
          runLogText,
          done,
          inProgress,
          failed,
          total: merged.length,
          workerProcess,
          preferredAgentKey: parsed.data.preferredAgentKey || null
        });

        return NextResponse.json({
          ok: true,
          source: fs.existsSync(stateFile) ? "worker-ledger" : "connected-plan",
          projectDir: safePath.normalized,
          detectedAgentKey: stoppage.detectedAgentKey,
          pendingGiliranId: stoppage.pendingGiliranId,
          stoppage,
          rev: diskState.rev || 0,
          calls: callMetrics.totalCalls,
          mcpCalls: callMetrics.mcpCalls,
          cliCalls: callMetrics.cliCalls,
          callsMode: callMetrics.mode,
          giliranCount: callMetrics.giliranCount,
          lastFullMark: diskState.lastFullMark || null,
          consecFails: diskState.consecFails || 0,
          lastTask: diskState.lastTask || null,
          fingerprint: currentFp,
          fingerprintMismatch,
          workerProcess,
          kpi: {
            total: merged.length,
            done,
            inProgress,
            failed,
            percent: merged.length ? Math.round((done / merged.length) * 100) : 0
          },
          activeTask,
          tasks: merged,
          activity,
          history: activity,
          checkedAt: new Date().toISOString()
        });
        }
      }
    }

    // Fallback to active Studio session tasks when not connected to a local folder yet
    const fallback = (parsed.data.fallbackTasks || []) as Partial<TaskItem>[];
    const merged = fallback.map((t, idx) => {
      const status = normalizeLedgerStatus(t.status, "belum mulai");
      return {
        id: t.id || `T-${String(idx + 1).padStart(3, "0")}`,
        title: t.title || "Task",
        feature: t.feature || "-",
        milestone_ref: t.milestone_ref || "M-001",
        layer: t.layer || "integration",
        priority: t.priority || "penting",
        status,
        tries: resolveTaskAttempts(status, 0),
        rawTries: 0,
        gate: null,
        gateSummary: {
          hardPassed: 0,
          hardTotal: 0,
          verifyPass: null,
          behaviorPass: null,
          finishedAt: null
        },
        note: "",
        verification: t.verification || ""
      };
    });
    const done = merged.filter((t) => t.status === "selesai").length;
    const inProgress = merged.filter((t) => t.status === "dikerjakan").length;
    const failed = merged.filter((t) => t.status === "gagal" || t.status === "terkendala").length;
    const activeTask =
      merged.find((t) => t.status === "dikerjakan") ||
      merged.find((t) => t.status === "belum mulai") ||
      null;

    return NextResponse.json({
      ok: true,
      source: "session-db",
      projectDir: dir || "",
      rev: 0,
      calls: 0,
      mcpCalls: 0,
      cliCalls: 0,
      callsMode: "idle",
      giliranCount: 0,
      lastFullMark: null,
      consecFails: 0,
      lastTask: null,
      fingerprint: "",
      fingerprintMismatch: false,
      workerProcess: {
        state: "not_installed",
        pid: null,
        workerInstalled: false,
        mcpConfigPresent: false,
        ageMinutes: null,
        label: "Belum Terhubung",
        detail: "Hubungkan folder proyek di tab Connect agar Monitor bisa membaca ledger & proses MCP."
      },
      kpi: {
        total: merged.length,
        done,
        inProgress,
        failed,
        percent: merged.length ? Math.round((done / merged.length) * 100) : 0
      },
      activeTask,
      tasks: merged,
      activity: [],
      history: [],
      checkedAt: new Date().toISOString()
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal membaca status eksekusi proyek.") },
      { status: 500 }
    );
  }
}
