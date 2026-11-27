import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser, getGuestId, resolveServerSavedKey } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import {
  appendChatMessage,
  buildPlanOwnerFilter,
  listPlanChatMessages,
  listPlanRevisions,
  snapshotPlanRevision,
  verifyOwnedPlan
} from "@/lib/plan-history";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { getClientIp } from "@/lib/security";
import { runAiJsonStage } from "@/lib/plan-engine/ai-runner";
import {
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import {
  applyRefinementWithCascade,
  buildDemoRefinement,
  buildRefinePrompt,
  RefinePatchResponseSchema
} from "@/lib/plan-engine/refine";
import type { PlanBundle, StarterBlueprintId } from "@/lib/plan-engine/schema";

export const runtime = "nodejs";
export const maxDuration = 300;

const RefineRequestSchema = z.object({
  planId: z.string().optional().default(""),
  message: z.string().trim().min(2, "Tulis instruksi revisi minimal 2 karakter.").max(4000),
  provider: z.string().min(1),
  baseUrl: z.string().optional().default(""),
  apiKey: z.string().optional().default(""),
  model: z.string().optional().default(""),
  reasoningEffort: z.enum(["low", "balance", "high", "xhigh", "max"]).optional(),
  config: z
    .object({
      projectName: z.string().optional(),
      domainPack: z.string().optional(),
      starterId: z.string().optional(),
      language: z.string().optional(),
      targetAgent: z.string().optional()
    })
    .optional()
    .default({}),
  docs: z.object({
    brief: z.unknown().optional(),
    prd: z.unknown().optional(),
    roadmap: z.unknown().optional(),
    tasks: z.unknown().optional()
  })
});

export async function POST(req: Request) {
  try {
    const rl = await checkRateLimitPersistent(`plan-refine:${getClientIp(req)}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak permintaan revisi. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
    const raw = await req.json();
    const parsed = RefineRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Payload chat revisi tidak valid.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const user = await getCurrentUser();
    const guestId = user ? null : await getGuestId();
    const bundle: PlanBundle = {
      brief: input.docs.brief ? parseBriefDoc(input.docs.brief) : undefined,
      prd: input.docs.prd ? parsePrdDoc(input.docs.prd) : undefined,
      roadmap: input.docs.roadmap ? parseRoadmapDoc(input.docs.roadmap) : undefined,
      tasks: input.docs.tasks ? parseTasksDoc(input.docs.tasks) : undefined
    };

    if (!bundle.prd) {
      return NextResponse.json(
        { ok: false, error: "PRD belum dibuat — jalankan generator rencana sebelum revisi chat." },
        { status: 400 }
      );
    }

    // Check DB plan ownership when planId is supplied
    const ownedPlan = input.planId ? await verifyOwnedPlan(input.planId, user?.id || null, guestId) : null;
    if (input.planId && !ownedPlan) {
      return NextResponse.json({ ok: false, error: "Sesi proyek tidak ditemukan." }, { status: 404 });
    }

    const existingHistory = ownedPlan ? await listPlanChatMessages(ownedPlan.id) : [];

    let patchResponse;
    let usage = { prompt_tokens: 0, completion_tokens: 0 };
    let latencyMs = 0;

    if (input.provider === "demo") {
      patchResponse = buildDemoRefinement(input.message, bundle);
    } else {
      const resolvedKey = await resolveServerSavedKey(user?.id || null, input.provider, input.apiKey);
      if (!input.model.trim()) {
        return NextResponse.json(
          { ok: false, error: "Pilih model AI di BYOK Studio sebelum mengirim chat revisi." },
          { status: 400 }
        );
      }

      const promptMessages = buildRefinePrompt(
        input.message,
        existingHistory.map((m) => ({ role: m.role, content: m.content })),
        bundle,
        {
          projectName: input.config.projectName || bundle.prd.project_name,
          starterId: (input.config.starterId || "") as StarterBlueprintId,
          language: input.config.language || "Bahasa Indonesia",
          targetAgent: input.config.targetAgent || "Antigravity"
        }
      );

      const aiRes = await runAiJsonStage(promptMessages, {
        provider: input.provider,
        baseUrl: input.baseUrl,
        apiKey: resolvedKey,
        model: input.model,
        reasoningEffort: input.reasoningEffort,
        jsonMode: true,
        signal: req.signal
      });
      usage = aiRes.usage;
      latencyMs = aiRes.latencyMs;

      const validated = RefinePatchResponseSchema.safeParse(aiRes.parsed);
      if (!validated.success) {
        return NextResponse.json(
          {
            ok: false,
            error: "Jawaban model revisi tidak mengikuti skema patch JSON. Coba ulang atau ganti model."
          },
          { status: 502 }
        );
      }
      patchResponse = validated.data;
    }

    const starterId = (input.config.starterId || ownedPlan?.starterId || "") as StarterBlueprintId;
    const result = applyRefinementWithCascade(bundle, patchResponse, starterId);

    let revisionId: string | null = null;
    let messages = existingHistory;
    let revisions = ownedPlan ? await listPlanRevisions(ownedPlan.id) : [];

    if (ownedPlan) {
      let prevHealth = null;
      if (ownedPlan.healthJson) {
        try {
          prevHealth = JSON.parse(ownedPlan.healthJson);
        } catch {
          prevHealth = null;
        }
      }
      // Snapshot BEFORE state automatically so user always has 1-click Rollback
      revisionId = await snapshotPlanRevision(
        ownedPlan.id,
        `Sebelum: ${input.message.slice(0, 80)}`,
        {
          title: ownedPlan.title,
          domainPack: ownedPlan.domainPack,
          starterId: ownedPlan.starterId,
          brief: bundle.brief || null,
          prd: bundle.prd || null,
          roadmap: bundle.roadmap || null,
          tasks: bundle.tasks || null,
          health: prevHealth
        }
      );

      const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
      const db = await getDb();
      await db
        .update(schema.plans)
        .set({
          title: result.bundle.prd?.project_name || ownedPlan.title,
          starterId: result.effectiveStarterId,
          briefJson: result.bundle.brief ? JSON.stringify(result.bundle.brief) : ownedPlan.briefJson,
          prdJson: result.bundle.prd ? JSON.stringify(result.bundle.prd) : ownedPlan.prdJson,
          roadmapJson: result.bundle.roadmap ? JSON.stringify(result.bundle.roadmap) : ownedPlan.roadmapJson,
          tasksJson: result.bundle.tasks ? JSON.stringify(result.bundle.tasks) : ownedPlan.tasksJson,
          healthJson: JSON.stringify(result.health),
          updatedAt: new Date()
        })
        .where(ownerFilter ? and(eq(schema.plans.id, ownedPlan.id), ownerFilter) : eq(schema.plans.id, ownedPlan.id));

      await appendChatMessage(ownedPlan.id, "user", input.message);
      await appendChatMessage(ownedPlan.id, "assistant", result.reply, {
        appliedPatches: result.appliedPatches,
        syncLog: result.syncLog,
        changedStages: result.changedStages,
        beforeScore: result.beforeScore,
        afterScore: result.afterScore,
        revisionId
      });

      [messages, revisions] = await Promise.all([
        listPlanChatMessages(ownedPlan.id),
        listPlanRevisions(ownedPlan.id)
      ]);
    }

    return NextResponse.json({
      ok: true,
      reply: result.reply,
      bundle: result.bundle,
      health: result.health,
      diagrams: result.diagrams,
      appliedPatches: result.appliedPatches,
      skippedPatches: result.skippedPatches,
      syncLog: result.syncLog,
      changedStages: result.changedStages,
      beforeScore: result.beforeScore,
      afterScore: result.afterScore,
      effectiveStarterId: result.effectiveStarterId,
      revisionId,
      messages,
      revisions,
      usage,
      latencyMs
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json({ ok: false, error: "Revisi dihentikan oleh pengguna." }, { status: 499 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
