import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getGuestId } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import { evaluatePlanHealthV2 } from "@/lib/plan-engine/health";
import {
  extractJson,
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import {
  applyRefinementWithCascade,
  RefinePatchResponseSchema
} from "@/lib/plan-engine/refine";
import type {
  BriefDoc,
  HealthReport,
  PlanBundle,
  PrdDoc,
  RoadmapDoc,
  StarterBlueprintId,
  TasksDoc
} from "@/lib/plan-engine/schema";
import {
  appendChatMessage,
  buildPlanOwnerFilter,
  listPlanChatMessages,
  listPlanRevisions,
  seedInitialPlanHistoryAndSnapshot,
  snapshotPlanRevision,
  verifyOwnedPlan
} from "@/lib/plan-history";
import { formatSafeServerError } from "@/lib/security";

export const runtime = "nodejs";

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const ChatPostSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("seed"),
    sourceLabel: z.string().trim().max(80).default("BYOK"),
    userPromptSummary: z.string().trim().min(1).max(1500),
    assistantSummary: z.string().trim().min(1).max(1500),
    snapshotNote: z.string().trim().max(160).optional()
  }),
  z.object({
    action: z.literal("webchat-revise"),
    instruction: z.string().trim().min(2).max(2000),
    rawText: z.string().trim().min(2).max(400_000)
  })
]);

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUser();
    const guestId = user ? null : await getGuestId();
    const owned = await verifyOwnedPlan(id, user?.id || null, guestId);
    if (!owned) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    }

    const [messages, revisions] = await Promise.all([
      listPlanChatMessages(id),
      listPlanRevisions(id)
    ]);

    return NextResponse.json({ ok: true, messages, revisions });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memuat riwayat chat sesi.") },
      { status: 500 }
    );
  }
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUser();
    const guestId = user ? null : await getGuestId();
    const owned = await verifyOwnedPlan(id, user?.id || null, guestId);
    if (!owned) {
      return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    }

    const raw = await req.json();
    const parsed = ChatPostSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Payload aksi chat tidak valid." },
        { status: 400 }
      );
    }

    const currentBrief = safeParse<BriefDoc>(owned.briefJson);
    const currentPrd = safeParse<PrdDoc>(owned.prdJson);
    const currentRoadmap = safeParse<RoadmapDoc>(owned.roadmapJson);
    const currentTasks = safeParse<TasksDoc>(owned.tasksJson);
    const currentHealth = safeParse<HealthReport>(owned.healthJson);

    if (parsed.data.action === "seed") {
      const seeded = await seedInitialPlanHistoryAndSnapshot({
        planId: owned.id,
        sourceLabel: parsed.data.sourceLabel,
        userPromptSummary: parsed.data.userPromptSummary,
        assistantSummary: parsed.data.assistantSummary,
        snapshotNote:
          parsed.data.snapshotNote || `Rencana awal (${parsed.data.sourceLabel})`,
        snapshot: {
          title: owned.title,
          domainPack: owned.domainPack,
          starterId: owned.starterId,
          brief: currentBrief,
          prd: currentPrd,
          roadmap: currentRoadmap,
          tasks: currentTasks,
          health: currentHealth
        }
      });
      return NextResponse.json({
        ok: true,
        messages: seeded.messages,
        revisions: seeded.revisions
      });
    }

    // action === "webchat-revise"
    if (!currentPrd) {
      return NextResponse.json(
        { ok: false, error: "PRD belum tersedia di sesi ini." },
        { status: 400 }
      );
    }

    let cleaned = parsed.data.rawText
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/<thinking>[\s\S]*?<\/thinking>/gi, "")
      .trim();
    const startIdx = cleaned.indexOf("<<<PLANFORGE_JSON_START>>>");
    if (startIdx >= 0) {
      cleaned = cleaned.slice(startIdx + "<<<PLANFORGE_JSON_START>>>".length);
      const endIdx = cleaned.indexOf("<<<PLANFORGE_JSON_END>>>");
      if (endIdx >= 0) cleaned = cleaned.slice(0, endIdx);
    }

    let extracted: unknown;
    try {
      extracted = extractJson(cleaned.trim());
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          error: `JSON balasan Web Chat belum valid: ${err instanceof Error ? err.message : String(err)}`
        },
        { status: 422 }
      );
    }

    const starterId = (owned.starterId || "") as StarterBlueprintId;
    const baseBundle: PlanBundle = {
      brief: currentBrief || undefined,
      prd: currentPrd,
      roadmap: currentRoadmap || undefined,
      tasks: currentTasks || undefined
    };

    const patchValidated = RefinePatchResponseSchema.safeParse(extracted);
    let nextBundle: PlanBundle;
    let nextHealth: HealthReport;
    let replyText = "Revisi rencana dari Web Chat berhasil diterapkan.";
    let appliedPatches = 0;
    let syncLog: string[] = [];
    let changedStages: string[] = ["prd", "roadmap", "tasks", "health"];
    const beforeScore = currentHealth?.score ?? 100;
    let effectiveStarterId = starterId;

    if (patchValidated.success) {
      const cascaded = applyRefinementWithCascade(baseBundle, patchValidated.data, starterId);
      nextBundle = cascaded.bundle;
      nextHealth = cascaded.health;
      replyText = cascaded.reply;
      appliedPatches = cascaded.appliedPatches;
      syncLog = cascaded.syncLog;
      changedStages = cascaded.changedStages;
      effectiveStarterId = cascaded.effectiveStarterId;
    } else if (
      extracted &&
      typeof extracted === "object" &&
      !Array.isArray(extracted) &&
      ("prd" in extracted || "tasks" in extracted || "roadmap" in extracted)
    ) {
      const rec = extracted as Record<string, unknown>;
      nextBundle = {
        brief: rec.brief ? parseBriefDoc(rec.brief) : baseBundle.brief,
        prd: rec.prd ? parsePrdDoc(rec.prd) : baseBundle.prd,
        roadmap: rec.roadmap ? parseRoadmapDoc(rec.roadmap) : baseBundle.roadmap,
        tasks: rec.tasks
          ? parseTasksDoc(Array.isArray(rec.tasks) ? { tasks: rec.tasks } : rec.tasks)
          : baseBundle.tasks
      };
      nextHealth = evaluatePlanHealthV2(nextBundle, starterId);
      appliedPatches = 1;
      syncLog = ["Menerapkan pembaruan dokumen penuh dari Web Chat"];
    } else {
      return NextResponse.json(
        {
          ok: false,
          error:
            "JSON tidak cocok dengan format patch (`patches`) maupun dokumen PlanForge (`prd`/`roadmap`/`tasks`)."
        },
        { status: 422 }
      );
    }

    const revisionId = await snapshotPlanRevision(
      owned.id,
      `Sebelum WebChat: ${parsed.data.instruction.slice(0, 70)}`,
      {
        title: owned.title,
        domainPack: owned.domainPack,
        starterId: owned.starterId,
        brief: currentBrief,
        prd: currentPrd,
        roadmap: currentRoadmap,
        tasks: currentTasks,
        health: currentHealth
      }
    );

    const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
    const db = await getDb();
    const nextTitle = (nextBundle.prd?.project_name || owned.title).trim().slice(0, 118);
    await db
      .update(schema.plans)
      .set({
        title: nextTitle,
        starterId: effectiveStarterId,
        briefJson: nextBundle.brief ? JSON.stringify(nextBundle.brief) : owned.briefJson,
        prdJson: nextBundle.prd ? JSON.stringify(nextBundle.prd) : owned.prdJson,
        roadmapJson: nextBundle.roadmap ? JSON.stringify(nextBundle.roadmap) : owned.roadmapJson,
        tasksJson: nextBundle.tasks ? JSON.stringify(nextBundle.tasks) : owned.tasksJson,
        healthJson: JSON.stringify(nextHealth),
        updatedAt: new Date()
      })
      .where(
        ownerFilter
          ? and(eq(schema.plans.id, owned.id), ownerFilter)
          : eq(schema.plans.id, owned.id)
      );

    await appendChatMessage(owned.id, "user", `[Web Chat] ${parsed.data.instruction}`);
    await appendChatMessage(owned.id, "assistant", replyText, {
      appliedPatches,
      syncLog,
      changedStages,
      beforeScore,
      afterScore: nextHealth.score,
      revisionId
    });

    const [messages, revisions] = await Promise.all([
      listPlanChatMessages(owned.id),
      listPlanRevisions(owned.id)
    ]);

    return NextResponse.json({
      ok: true,
      reply: replyText,
      bundle: nextBundle,
      health: nextHealth,
      effectiveStarterId,
      changedStages,
      afterScore: nextHealth.score,
      messages,
      revisions
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal memproses aksi riwayat chat.") },
      { status: 500 }
    );
  }
}
