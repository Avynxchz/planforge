import { gitSummary } from "@/lib/plan-engine/monitor-helpers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getGuestId } from "@/lib/auth";
import { commitPlan, verifyOwnedPlan } from "@/lib/plan-history";
import {
  buildAgentHandoffPrompt,
  buildBeginnerHandoffTutorial
} from "@/lib/plan-engine/agent-handoff";
import {
  detectCurrentAgentOnDisk,
  recoveryStatus,
  prepareSafeResumeAndHandoffOnDisk
} from "@/lib/plan-engine/agent-handoff-server";
import {
  buildKickoffPromptV2,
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
  prepareActiveProjectPointer
} from "@/lib/plan-engine/global-mcp";
import { ProjectConflict, ProjectInstall } from "@/lib/plan-engine/project-install";
import {
  formatSafeServerError,
  isLocalFsBridgeAllowed,
  validateSafeProjectPath
} from "@/lib/security";

export const runtime = "nodejs";

const HandoffRequestSchema = z.object({
  planId: z.string().optional().default(""),
  projectDir: z.string().trim().min(3, "Masukkan path folder proyek yang ingin dipindahkan."),
  fromAgentKey: z.string().trim().optional().default(""),
  targetAgentKey: z.string().trim().min(1, "Pilih agen / IDE tujuan."),
  targetConnectMode: z.enum(["global-mcp", "cli-only", "project-mcp"]).optional().default("global-mcp"),
  optimizeAntiTimeout: z.boolean().optional().default(true)
});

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
    const { planId } = parsed.data;
    const user = planId ? await getCurrentUser() : null;
    const owned = planId ? await verifyOwnedPlan(planId, user?.id || null, user ? null : await getGuestId()) : null;
    if (planId && !owned) return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    if (owned && owned.updatedAt.toISOString() !== raw.revision) {
      return NextResponse.json({ ok: false, error: "Sesi berubah. Muat ulang sesi." }, { status: 409 });
    }
    const install = new ProjectInstall(projectDir);
    install.worker();
    const targetAgentKey = CONNECT_AGENTS[parsed.data.targetAgentKey]
      ? parsed.data.targetAgentKey
      : "agy";
    const targetAgent = CONNECT_AGENTS[targetAgentKey];

    // Prepare safely without wiping state.json or git commits
    const prepared = await prepareSafeResumeAndHandoffOnDisk({
      projectDir,
      install,
      optimizeAntiTimeout: parsed.data.optimizeAntiTimeout
    });
    if (!prepared.ok) {
      return NextResponse.json({ ok: false, error: prepared.error }, { status: prepared.status });
    }

    const { diskPlan, actionsApplied, workerProcess, progress } = prepared;
    const fromAgentKey = detectCurrentAgentOnDisk(projectDir, parsed.data.fromAgentKey || null);
    const status = recoveryStatus(prepared);
    if (status) return NextResponse.json({
      ...status, projectDir, fromAgentKey, targetAgentKey, targetAgentLabel: targetAgent.label,
      rulesFile: targetAgent.rules, serverName: null,
      targetConnectMode: parsed.data.targetConnectMode, globalAutoInstalled: false, handoffPrompt: status.summary,
      tutorialSteps: [], connectMeta: null
    }, { status: status.ok ? 200 : 409 });
    const projectName = diskPlan.prd?.project_name || diskPlan.brief?.project_name || "Proyek PlanForge";

    // Resolve connection mode: Codex CLI & generic terminal default cleanly to cli-only if project-specific MCP isn't supported globally
    let effectiveMode: ConnectMode = parsed.data.targetConnectMode;
    if (effectiveMode === "global-mcp") {
      const status = inspectGlobalMcpStatus();
      const target = status.targets.find(t => t.key === targetAgentKey);
      // Do not silently replace an existing global router or the user's IDE settings.
      if (!target?.globalInstalled && (!target || target.configExists || status.scriptInstalled || targetAgentKey === "codex")) {
        actionsApplied.push("Konfigurasi global dipertahankan. Menggunakan CLI sampai Global MCP disiapkan.");
        effectiveMode = "cli-only";
      }
    }

    const rulesFile = targetAgent.rules;
    const nextLabel = progress.delivery.retryTaskId || progress.pendingGiliranId || progress.nextTaskId || "task berikutnya";

    const kickoffPrompt =
      effectiveMode === "global-mcp"
        ? buildGlobalKickoffPrompt(projectDir, rulesFile)
        : effectiveMode === "cli-only"
          ? buildZeroMcpCliKickoffPrompt(projectDir, rulesFile)
          : buildKickoffPromptV2(projectDir, targetAgentKey);
    install.agent(targetAgentKey, effectiveMode, projectName, kickoffPrompt);

    const handoffPrompt = buildAgentHandoffPrompt({
      delivery: progress.delivery,
      projectDir,
      fromAgentKey,
      targetAgentKey,
      connectMode: effectiveMode,
      doneTasks: progress.done,
      totalTasks: progress.total,
      gitSummary: gitSummary(prepared.diskState),
      lastTask: progress.lastTask,
      nextTaskId: progress.nextTaskId,
      nextTaskTitle: progress.nextTaskTitle,
      giliranCount: progress.giliranCount,
      pendingGiliranId: progress.pendingGiliranId
    });

    install.document(".planforge/RESUME.txt", handoffPrompt + "\n");
    const updatePointer = effectiveMode === "global-mcp" ? prepareActiveProjectPointer(projectDir) : null;
    const installed = install.apply();
    for (const file of installed) actionsApplied.push("Memperbarui " + file);

    // Configure connector according to effectiveMode
    let globalAutoInstalled = false;
    if (effectiveMode === "global-mcp") {
      updatePointer?.();
      const statusBefore = inspectGlobalMcpStatus();
      const targetEntry = statusBefore.targets.find((t) => t.key === targetAgentKey);
      if (!statusBefore.scriptInstalled || (targetEntry && !targetEntry.globalInstalled)) {
        const keysToInstall = [targetAgentKey];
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
      actionsApplied.push(`Menyiapkan config MCP proyek (${targetAgent.file || "MCP"})`);
    } else {
      actionsApplied.push(
        "Mode Tanpa-MCP (CLI) aktif: 0% pengaturan MCP IDE, siap dijalankan via `node worker.mjs cli`"
      );
    }

    const serverName =
      effectiveMode === "global-mcp"
        ? "planforge"
        : effectiveMode === "cli-only"
          ? "cli-terminal"
          : mcpServerNameV2(projectDir);

    const needsIdeReload =
      effectiveMode === "project-mcp" || globalAutoInstalled || workerProcess.state !== "running" ||
      (effectiveMode === "global-mcp" && installed.includes("worker.mjs"));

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

    const revision = owned ? await commitPlan(owned, {
      targetAgent: targetAgent.label,
      connectMetaJson: JSON.stringify(updatedConnectMeta)
    }) : undefined;

    return NextResponse.json({
      ok: true,
      revision,
      ...(owned && !revision ? { warning: "Folder diperbarui tetapi sesi berubah dan belum disimpan." } : {}),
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
      recommendations: prepared.recommendations,
      handoffPrompt,
      tutorialSteps,
      connectMeta: updatedConnectMeta,
      progress
    });
  } catch (err) {
    if (err instanceof ProjectConflict) {
      return NextResponse.json({ ok: false, code: "ownership_conflict", file: err.file, error: err.message }, { status: 409 });
    }
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal menyiapkan pindah agen.") },
      { status: 500 }
    );
  }
}
