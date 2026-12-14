import { ProjectConflict, ProjectInstall } from "@/lib/plan-engine/project-install";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prepareSafeResumeAndHandoffOnDisk } from "@/lib/plan-engine/agent-handoff-server";
import {
  buildResumePromptV2,
  CONNECT_AGENTS,
  mcpServerNameV2,
  type ConnectMode
} from "@/lib/plan-engine/connect-bundle";
import {
  formatSafeServerError,
  isLocalFsBridgeAllowed,
  validateSafeProjectPath
} from "@/lib/security";

export const runtime = "nodejs";

const ResumeRequestSchema = z.object({
  projectDir: z.string().trim().min(3, "Masukkan path folder proyek yang terhubung."),
  agentKey: z.string().trim().optional().default("agy"),
  connectMode: z.enum(["global-mcp", "cli-only", "project-mcp"]).optional(),
  optimizeAntiTimeout: z.boolean().optional().default(true),
  retryTaskId: z.string().trim().optional().default("")
});

function inferConnectModeOnDisk(pfDir: string, explicit?: ConnectMode): ConnectMode {
  if (explicit) return explicit;
  const kickoffFile = path.join(pfDir, "KICKOFF.txt");
  if (fs.existsSync(kickoffFile)) {
    try {
      const txt = fs.readFileSync(kickoffFile, "utf8");
      if (/node worker\.mjs cli/i.test(txt)) return "cli-only";
      if (/MCP global\s+`planforge`/i.test(txt)) return "global-mcp";
    } catch {
      // ignore
    }
  }
  return "global-mcp";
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
    const install = new ProjectInstall(projectDir);
    install.worker();
    const pfDir = path.join(projectDir, ".planforge");
    const agentKey = CONNECT_AGENTS[parsed.data.agentKey] ? parsed.data.agentKey : "agy";
    const connectMode = inferConnectModeOnDisk(pfDir, parsed.data.connectMode);

    let retriedTaskId = "";
    if (parsed.data.retryTaskId) {
      const stateFile = path.join(pfDir, "state.json");
      if (fs.existsSync(stateFile)) {
        try {
          const previous = fs.readFileSync(stateFile, "utf8");
          const stateObj = JSON.parse(previous) as {
            tasks?: Record<string, { status?: string; note?: string; tries?: number }>;
            consecFails?: number;
          };
          const entry = stateObj.tasks?.[parsed.data.retryTaskId];
          if (entry) {
            entry.status = "dikerjakan";
            entry.note = `${entry.note ? entry.note + " | " : ""}Dibuka ulang untuk retry (${new Date().toISOString()})`;
            stateObj.consecFails = 0;
            install.retryState(previous, JSON.stringify(stateObj, null, 2) + "\n");
            retriedTaskId = parsed.data.retryTaskId;
          }
        } catch {
          // ignore if state.json cannot be parsed
        }
      }
    }

    const prepared = await prepareSafeResumeAndHandoffOnDisk({
      projectDir,
      install,
      optimizeAntiTimeout: parsed.data.optimizeAntiTimeout
    });
    if (!prepared.ok) {
      return NextResponse.json({ ok: false, error: prepared.error }, { status: prepared.status });
    }

    const { progress, actionsApplied, workerProcess } = prepared;
    if (retriedTaskId) {
      actionsApplied.unshift(`Buka ulang task terkendala ${retriedTaskId} -> siap retry`);
    }
    const resumePrompt = buildResumePromptV2({
      projectDir,
      agentKey,
      connectMode,
      doneTasks: progress.done,
      totalTasks: progress.total,
      lastTask: progress.lastTask,
      nextTaskId: progress.nextTaskId,
      nextTaskTitle: progress.nextTaskTitle,
      giliranCount: progress.giliranCount,
      pendingGiliranId: progress.pendingGiliranId
    });

    install.document(".planforge/RESUME.txt", resumePrompt + "\n");
    install.apply();

    const serverName =
      connectMode === "global-mcp"
        ? "planforge"
        : connectMode === "cli-only"
          ? "cli-terminal"
          : mcpServerNameV2(projectDir);
    const needsIdeReload =
      connectMode === "cli-only"
        ? false
        : workerProcess.state !== "running" || actionsApplied.length > 0;

    return NextResponse.json({
      ok: true,
      projectDir,
      connectMode,
      serverName,
      resumePrompt,
      actionsApplied,
      workerProcess,
      needsIdeReload,
      progress
    });
  } catch (err) {
    if (err instanceof ProjectConflict) return NextResponse.json({ ok: false, code: "ownership_conflict", file: err.file, error: err.message }, { status: 409 });
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memulihkan sesi proyek lokal.") },
      { status: 500 }
    );
  }
}
