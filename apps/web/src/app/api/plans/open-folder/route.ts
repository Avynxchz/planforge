import fs from "node:fs";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getOrCreateGuestId } from "@/lib/auth";
import { generateId } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { detectCurrentAgentOnDisk } from "@/lib/plan-engine/agent-handoff-server";
import {
  CONNECT_AGENTS,
  defaultGatesConfig,
  mcpServerNameV2,
  planFingerprintV2,
  type ConnectMetaV2,
  type ConnectMode
} from "@/lib/plan-engine/connect-bundle";
import { evaluatePlanHealthV2 } from "@/lib/plan-engine/health";
import { mergeDiskStatusesIntoTasks, type WorkerStateDisk } from "@/lib/plan-engine/monitor-helpers";
import {
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import type { PlanBundle, StarterBlueprintId } from "@/lib/plan-engine/schema";
import {
  buildPlanOwnerFilter,
  seedInitialPlanHistoryAndSnapshot
} from "@/lib/plan-history";
import {
  formatSafeServerError,
  isLocalFsBridgeAllowed,
  safeReadJsonFile,
  validateSafeProjectPath
} from "@/lib/security";

export const runtime = "nodejs";

const OpenFolderSchema = z.object({
  projectDir: z.string().trim().min(3, "Pilih folder proyek lokal terlebih dahulu.")
});

function normPathKey(p: string): string {
  return path.resolve(p).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

export async function POST(req: Request) {
  try {
    if (!isLocalFsBridgeAllowed(req)) {
      return NextResponse.json(
        { ok: false, error: "Membuka sesi dari folder lokal hanya aktif pada mode lokal." },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = OpenFolderSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Payload folder proyek tidak valid." },
        { status: 400 }
      );
    }

    const pathCheck = validateSafeProjectPath(parsed.data.projectDir);
    if (!pathCheck.ok) {
      return NextResponse.json({ ok: false, error: pathCheck.reason }, { status: 400 });
    }

    const projectDir = pathCheck.normalized;
    const pfDir = path.join(projectDir, ".planforge");
    const planFile = path.join(pfDir, "plan.json");

    if (!fs.existsSync(planFile)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Folder ini belum memiliki file .planforge/plan.json. Jalankan 1-Klik Connect pada proyek dulu atau pilih folder proyek PlanForge lain."
        },
        { status: 404 }
      );
    }

    const diskRaw = safeReadJsonFile<Record<string, unknown> | null>(planFile, null);
    if (!diskRaw) {
      return NextResponse.json(
        { ok: false, error: "File .planforge/plan.json tidak bisa dibaca atau rusak." },
        { status: 422 }
      );
    }

    const diskMeta =
      diskRaw.meta && typeof diskRaw.meta === "object"
        ? (diskRaw.meta as { starterId?: string; domainPack?: string })
        : {};
    const starterId = (diskMeta.starterId || "") as StarterBlueprintId;
    const domainPack = diskMeta.domainPack || "auto";

    const brief = diskRaw.brief ? parseBriefDoc(diskRaw.brief) : undefined;
    const prd = diskRaw.prd ? parsePrdDoc(diskRaw.prd) : undefined;
    const roadmap = diskRaw.roadmap ? parseRoadmapDoc(diskRaw.roadmap) : undefined;
    let tasks = diskRaw.tasks ? parseTasksDoc(diskRaw.tasks) : undefined;

    // Sync live disk task statuses from state.json if present
    const stateFile = path.join(pfDir, "state.json");
    const diskState = safeReadJsonFile<WorkerStateDisk>(stateFile, {});
    if (tasks?.tasks.length && diskState.tasks) {
      const statusRows = Object.entries(diskState.tasks).map(([id, entry]) => ({
        id,
        status: String(entry?.status || "belum mulai")
      }));
      tasks = mergeDiskStatusesIntoTasks(tasks, statusRows).updated;
    }

    const bundle: PlanBundle = { brief, prd, roadmap, tasks };
    const health = evaluatePlanHealthV2(bundle, starterId);
    const title = (
      prd?.project_name ||
      brief?.project_name ||
      path.basename(projectDir) ||
      "Proyek Lokal"
    )
      .trim()
      .slice(0, 118);

    const agentKey = detectCurrentAgentOnDisk(projectDir);
    const agentInfo = CONNECT_AGENTS[agentKey] || CONNECT_AGENTS.agy;
    const kickoffFile = path.join(pfDir, "KICKOFF.txt");
    let connectMode: ConnectMode = "global-mcp";
    if (fs.existsSync(kickoffFile)) {
      try {
        const k = fs.readFileSync(kickoffFile, "utf8");
        if (/node worker\.mjs cli/i.test(k)) connectMode = "cli-only";
        else if (!/MCP global/i.test(k)) connectMode = "project-mcp";
      } catch {
        // default global-mcp
      }
    }

    const connectMeta: ConnectMetaV2 = {
      projectDir,
      agentKey,
      serverName:
        connectMode === "global-mcp"
          ? "planforge"
          : connectMode === "cli-only"
            ? "cli-terminal"
            : mcpServerNameV2(projectDir),
      fingerprint: planFingerprintV2(bundle),
      connectedAt: new Date().toISOString(),
      connectMode
    };

    const diskGates = safeReadJsonFile(path.join(pfDir, "gates.json"), null);
    const gates = diskGates || defaultGatesConfig(agentKey);

    const user = await getCurrentUser();
    const guestId = user ? null : await getOrCreateGuestId();
    const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
    const db = await getDb();

    // Check if the current owner already has a session tied to this same folder to avoid duplicates
    const targetNorm = normPathKey(projectDir);
    let existingId = "";
    if (ownerFilter) {
      const existingRows = await db
        .select({
          id: schema.plans.id,
          connectMetaJson: schema.plans.connectMetaJson
        })
        .from(schema.plans)
        .where(ownerFilter)
        .orderBy(desc(schema.plans.updatedAt))
        .limit(80);
      for (const r of existingRows) {
        if (!r.connectMetaJson) continue;
        try {
          const cm = JSON.parse(r.connectMetaJson) as { projectDir?: string };
          if (cm.projectDir && normPathKey(cm.projectDir) === targetNorm) {
            existingId = r.id;
            break;
          }
        } catch {
          // ignore
        }
      }
    }

    const now = new Date();
    const idea =
      prd?.one_liner || brief?.one_liner || brief?.brief || `Proyek PlanForge di ${projectDir}`;
    const doneCount = (tasks?.tasks || []).filter((t) => t.status === "selesai").length;
    const totalCount = tasks?.tasks.length || 0;

    let planId = existingId;
    if (planId) {
      await db
        .update(schema.plans)
        .set({
          title,
          idea,
          domainPack,
          starterId,
          targetAgent: agentInfo.label,
          briefJson: brief ? JSON.stringify(brief) : null,
          prdJson: prd ? JSON.stringify(prd) : null,
          roadmapJson: roadmap ? JSON.stringify(roadmap) : null,
          tasksJson: tasks ? JSON.stringify(tasks) : null,
          healthJson: JSON.stringify(health),
          gatesJson: JSON.stringify(gates),
          connectMetaJson: JSON.stringify(connectMeta),
          status: "ready",
          updatedAt: now
        })
        .where(
          ownerFilter
            ? and(eq(schema.plans.id, planId), ownerFilter)
            : eq(schema.plans.id, planId)
        );
    } else {
      planId = generateId("pln");
      await db.insert(schema.plans).values({
        id: planId,
        userId: user ? user.id : null,
        guestId,
        title,
        idea,
        domainPack,
        starterId,
        language: "Bahasa Indonesia",
        targetAgent: agentInfo.label,
        audience: brief?.audience || "",
        constraints: "",
        briefJson: brief ? JSON.stringify(brief) : null,
        prdJson: prd ? JSON.stringify(prd) : null,
        roadmapJson: roadmap ? JSON.stringify(roadmap) : null,
        tasksJson: tasks ? JSON.stringify(tasks) : null,
        healthJson: JSON.stringify(health),
        gatesJson: JSON.stringify(gates),
        connectMetaJson: JSON.stringify(connectMeta),
        status: "ready",
        createdAt: now,
        updatedAt: now
      });
    }

    const seeded = await seedInitialPlanHistoryAndSnapshot({
      planId,
      sourceLabel: "folder-import",
      userPromptSummary: `[Pulihkan dari Folder Lokal] ${projectDir}`,
      assistantSummary: `Sesi "${title}" dimuat dari folder lokal: ${doneCount}/${totalCount} task selesai · Agen aktif: ${agentInfo.label}. Siap dipantau atau dilanjutkan di agen lain.`,
      changedStages: ["prd", "roadmap", "tasks", "health"],
      syncLog: [`Dipulihkan dari ${projectDir}/.planforge/plan.json`],
      snapshotNote: `Pulihkan folder (${doneCount}/${totalCount} selesai)`,
      snapshot: {
        title,
        domainPack,
        starterId,
        brief: brief || null,
        prd: prd || null,
        roadmap: roadmap || null,
        tasks: tasks || null,
        health
      }
    });

    return NextResponse.json({
      ok: true,
      reusedExisting: Boolean(existingId),
      plan: {
        id: planId,
        title,
        idea,
        domainPack,
        starterId,
        language: "Bahasa Indonesia",
        targetAgent: agentInfo.label,
        audience: brief?.audience || "",
        constraints: "",
        status: "ready",
        brief: brief || null,
        prd: prd || null,
        roadmap: roadmap || null,
        tasks: tasks || null,
        health,
        gates,
        connectMeta
      },
      messages: seeded.messages,
      revisions: seeded.revisions
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal membuka proyek dari folder lokal.") },
      { status: 500 }
    );
  }
}
