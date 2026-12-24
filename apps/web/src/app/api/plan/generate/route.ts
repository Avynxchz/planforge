import { NextResponse } from "next/server";
import { z } from "zod";
import { PlanConfigSchema, PlanDocsSchema, providerFields } from "@/app/api/plan-request";
import { classifyGenerationError } from "@/lib/ai/providers";
import { getCurrentUser, getGuestId, resolveServerSavedKey } from "@/lib/auth";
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
  nextTaskNumber,
  normalizePlanV2,
  parseBriefDoc,
  parsePlanBundle,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import { buildPrdSectionPrompt, buildStagePrompt, type TaskChunkFocus } from "@/lib/plan-engine/prompts";
import type { HealthReport, PlanBundle, TaskItem } from "@/lib/plan-engine/schema";
import { ensureWorkerReadyPlan } from "@/lib/plan-engine/worker-contract";
import { commitPlan, extendsPrdDraft, verifyOwnedPlan } from "@/lib/plan-history";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 300;

const DEFAULT_GENERATION_MAX_TOKENS = 12288;

const GenerateRequestSchema = z.object({
  stage: z.enum(["clarify", "prd", "blueprint", "roadmap", "tasks"]),
  revision: z.string().optional(),
  replaceTasks: z.boolean().optional(),
  sessionId: z.string().optional().default(""),
  ...providerFields,
  temperature: z.number().min(0).max(2).nullable().optional(),
  enforceTokenLimit: z.boolean().optional(),
  maxTokens: z.number().int().positive().nullable().optional(),
  jsonMode: z.boolean().optional().default(false),
  prdParts: z.array(z.unknown()).max(PRD_SECTIONS.length).optional(),
  prdDraftContext: z.string().optional().default(""),
  milestoneIndex: z.number().int().min(0).optional(),
  config: PlanConfigSchema,
  docs: PlanDocsSchema.default({})
});

function staleCheckpoint() {
  return NextResponse.json({ ok: false, error: "Progres sesi berubah. Muat ulang sesi sebelum melanjutkan." }, { status: 409 });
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
    const cfg = input.config;
    const resolvedDomain = detectDomainPack(cfg.idea, cfg.constraints, cfg.domainPack);
    const docs = parsePlanBundle(input.docs);
    const milestones = docs.roadmap?.milestones ?? [];
    const singleIndex = input.milestoneIndex;
    if (input.stage === "tasks" && singleIndex !== undefined && singleIndex >= milestones.length) {
      return NextResponse.json({ ok: false, error: "Milestone tidak ditemukan dalam roadmap." }, { status: 400 });
    }

    const stageKey = input.stage === "clarify" ? "brief" : input.stage === "blueprint" ? "prd" : input.stage;

    const user = await getCurrentUser();
    const sessionId = input.sessionId.trim();
    const existing = sessionId ? await verifyOwnedPlan(sessionId, user?.id || null, user ? null : await getGuestId()) : null;
    if (sessionId && !existing) return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    if (existing && existing.updatedAt.toISOString() !== input.revision) return staleCheckpoint();
    const chunked = input.stage === "tasks" && input.provider !== "demo" && milestones.length > 1 && singleIndex !== undefined;
    if (existing && input.stage === "tasks") {
      const prior = existing.tasksJson ? parseTasksDoc(JSON.parse(existing.tasksJson)).tasks : [];
      if (chunked && singleIndex) {
        if (existing.status.startsWith("tasks:") && existing.status !== "tasks:" + singleIndex) return staleCheckpoint();
        // Never reconstruct the accepted prefix from a partial or stale request.
        docs.tasks = { tasks: prior };
      } else if (prior.length && !input.replaceTasks) {
        return NextResponse.json({ ok: false, error: "Konfirmasi sebelum mengganti task tersimpan." }, { status: 409 });
      }
    }

    async function persist(bundle: PlanBundle, health: HealthReport) {
      if (!existing) return {};
      const name = input.stage === "prd" ? bundle.prd?.project_name : input.stage === "clarify" ? bundle.brief?.project_name : null;
      const title = name?.trim().slice(0, 120) || existing.title;
      const nextIndex = (singleIndex ?? 0) + 1;
      const status = input.stage !== "tasks" ? (existing.tasksJson ? existing.status : "in_progress")
        : chunked && nextIndex < milestones.length ? "tasks:" + nextIndex : "ready";
      const revision = await commitPlan(existing, {
        title, status,
        domainPack: existing.domainPack === "auto" ? resolvedDomain : existing.domainPack,
        briefJson: bundle.brief ? JSON.stringify(bundle.brief) : existing.briefJson,
        prdJson: bundle.prd ? JSON.stringify(bundle.prd) : existing.prdJson,
        ...(input.stage === "prd" ? { prdDraftJson: null } : {}),
        roadmapJson: bundle.roadmap ? JSON.stringify(bundle.roadmap) : existing.roadmapJson,
        tasksJson: bundle.tasks ? JSON.stringify(bundle.tasks) : existing.tasksJson,
        healthJson: JSON.stringify(health)
      });
      return revision ? { revision, status, title } : null;
    }

    if (input.provider === "demo") {
      const demo = getDemoPlanV2(resolvedDomain);
      const data = input.stage === "blueprint" && docs.prd && demo.prd
        ? mergeBlueprintIntoPrd(docs.prd, demo.prd)
        : demo[stageKey];
      const normalized = normalizePlanV2({ ...docs, [stageKey]: data });
      const health = evaluatePlanHealthV2(normalized.bundle, cfg.starterId);
      const saved = await persist(normalized.bundle, health);
      if (!saved) return staleCheckpoint();
      return NextResponse.json({
        ...saved,
        ok: true,
        stage: input.stage,
        domainPack: resolvedDomain,
        data,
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

    const usage = { prompt_tokens: 0, completion_tokens: 0 };
    let totalLatency = 0;
    let lastModelUsed = input.model;

    async function generateDocument<T>(validate: (raw: unknown) => T, focus?: TaskChunkFocus): Promise<T> {
      const messages = buildStagePrompt(input.stage, cfg, docs, focus);
      const result = await runAiJsonStage(messages, aiOpts, validate);
      usage.prompt_tokens += result.usage.prompt_tokens;
      usage.completion_tokens += result.usage.completion_tokens;
      totalLatency += result.latencyMs;
      // Multi-request batches report the requested model across all chunks.
      if ((!focus || singleIndex !== undefined) && result.responseModel) lastModelUsed = result.responseModel;
      return result.parsed;
    }

    if (input.stage === "prd" && input.prdParts) {
      const index = input.prdParts.length;
      const accepted = readPrdPrefix(input.prdParts);
      const context = input.prdDraftContext;
      if (existing && (!context.trim() || !extendsPrdDraft(existing, { context, parts: input.prdParts }))) return staleCheckpoint();
      if (index < PRD_SECTIONS.length) {
        const maxTokens = input.maxTokens ?? 4096;
        diagMaxTokensSent = maxTokens;
        const msgs = buildPrdSectionPrompt(cfg, docs, index, accepted, maxTokens);
        const result = await runAiJsonStage(msgs, {
          ...aiOpts, recoverInvalidJson: true, jsonMode: true,
          maxTokens
        }, raw => readPrdSection(index, raw));
        const revision = existing ? await commitPlan(existing, {
          prdDraftJson: JSON.stringify({ context, parts: [...input.prdParts, result.parsed] })
        }) : undefined;
        if (existing && !revision) return staleCheckpoint();
        return NextResponse.json({
          revision,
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
    } else if (input.stage === "tasks" && milestones.length > 1) {
      const start = singleIndex ?? 0;
      const end = singleIndex === undefined ? milestones.length : start + 1;
      let tasks: TaskItem[] = start === 0 ? [] : docs.tasks?.tasks ?? [];
      for (let i = start; i < end; i++) {
        const milestone = milestones[i];
        const chunk = await generateDocument(parseTasksDoc, {
          milestone_ref: milestone.id,
          title: milestone.title,
          feature_refs: milestone.feature_refs,
          requirement_refs: milestone.requirement_refs,
          existingIds: tasks.map((task) => task.id),
          startId: `T-${String(nextTaskNumber(tasks)).padStart(3, "0")}`,
          isFirst: i === 0,
          isLast: i === milestones.length - 1
        });
        tasks = mergeTaskChunksV2(tasks, chunk.tasks);
      }
      docs.tasks = { tasks };
    } else if (input.stage === "clarify") {
      docs.brief = await generateDocument(parseBriefDoc);
    } else if (input.stage === "prd") {
      docs.prd = await generateDocument(parsePrdDoc);
    } else if (input.stage === "blueprint") {
      const basePrd = docs.prd ?? parsePrdDoc({
        project_name: docs.brief?.project_name || cfg.projectName || "Proyek Baru",
        one_liner: docs.brief?.one_liner || ""
      });
      docs.prd = await generateDocument((raw) => mergeBlueprintIntoPrd(basePrd, raw));
    } else if (input.stage === "roadmap") {
      docs.roadmap = await generateDocument(parseRoadmapDoc);
    } else {
      docs.tasks = await generateDocument(parseTasksDoc);
    }

    // Auto-sanitize stray CJK tokens/punctuation leaked by Chinese-pretrained models (e.g. MiniMax/Qwen/DeepSeek)
    const cjkClean = sanitizeStrayCjkDeep(docs);
    const cleanedDocs = cjkClean.value;
    const normalized = normalizePlanV2(cleanedDocs);
    const shouldEnsureScaffold =
      input.stage === "tasks" &&
      (singleIndex === undefined || singleIndex === 0);
    const workerPrepared = shouldEnsureScaffold
      ? ensureWorkerReadyPlan(normalized.bundle, { starterId: cfg.starterId })
      : { bundle: normalized.bundle, autoFixes: [] as string[] };
    const finalBundle = workerPrepared.bundle;
    const health = evaluatePlanHealthV2(finalBundle, cfg.starterId);
    const saved = await persist(finalBundle, health);
    if (!saved) return staleCheckpoint();
    return NextResponse.json({
      ...saved,
      ok: true,
      stage: input.stage,
      domainPack: resolvedDomain,
      data: finalBundle[stageKey] ?? docs[stageKey],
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
      usage,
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
