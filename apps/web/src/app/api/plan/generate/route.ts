import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, resolveServerSavedKey } from "@/lib/auth";
import { runAiJsonStage } from "@/lib/plan-engine/ai-runner";
import { getDemoPlanV2 } from "@/lib/plan-engine/demo";
import { detectDomainPack } from "@/lib/plan-engine/domains";
import { evaluatePlanHealthV2, sanitizeStrayCjkDeep } from "@/lib/plan-engine/health";
import { buildErdMermaid, buildSequenceMermaid } from "@/lib/plan-engine/mermaid";
import {
  formatValidationError,
  mergeTaskChunksV2,
  normalizePlanV2,
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import { buildStagePrompt, type TaskChunkFocus } from "@/lib/plan-engine/prompts";
import type { DomainSelection, PlanBundle, PlanConfig, StarterBlueprintId, TaskItem } from "@/lib/plan-engine/schema";
import { ensureWorkerReadyPlan } from "@/lib/plan-engine/worker-contract";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 300;

const GenerateRequestSchema = z.object({
  stage: z.enum(["clarify", "prd", "roadmap", "tasks"]),
  provider: z.string().min(1),
  baseUrl: z.string().optional().default(""),
  apiKey: z.string().optional().default(""),
  model: z.string().optional().default(""),
  reasoningEffort: z.enum(["low", "balance", "high", "xhigh", "max"]).optional(),
  temperature: z.number().min(0).max(2).nullable().optional(),
  maxTokens: z.number().int().positive().nullable().optional(),
  jsonMode: z.boolean().optional().default(false),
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

export async function POST(req: Request) {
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
      const stageMap = {
        clarify: demo.brief,
        prd: demo.prd,
        roadmap: demo.roadmap,
        tasks: demo.tasks
      };
      const updated: PlanBundle = {
        ...docs,
        ...(input.stage === "clarify" ? { brief: demo.brief } : {}),
        ...(input.stage === "prd" ? { prd: demo.prd } : {}),
        ...(input.stage === "roadmap" ? { roadmap: demo.roadmap } : {}),
        ...(input.stage === "tasks" ? { tasks: demo.tasks } : {})
      };
      const normalized = normalizePlanV2(updated);
      const health = evaluatePlanHealthV2(normalized.bundle, cfg.starterId);
      return NextResponse.json({
        ok: true,
        stage: input.stage,
        domainPack: resolvedDomain,
        data: stageMap[input.stage],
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
      maxTokens: input.maxTokens,
      jsonMode: input.jsonMode,
      signal: req.signal
    };

    let stageData: unknown;
    let totalPrompt = 0;
    let totalCompletion = 0;
    let totalLatency = 0;

    if (input.stage === "tasks" && docs.roadmap && docs.roadmap.milestones.length > 1) {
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
        docs.brief = res.parsed;
        stageData = docs.brief;
      } else if (input.stage === "prd") {
        const res = await runAiJsonStage(msgs, aiOpts, parsePrdDoc);
        totalPrompt = res.usage.prompt_tokens;
        totalCompletion = res.usage.completion_tokens;
        totalLatency = res.latencyMs;
        docs.prd = res.parsed;
        stageData = docs.prd;
      } else if (input.stage === "roadmap") {
        const res = await runAiJsonStage(msgs, aiOpts, parseRoadmapDoc);
        totalPrompt = res.usage.prompt_tokens;
        totalCompletion = res.usage.completion_tokens;
        totalLatency = res.latencyMs;
        docs.roadmap = res.parsed;
        stageData = docs.roadmap;
      } else {
        const res = await runAiJsonStage(msgs, aiOpts, parseTasksDoc);
        totalPrompt = res.usage.prompt_tokens;
        totalCompletion = res.usage.completion_tokens;
        totalLatency = res.latencyMs;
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
    const finalStageData =
      input.stage === "clarify"
        ? finalBundle.brief
        : input.stage === "prd"
          ? finalBundle.prd
          : input.stage === "roadmap"
            ? finalBundle.roadmap
            : finalBundle.tasks;

    return NextResponse.json({
      ok: true,
      stage: input.stage,
      domainPack: resolvedDomain,
      data: finalStageData ?? stageData,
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
      latencyMs: totalLatency
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json({ ok: false, error: "Permintaan dihentikan oleh pengguna." }, { status: 499 });
    }
    const message = formatValidationError(err);
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
