import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getGuestId } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import { buildPlanOwnerFilter, verifyOwnedPlan } from "@/lib/plan-history";
import {
  buildAgentHandoffPrompt,
  buildBeginnerHandoffTutorial
} from "@/lib/plan-engine/agent-handoff";
import {
  detectCurrentAgentOnDisk,
  prepareSafeResumeAndHandoffOnDisk
} from "@/lib/plan-engine/agent-handoff-server";
import {
  buildLeanMcpRulesMarkdown,
  CONNECT_AGENTS,
  mcpServerNameV2,
  planFingerprintV2,
  type ConnectMode
} from "@/lib/plan-engine/connect-bundle";
import {
  buildGlobalKickoffPrompt,
  buildZeroMcpCliKickoffPrompt,
  inspectGlobalMcpStatus,
  installGlobalMcpForIdes,
  updateActiveProjectPointer
} from "@/lib/plan-engine/global-mcp";
import { buildWorkerV2SupervisorScript } from "@/lib/plan-engine/worker-v2";
import {
  formatSafeServerError,
  isLocalFsBridgeAllowed,
  validateSafeProjectPath
} from "@/lib/security";

export const runtime = "nodejs";

const execFileAsync = promisify(execFile);

const HandoffRequestSchema = z.object({
  planId: z.string().optional().default(""),
  projectDir: z.string().trim().min(3, "Masukkan path folder proyek yang ingin dipindahkan."),
  fromAgentKey: z.string().trim().optional().default(""),
  targetAgentKey: z.string().trim().min(1, "Pilih agen / IDE tujuan."),
  targetConnectMode: z.enum(["global-mcp", "cli-only", "project-mcp"]).optional().default("global-mcp"),
  optimizeAntiTimeout: z.boolean().optional().default(true)
});

function findRootWorkerFile(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "../../worker.mjs"),
    path.resolve(process.cwd(), "../worker.mjs"),
    path.resolve(process.cwd(), "worker.mjs")
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export async function POST(req: Request) {
  try {
    if (!isLocalFsBridgeAllowed(req)) {
      return NextResponse.json(
        { ok: false, error: "Fitur Pindah Agen 1-Klik hanya aktif pada workspace lokal." },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = HandoffRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Payload pindah agen tidak valid.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const pathCheck = validateSafeProjectPath(parsed.data.projectDir);
    if (!pathCheck.ok) {
      return NextResponse.json({ ok: false, error: pathCheck.reason }, { status: 400 });
    }

    const projectDir = pathCheck.normalized;
    const pfDir = path.join(projectDir, ".planforge");
    const targetAgentKey = CONNECT_AGENTS[parsed.data.targetAgentKey]
      ? parsed.data.targetAgentKey
      : "agy";
    const targetAgent = CONNECT_AGENTS[targetAgentKey];

    // Prepare safely without wiping state.json or git commits
    const prepared = await prepareSafeResumeAndHandoffOnDisk({
      projectDir,
      optimizeAntiTimeout: parsed.data.optimizeAntiTimeout
    });
    if (!prepared.ok) {
      return NextResponse.json({ ok: false, error: prepared.error }, { status: prepared.status });
    }

    const { diskPlan, actionsApplied, workerProcess, progress } = prepared;
    const fromAgentKey = detectCurrentAgentOnDisk(projectDir, parsed.data.fromAgentKey || null);
    const projectName = diskPlan.prd?.project_name || diskPlan.brief?.project_name || "Proyek PlanForge";

    // Resolve connection mode: Codex CLI & generic terminal default cleanly to cli-only if project-specific MCP isn't supported globally
    let effectiveMode: ConnectMode = parsed.data.targetConnectMode;
    if (effectiveMode === "global-mcp" && (targetAgentKey === "codex" || targetAgentKey === "generic")) {
      // Check if global script is already installed, otherwise cli-only works instantaneously for CLI agents
      const st = inspectGlobalMcpStatus();
      if (!st.targets.some((t) => t.key === targetAgentKey && t.globalInstalled)) {
        actionsApplied.push(
          `${targetAgent.label} tidak memakai file MCP IDE standar; otomatis diarahkan ke Mode Tanpa-MCP (CLI Terminal)`
        );
        effectiveMode = "cli-only";
      }
    }

    // Ensure Worker v2 Supervisor exists on disk
    const workerFile = path.join(projectDir, "worker.mjs");
    const coreWorkerFile = path.join(pfDir, "worker-core.mjs");
    if (!fs.existsSync(coreWorkerFile)) {
      const rootWorker = findRootWorkerFile();
      if (rootWorker) {
        fs.copyFileSync(rootWorker, coreWorkerFile);
      }
    }
    if (!fs.existsSync(workerFile)) {
      fs.writeFileSync(workerFile, buildWorkerV2SupervisorScript(), "utf8");
      actionsApplied.push("Menyiapkan mesin Worker v2 (worker.mjs) di folder proyek");
    }

    // Write target agent's instruction file (CLAUDE.md, .cursorrules, AGENTS.md, etc.)
    const rulesFile = targetAgent.rules || "AGENTS.md";
    const rulesTarget = path.join(projectDir, rulesFile);
    fs.mkdirSync(path.dirname(rulesTarget), { recursive: true });
    fs.writeFileSync(
      rulesTarget,
      buildLeanMcpRulesMarkdown({
        projectDir,
        agentKey: targetAgentKey,
        connectMode: effectiveMode,
        projectName
      }),
      "utf8"
    );
    actionsApplied.push(`Menulis aturan agen baru (${rulesFile}) untuk ${targetAgent.label}`);

    // Configure connector according to effectiveMode
    let globalAutoInstalled = false;
    if (effectiveMode === "global-mcp") {
      updateActiveProjectPointer(projectDir);
      const statusBefore = inspectGlobalMcpStatus();
      const targetEntry = statusBefore.targets.find((t) => t.key === targetAgentKey);
      if (!statusBefore.scriptInstalled || (targetEntry && !targetEntry.globalInstalled)) {
        const keysToInstall = targetEntry ? [targetAgentKey] : undefined;
        const installRes = installGlobalMcpForIdes({
          targetKeys: keysToInstall,
          pruneLegacy: false
        });
        if (installRes.updatedTargets.length > 0) {
          globalAutoInstalled = true;
          actionsApplied.push(
            `Otomatis memasang Global MCP 'planforge' 1x ke ${installRes.updatedTargets.map((t) => t.label).join(", ")}`
          );
        }
      } else {
        actionsApplied.push(
          `Mengarahkan Global MCP 'planforge' ke proyek aktif tanpa mengubah pengaturan IDE`
        );
      }
    } else if (effectiveMode === "project-mcp") {
      try {
        await execFileAsync(
          process.execPath,
          [workerFile, "connect", targetAgentKey, "--dir", projectDir],
          { cwd: projectDir, timeout: 15_000, windowsHide: true }
        );
        actionsApplied.push(`Memasang config MCP proyek khusus (${targetAgent.file || "MCP"})`);
      } catch {
        actionsApplied.push(`Menyiapkan template MCP proyek (${targetAgent.file || "MCP"})`);
      }
    } else {
      actionsApplied.push(
        "Mode Tanpa-MCP (CLI) aktif: 0% pengaturan MCP IDE, siap dijalankan via `node worker.mjs cli`"
      );
    }

    const nextLabel = progress.pendingGiliranId
      ? `${progress.pendingGiliranId} -> ${progress.nextTaskId || "berikutnya"}`
      : progress.nextTaskId || "task berikutnya";

    const kickoffPrompt =
      effectiveMode === "global-mcp"
        ? buildGlobalKickoffPrompt(projectDir, rulesFile)
        : effectiveMode === "cli-only"
          ? buildZeroMcpCliKickoffPrompt(projectDir, rulesFile)
          : undefined;
    if (kickoffPrompt) {
      fs.writeFileSync(path.join(pfDir, "KICKOFF.txt"), kickoffPrompt + "\n", "utf8");
    }

    const handoffPrompt = buildAgentHandoffPrompt({
      projectDir,
      fromAgentKey,
      targetAgentKey,
      connectMode: effectiveMode,
      doneTasks: progress.done,
      totalTasks: progress.total,
      lastTask: progress.lastTask,
      nextTaskId: progress.nextTaskId,
      nextTaskTitle: progress.nextTaskTitle,
      giliranCount: progress.giliranCount,
      pendingGiliranId: progress.pendingGiliranId
    });

    try {
      fs.writeFileSync(path.join(pfDir, "RESUME.txt"), handoffPrompt + "\n", "utf8");
    } catch {
      // optional
    }

    const serverName =
      effectiveMode === "global-mcp"
        ? "planforge"
        : effectiveMode === "cli-only"
          ? "cli-terminal"
          : mcpServerNameV2(projectDir);

    const needsIdeReload =
      effectiveMode === "project-mcp" || globalAutoInstalled || workerProcess.state !== "running";

    const tutorialSteps = buildBeginnerHandoffTutorial({
      projectDir,
      fromAgentKey,
      targetAgentKey,
      connectMode: effectiveMode,
      doneTasks: progress.done,
      totalTasks: progress.total,
      nextLabel,
      needsIdeReload,
      globalAutoInstalled
    });

    const updatedConnectMeta = {
      projectDir,
      agentKey: targetAgentKey,
      serverName,
      fingerprint: planFingerprintV2(diskPlan),
      connectedAt: new Date().toISOString(),
      connectMode: effectiveMode
    };

    // Persist new connectMeta.agentKey & targetAgent into plan DB row if owned
    if (parsed.data.planId) {
      const user = await getCurrentUser();
      const guestId = user ? null : await getGuestId();
      const owned = await verifyOwnedPlan(parsed.data.planId, user?.id || null, guestId);
      if (owned) {
        const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
        const db = await getDb();
        await db
          .update(schema.plans)
          .set({
            targetAgent: targetAgent.label,
            connectMetaJson: JSON.stringify(updatedConnectMeta),
            updatedAt: new Date()
          })
          .where(ownerFilter ? and(eq(schema.plans.id, owned.id), ownerFilter) : eq(schema.plans.id, owned.id));
      }
    }

    return NextResponse.json({
      ok: true,
      projectDir,
      fromAgentKey,
      targetAgentKey,
      targetAgentLabel: targetAgent.label,
      targetConnectMode: effectiveMode,
      serverName,
      rulesFile,
      needsIdeReload,
      globalAutoInstalled,
      actionsApplied,
      handoffPrompt,
      tutorialSteps,
      connectMeta: updatedConnectMeta,
      progress
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal menyiapkan pindah agen.") },
      { status: 500 }
    );
  }
}
