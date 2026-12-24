import fs from "node:fs";
import { projectEvidence } from "@/lib/plan-engine/worker-evidence";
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
  mcpServerNameV2,
  planFingerprintV2,
  type ConnectMetaV2,
  type ConnectMode
} from "@/lib/plan-engine/connect-bundle";
import { evaluatePlanHealthV2 } from "@/lib/plan-engine/health";
import { readGatesConfig } from "@/lib/plan-engine/gates-config";
import { mergeDiskStatusesIntoTasks, type WorkerStateDisk } from "@/lib/plan-engine/monitor-helpers";
import { parsePlanBundle } from "@/lib/plan-engine/normalize";
import type { StarterBlueprintId } from "@/lib/plan-engine/schema";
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
  replaceId: z.string().optional(),
  revision: z.string().optional(),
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

    const bundle = parsePlanBundle(diskRaw);

    // Sync live disk task statuses from state.json if present
    const stateFile = path.join(pfDir, "state.json");
    const diskState = safeReadJsonFile<WorkerStateDisk>(stateFile, {});
    if (bundle.tasks?.tasks.length && diskState.tasks) {
      projectEvidence(projectDir, diskRaw, diskState);
      const statusRows = Object.entries(diskState.tasks).map(([id, entry]) => ({
        id,
        evidence: entry?.evidence?.status || "missing",
        status: String(entry?.status || "belum mulai")
      }));
      bundle.tasks = mergeDiskStatusesIntoTasks(bundle.tasks, statusRows).updated;
    }

    const { brief, prd, roadmap, tasks } = bundle;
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

    const gatesPath = path.join(pfDir, "gates.json");
    const diskGates = fs.existsSync(gatesPath) ? safeReadJsonFile<unknown>(gatesPath, null) : {};
    const gates = diskGates !== null && readGatesConfig(diskGates, agentKey);
    if (!gates) {
      return NextResponse.json({ ok: false, error: "File .planforge/gates.json tidak valid." }, { status: 422 });
    }

    const user = await getCurrentUser();
    const guestId = user ? null : await getOrCreateGuestId();
    const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
    const db = await getDb();

    // Check if the current owner already has a session tied to this same folder to avoid duplicates
    const targetNorm = normPathKey(projectDir);
    let existingId = "";
    let previous: Date | undefined;
    if (ownerFilter) {
      const existingRows = await db
        .select({
          id: schema.plans.id,
          updatedAt: schema.plans.updatedAt,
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
            previous = r.updatedAt;
            break;
          }
        } catch {
          // ignore
        }
      }
    }

    const now = new Date(Math.max(Date.now(), (previous?.getTime() || 0) + 1));
    const idea =
      prd?.one_liner || brief?.one_liner || brief?.brief || `Proyek PlanForge di ${projectDir}`;
    const doneCount = (tasks?.tasks || []).filter((t) => t.status === "selesai").length;
    const totalCount = tasks?.tasks.length || 0;

    let planId = existingId;
    if (planId && previous && ownerFilter) {
      if (parsed.data.replaceId !== planId || parsed.data.revision !== previous.toISOString()) {
        return NextResponse.json({
          ok: false, error: "Folder sudah terhubung. Sesi Studio tetap utuh.",
          code: "folder_connected", planId, revision: previous.toISOString()
        }, { status: 409 });
      }
      const result = await db
        .update(schema.plans)
        .set({
          title,
          idea,
          language: "Bahasa Indonesia",
          audience: brief?.audience || "",
          constraints: "",
          prdDraftJson: null,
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
        .where(and(eq(schema.plans.id, planId), ownerFilter, eq(schema.plans.updatedAt, previous)));
      if (!result.rowsAffected) return NextResponse.json({ ok: false, error: "Sesi berubah. Muat ulang sesi." }, { status: 409 });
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
        updatedAt: now.toISOString(),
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
