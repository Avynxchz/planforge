import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { classifyGenerationError } from "@/lib/ai/providers";
import { getCurrentUser, getGuestId, resolveServerSavedKey } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import { PRD_SECTIONS, readPrdPrefix, readPrdSection } from "@/lib/plan-engine/prd-sections";
import {
  IncompleteJsonError,
  ProviderQuotaError,
  runAiJsonStage,
  UpstreamHttpError
} from "@/lib/plan-engine/ai-runner";
import { getDemoPlanV2 } from "@/lib/plan-engine/demo";
import { detectDomainPack } from "@/lib/plan-engine/domains";
import { evaluatePlanHealthV2, sanitizeStrayCjkDeep } from "@/lib/plan-engine/health";
import { buildErdMermaid, buildSequenceMermaid } from "@/lib/plan-engine/mermaid";
import {
  formatValidationError,
  mergeBlueprintIntoPrd,
  mergeTaskChunksV2,
  normalizePlanV2,
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import { buildPrdSectionPrompt, buildStagePrompt, type TaskChunkFocus } from "@/lib/plan-engine/prompts";
import type {
  DomainSelection,
  HealthReport,
  PlanBundle,
  PlanConfig,
  StarterBlueprintId,
  TaskItem
} from "@/lib/plan-engine/schema";
import { ensureWorkerReadyPlan } from "@/lib/plan-engine/worker-contract";
import { buildPlanOwnerFilter, verifyOwnedPlan } from "@/lib/plan-history";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 300;

const DEFAULT_GENERATION_MAX_TOKENS = 12288;

const GenerateRequestSchema = z.object({
  stage: z.enum(["clarify", "prd", "blueprint", "roadmap", "tasks"]),
  sessionId: z.string().optional().default(""),
  provider: z.string().min(1),
  baseUrl: z.string().optional().default(""),
  apiKey: z.string().optional().default(""),
  model: z.string().optional().default(""),
  reasoningEffort: z.enum(["low", "balance", "high", "xhigh", "max"]).optional(),
  temperature: z.number().min(0).max(2).nullable().optional(),
  enforceTokenLimit: z.boolean().optional(),
  maxTokens: z.number().int().positive().nullable().optional(),
  jsonMode: z.boolean().optional().default(false),
  prdParts: z.array(z.unknown()).max(PRD_SECTIONS.length).optional(),
  prdDraftContext: z.string().optional().default(""),
  milestoneIndex: z.number().int().min(0).optional(),
  config: z.object({
    idea: z.string().min(1),
    projectName: z.string().optional(),
    audience: z.string().optional(),
    constraints: z.string().optional(),
    language: z.string().optional(),
    targetAgent: z.string().optional(),
    domainPack: z.string().optional(),
    starterId: z.string().optional()
  }),
  docs: z
    .object({
      brief: z.unknown().optional(),
      prd: z.unknown().optional(),
      roadmap: z.unknown().optional(),
      tasks: z.unknown().optional()
    })
    .optional()
    .default({})
});

async function persistStageBundleIfOwned(params: {
  sessionId: string;
  userId: string | null;
  guestId: string | null;
  bundle: PlanBundle;
  health: HealthReport;
  domainPack: string;
}) {
  const cleanId = params.sessionId.trim();
  if (!cleanId) return;
  const existing = await verifyOwnedPlan(cleanId, params.userId, params.guestId);
  if (!existing) return;
  const ownerFilter = buildPlanOwnerFilter(params.userId, params.guestId);
  const db = await getDb();
  const nextTitle =
    params.bundle.prd?.project_name ||
    params.bundle.brief?.project_name ||
    existing.title;
  await db
    .update(schema.plans)
    .set({
      title: nextTitle.trim().slice(0, 118) || existing.title,
      domainPack: existing.domainPack === "auto" ? params.domainPack || "auto" : existing.domainPack,
      briefJson: params.bundle.brief ? JSON.stringify(params.bundle.brief) : existing.briefJson,
      prdJson: params.bundle.prd ? JSON.stringify(params.bundle.prd) : existing.prdJson,
      ...(params.bundle.prd ? { prdDraftJson: null } : {}),
      roadmapJson: params.bundle.roadmap ? JSON.stringify(params.bundle.roadmap) : existing.roadmapJson,
      tasksJson: params.bundle.tasks ? JSON.stringify(params.bundle.tasks) : existing.tasksJson,
      healthJson: JSON.stringify(params.health),
      updatedAt: new Date()
    })
    .where(
      ownerFilter
        ? and(eq(schema.plans.id, existing.id), ownerFilter)
        : eq(schema.plans.id, existing.id)
    );
}

async function persistPrdDraftIfOwned(params: {
  sessionId: string;
  userId: string | null;
  guestId: string | null;
  draft: { context: string; parts: unknown[]; raw?: string } | null;
}) {
  const cleanId = params.sessionId.trim();
  if (!cleanId) return;
  const existing = await verifyOwnedPlan(cleanId, params.userId, params.guestId);
  if (!existing) return;
  const ownerFilter = buildPlanOwnerFilter(params.userId, params.guestId);
  const db = await getDb();
  await db
    .update(schema.plans)
    .set({
      prdDraftJson: params.draft ? JSON.stringify(params.draft) : null,
      updatedAt: new Date()
    })
    .where(
      ownerFilter
        ? and(eq(schema.plans.id, existing.id), ownerFilter)
        : eq(schema.plans.id, existing.id)
    );
}

export async function POST(req: Request) {
  let diagModelRequested = "";
  let diagMaxTokensSent: number | null = null;
  let diagReasoningEffort: string | null = null;
  try {
    const rl = await checkRateLimitPersistent(`plan-generate:${getClientIp(req)}`, 40, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak permintaan generate. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
    const raw = await req.json();
    const parsed = GenerateRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Payload generate tidak valid.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const cfg: PlanConfig = {
      idea: input.config.idea,
      projectName: input.config.projectName,
      audience: input.config.audience,
      constraints: input.config.constraints,
      language: input.config.language || "Bahasa Indonesia",
      targetAgent: input.config.targetAgent || "Antigravity",
      domainPack: (input.config.domainPack || "auto") as DomainSelection,
      starterId: (input.config.starterId || "") as StarterBlueprintId
    };
    const resolvedDomain = detectDomainPack(cfg.idea, cfg.constraints, cfg.domainPack);
    const docs: PlanBundle = {
      brief: input.docs.brief ? parseBriefDoc(input.docs.brief) : undefined,
      prd: input.docs.prd ? parsePrdDoc(input.docs.prd) : undefined,
      roadmap: input.docs.roadmap ? parseRoadmapDoc(input.docs.roadmap) : undefined,
      tasks: input.docs.tasks ? parseTasksDoc(input.docs.tasks) : undefined
    };

    if (input.provider === "demo") {
      const demo = getDemoPlanV2(resolvedDomain);
      const mergedDemoPrd =
        input.stage === "blueprint" && docs.prd && demo.prd
          ? mergeBlueprintIntoPrd(docs.prd, demo.prd)
          : demo.prd;
      const stageMap = {
        clarify: demo.brief,
        prd: demo.prd,
        blueprint: mergedDemoPrd,
        roadmap: demo.roadmap,
        tasks: demo.tasks
      };
      const updated: PlanBundle = {
        ...docs,
        ...(input.stage === "clarify" ? { brief: demo.brief } : {}),
        ...(input.stage === "prd" ? { prd: demo.prd } : {}),
        ...(input.stage === "blueprint" ? { prd: mergedDemoPrd } : {}),
        ...(input.stage === "roadmap" ? { roadmap: demo.roadmap } : {}),
        ...(input.stage === "tasks" ? { tasks: demo.tasks } : {})
      };
      const normalized = normalizePlanV2(updated);
      const health = evaluatePlanHealthV2(normalized.bundle, cfg.starterId);
      if (input.sessionId.trim()) {
        const demoUser = await getCurrentUser();
        const demoGuestId = demoUser ? null : await getGuestId();
        await persistStageBundleIfOwned({
          sessionId: input.sessionId,
          userId: demoUser?.id || null,
          guestId: demoGuestId,
          bundle: normalized.bundle,
          health,
          domainPack: resolvedDomain
        });
      }
      return NextResponse.json({
        ok: true,
        stage: input.stage,
        domainPack: resolvedDomain,
        data: stageMap[input.stage],
        ...(input.stage === "blueprint" ? { prd: normalized.bundle.prd } : {}),
        bundle: normalized.bundle,
        fixes: normalized.fixes,
        health,
        diagrams: {
          sequence: buildSequenceMermaid(normalized.bundle.prd),
          erd: buildErdMermaid(normalized.bundle.prd)
        },
        usage: { prompt_tokens: 0, completion_tokens: 0 },
        latencyMs: 0
      });
    }

    if (!input.model.trim()) {
      return NextResponse.json({ ok: false, error: `Model untuk tahap ${input.stage} belum dipilih.` }, { status: 400 });
    }

    const user = await getCurrentUser();
    const resolvedKey = await resolveServerSavedKey(user?.id || null, input.provider, input.apiKey);
    const aiOpts = {
      provider: input.provider,
      baseUrl: input.baseUrl,
      apiKey: resolvedKey,
      model: input.model,
      reasoningEffort: input.reasoningEffort,
      temperature: input.temperature,
      enforceTokenLimit: input.enforceTokenLimit,
      maxTokens: input.maxTokens ?? DEFAULT_GENERATION_MAX_TOKENS,
      jsonMode: input.jsonMode,
      signal: req.signal
    };
    diagModelRequested = input.model;
    diagMaxTokensSent = aiOpts.maxTokens;
    diagReasoningEffort =
      input.reasoningEffort && input.reasoningEffort !== "balance" ? input.reasoningEffort : null;

    let stageData: unknown;
    let totalPrompt = 0;
    let totalCompletion = 0;
    let totalLatency = 0;
    let lastModelUsed = input.model;

    if (input.stage === "prd" && input.prdParts) {
      const index = input.prdParts.length;
      const accepted = readPrdPrefix(input.prdParts);
      if (index < PRD_SECTIONS.length) {
        const maxTokens = input.maxTokens ?? 4096;
        diagMaxTokensSent = maxTokens;
        const msgs = buildPrdSectionPrompt(cfg, docs, index, accepted, maxTokens);
        const result = await runAiJsonStage(msgs, {
          ...aiOpts, recoverInvalidJson: true, jsonMode: true,
          maxTokens
        }, raw => readPrdSection(index, raw));
        if (input.sessionId.trim() && input.prdDraftContext.trim()) {
          const guestId = user ? null : await getGuestId();
          await persistPrdDraftIfOwned({
            sessionId: input.sessionId,
            userId: user?.id || null,
            guestId,
            draft: {
              context: input.prdDraftContext,
              parts: [...input.prdParts, result.parsed]
            }
          });
        }
        return NextResponse.json({
          ok: true,
          part: result.parsed,
          sectionIndex: index,
          sectionId: PRD_SECTIONS[index].id,
          modelRequested: input.model,
          modelUsed: result.responseModel || input.model,
          maxTokensSent: result.maxTokensSent ?? maxTokens,
          reasoningEffortSent: result.reasoningEffortSent ?? diagReasoningEffort,
          usage: result.usage,
          latencyMs: result.latencyMs
        });
      }
      docs.prd = parsePrdDoc(accepted);
      stageData = docs.prd;
    } else if (input.stage === "tasks" && docs.roadmap && docs.roadmap.milestones.length > 1) {
      const milestones = docs.roadmap.milestones;
      if (typeof input.milestoneIndex === "number" && input.milestoneIndex < milestones.length) {
        const i = input.milestoneIndex;
        const m = milestones[i];
        const existingTasks: TaskItem[] = i === 0 ? [] : [...(docs.tasks?.tasks || [])];
        const focus: TaskChunkFocus = {
          milestone_ref: m.id,
          title: m.title,
          feature_refs: m.feature_refs,
          requirement_refs: m.requirement_refs,
          existingIds: existingTasks.map((t) => t.id),
          startId: `T-${String(existingTasks.length + 1).padStart(3, "0")}`,
          isFirst: i === 0,
          isLast: i === milestones.length - 1
        };
        const msgs = buildStagePrompt("tasks", cfg, docs, focus);
        const res = await runAiJsonStage(msgs, aiOpts, parseTasksDoc);
        totalPrompt = res.usage.prompt_tokens;
        totalCompletion = res.usage.completion_tokens;
        totalLatency = res.latencyMs;
        if (res.responseModel) lastModelUsed = res.responseModel;
        const merged = mergeTaskChunksV2(existingTasks, res.parsed.tasks);
        stageData = { tasks: merged };
        docs.tasks = { tasks: merged };
      } else {
        let acc: TaskItem[] = [];
        for (let i = 0; i < milestones.length; i++) {
          const m = milestones[i];
          const focus: TaskChunkFocus = {
            milestone_ref: m.id,
            title: m.title,
            feature_refs: m.feature_refs,
            requirement_refs: m.requirement_refs,
            existingIds: acc.map((t) => t.id),
            startId: `T-${String(acc.length + 1).padStart(3, "0")}`,
            isFirst: i === 0,
            isLast: i === milestones.length - 1
          };
          const msgs = buildStagePrompt("tasks", cfg, docs, focus);
          const res = await runAiJsonStage(msgs, aiOpts, parseTasksDoc);
          totalPrompt += res.usage.prompt_tokens;
          totalCompletion += res.usage.completion_tokens;
          totalLatency += res.latencyMs;
          acc = mergeTaskChunksV2(acc, res.parsed.tasks);
        }
        stageData = { tasks: acc };
        docs.tasks = { tasks: acc };
      }
    } else {
      const msgs = buildStagePrompt(input.stage, cfg, docs, null);
      if (input.stage === "clarify") {
        const res = await runAiJsonStage(msgs, aiOpts, parseBriefDoc);
        totalPrompt = res.usage.prompt_tokens;
        totalCompletion = res.usage.completion_tokens;
        totalLatency = res.latencyMs;
        if (res.responseModel) lastModelUsed = res.responseModel;
        docs.brief = res.parsed;
        stageData = docs.brief;
      } else if (input.stage === "prd") {
        const res = await runAiJsonStage(msgs, aiOpts, parsePrdDoc);
        totalPrompt = res.usage.prompt_tokens;
        totalCompletion = res.usage.completion_tokens;
        totalLatency = res.latencyMs;
        if (res.responseModel) lastModelUsed = res.responseModel;
        docs.prd = res.parsed;
        stageData = docs.prd;
      } else if (input.stage === "blueprint") {
        const basePrd =
          docs.prd ||
          parsePrdDoc({
            project_name: docs.brief?.project_name || cfg.projectName || "Proyek Baru",
            one_liner: docs.brief?.one_liner || ""
          });
        const res = await runAiJsonStage(msgs, aiOpts, (rawBlueprint) =>
          mergeBlueprintIntoPrd(basePrd, rawBlueprint)
        );
        totalPrompt = res.usage.prompt_tokens;
        totalCompletion = res.usage.completion_tokens;
        totalLatency = res.latencyMs;
        if (res.responseModel) lastModelUsed = res.responseModel;
        docs.prd = res.parsed;
        stageData = docs.prd;
      } else if (input.stage === "roadmap") {
        const res = await runAiJsonStage(msgs, aiOpts, parseRoadmapDoc);
        totalPrompt = res.usage.prompt_tokens;
        totalCompletion = res.usage.completion_tokens;
        totalLatency = res.latencyMs;
        if (res.responseModel) lastModelUsed = res.responseModel;
        docs.roadmap = res.parsed;
        stageData = docs.roadmap;
      } else {
        const res = await runAiJsonStage(msgs, aiOpts, parseTasksDoc);
        totalPrompt = res.usage.prompt_tokens;
        totalCompletion = res.usage.completion_tokens;
        totalLatency = res.latencyMs;
        if (res.responseModel) lastModelUsed = res.responseModel;
        docs.tasks = res.parsed;
        stageData = docs.tasks;
      }
    }

    // Auto-sanitize stray CJK tokens/punctuation leaked by Chinese-pretrained models (e.g. MiniMax/Qwen/DeepSeek)
    const cjkClean = sanitizeStrayCjkDeep(docs);
    const cleanedDocs = cjkClean.value;
    const normalized = normalizePlanV2(cleanedDocs);
    const shouldEnsureScaffold =
      input.stage === "tasks" &&
      (typeof input.milestoneIndex !== "number" || input.milestoneIndex === 0);
    const workerPrepared = shouldEnsureScaffold
      ? ensureWorkerReadyPlan(normalized.bundle, { starterId: cfg.starterId })
      : { bundle: normalized.bundle, autoFixes: [] as string[] };
    const finalBundle = workerPrepared.bundle;
    const health = evaluatePlanHealthV2(finalBundle, cfg.starterId);
    if (input.sessionId.trim()) {
      const guestId = user ? null : await getGuestId();
      await persistStageBundleIfOwned({
        sessionId: input.sessionId,
        userId: user?.id || null,
        guestId,
        bundle: finalBundle,
        health,
        domainPack: resolvedDomain
      });
    }
    const finalStageData =
      input.stage === "clarify"
        ? finalBundle.brief
        : input.stage === "prd" || input.stage === "blueprint"
          ? finalBundle.prd
          : input.stage === "roadmap"
            ? finalBundle.roadmap
            : finalBundle.tasks;

    return NextResponse.json({
      ok: true,
      stage: input.stage,
      domainPack: resolvedDomain,
      data: finalStageData ?? stageData,
      ...(input.stage === "blueprint" ? { prd: finalBundle.prd } : {}),
      bundle: finalBundle,
      fixes: [
        ...(cjkClean.cleanedCount > 0
          ? [`Membersihkan ${cjkClean.cleanedCount} teks karakter CJK nyasar dari respons AI secara otomatis`]
          : []),
        ...normalized.fixes,
        ...workerPrepared.autoFixes
      ],
      health,
      diagrams: {
        sequence: buildSequenceMermaid(finalBundle.prd),
        erd: buildErdMermaid(finalBundle.prd)
      },
      usage: { prompt_tokens: totalPrompt, completion_tokens: totalCompletion },
      latencyMs: totalLatency,
      modelRequested: diagModelRequested || undefined,
      modelUsed: lastModelUsed || diagModelRequested || undefined,
      maxTokensSent: diagMaxTokensSent
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json({ ok: false, error: "Permintaan dihentikan oleh pengguna." }, { status: 499 });
    }
    if (err instanceof IncompleteJsonError) {
      const guidance = classifyGenerationError({
        status: 422,
        message: err.message,
        failureKind: err.failureKind,
        reasoningLength: err.reasoningLength,
        reasoningTokens: err.reasoningTokens
      });
      return NextResponse.json(
        {
          ok: false,
          raw: err.raw,
          error: err.message,
          errorKind: guidance.kind,
          errorLabel: guidance.label,
          recoverySteps: guidance.recoverySteps,
          failureKind: err.failureKind,
          finishReason: err.finishReason,
          modelRequested: err.requestedModel || diagModelRequested || undefined,
          modelUsed: err.responseModel || err.requestedModel || diagModelRequested || undefined,
          maxTokensSent: err.requestedMaxTokens ?? diagMaxTokensSent,
          reasoningEffortSent: err.reasoningEffortSent ?? diagReasoningEffort,
          reasoningLength: err.reasoningLength || 0,
          reasoningTokens: err.reasoningTokens || 0
        },
        { status: 422 }
      );
    }
    if (err instanceof ProviderQuotaError) {
      const retrySec = err.retryAfter && !Number.isNaN(Number(err.retryAfter)) ? Number(err.retryAfter) : null;
      const guidance = classifyGenerationError({
        status: err.status,
        message: err.message,
        detail: err.detail,
        affordableTokens: err.affordableTokens,
        retryAfterSec: retrySec
      });
      return NextResponse.json(
        {
          ok: false,
          upstreamStatus: err.status,
          error: err.message,
          errorKind: guidance.kind,
          errorLabel: guidance.label,
          recoverySteps: guidance.recoverySteps,
          affordableTokens: guidance.affordableTokens ?? err.affordableTokens ?? null,
          retryAfterSec: retrySec,
          modelRequested: err.requestedModel || diagModelRequested || undefined,
          modelUsed: err.responseModel || err.requestedModel || diagModelRequested || undefined,
          maxTokensSent: err.requestedMaxTokens ?? diagMaxTokensSent,
          reasoningEffortSent: diagReasoningEffort
        },
        {
          status: err.status,
          headers: err.retryAfter ? { "Retry-After": err.retryAfter } : {}
        }
      );
    }
    if (err instanceof UpstreamHttpError) {
      const guidance = classifyGenerationError({
        status: err.status,
        message: err.message,
        detail: err.detail
      });
      const httpStatus = err.status >= 400 && err.status < 500 ? err.status : 502;
      return NextResponse.json(
        {
          ok: false,
          upstreamStatus: err.status,
          error: err.message,
          errorKind: guidance.kind,
          errorLabel: guidance.label,
          recoverySteps: guidance.recoverySteps,
          modelRequested: err.requestedModel || diagModelRequested || undefined,
          modelUsed: err.responseModel || err.requestedModel || diagModelRequested || undefined,
          maxTokensSent: err.requestedMaxTokens ?? diagMaxTokensSent,
          reasoningEffortSent: diagReasoningEffort
        },
        { status: httpStatus }
      );
    }
    const message = formatValidationError(err);
    const guidance = classifyGenerationError({ message });
    return NextResponse.json(
      {
        ok: false,
        error: message,
        errorKind: guidance.kind,
        errorLabel: guidance.label,
        recoverySteps: guidance.recoverySteps,
        modelRequested: diagModelRequested || undefined,
        maxTokensSent: diagMaxTokensSent,
        reasoningEffortSent: diagReasoningEffort
      },
      { status: 502 }
    );
  }
}
