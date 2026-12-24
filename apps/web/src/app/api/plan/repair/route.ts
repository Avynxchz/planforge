import { BehaviorContractError } from "@/lib/plan-engine/worker-contract";
import { NextResponse } from "next/server";
import { z } from "zod";
import { PlanConfigSchema, PlanDocsSchema, providerFields } from "@/app/api/plan-request";
import { getCurrentUser, resolveServerSavedKey } from "@/lib/auth";
import { runAiJsonStage } from "@/lib/plan-engine/ai-runner";
import {
  applyRepairPatchesV2,
  evaluatePlanHealthV2,
  sanitizeStrayCjkDeep
} from "@/lib/plan-engine/health";
import { buildErdMermaid, buildSequenceMermaid } from "@/lib/plan-engine/mermaid";
import { normalizePlanV2, parsePlanBundle } from "@/lib/plan-engine/normalize";
import { buildRepairPrompt } from "@/lib/plan-engine/prompts";
import { HealthIssueSchema, RepairPatchSchema, type HealthIssue } from "@/lib/plan-engine/schema";
import { ensureWorkerReadyPlan } from "@/lib/plan-engine/worker-contract";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 300;

const RepairRequestSchema = z.object({
  ...providerFields,
  maxRounds: z.number().int().min(1).max(5).optional().default(3),
  targetIssue: HealthIssueSchema.optional().nullable(),
  config: PlanConfigSchema,
  docs: PlanDocsSchema
});

export async function POST(req: Request) {
  try {
    const rl = await checkRateLimitPersistent(`plan-repair:${getClientIp(req)}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: `Terlalu banyak permintaan Auto-Repair. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
    const raw = await req.json();
    const parsed = RepairRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload auto-repair tidak valid." }, { status: 400 });
    }
    const input = parsed.data;
    const cfg = input.config;
    const initialBundle = parsePlanBundle(input.docs);

    const beforeHealth = evaluatePlanHealthV2(initialBundle, cfg.starterId);
    const beforeScore = beforeHealth.score;
    const beforeBlockers = beforeHealth.blockers.length;

    // 1. Instant 0-token deterministic repair:
    //    - Strips stray CJK/full-width tokens from Brief, Discovery, PRD, Roadmap, and Tasks
    //    - Normalizes IDs & cross-references
    //    - Ensures worker-ready T-001 scaffold, browser behavior, and safe verification commands
    const cjkCleaned = sanitizeStrayCjkDeep(initialBundle);
    const normalizedFirst = normalizePlanV2(cjkCleaned.value);
    const workerReady = ensureWorkerReadyPlan(normalizedFirst.bundle);
    const normalizedFinal = normalizePlanV2(workerReady.bundle);

    let currentBundle = normalizedFinal.bundle;
    let currentHealth = evaluatePlanHealthV2(currentBundle, cfg.starterId);
    const deterministicFixes =
      cjkCleaned.cleanedCount +
      normalizedFirst.fixes.length +
      workerReady.autoFixes.length +
      normalizedFinal.fixes.length;

    let totalApplied = 0;
    let rounds = 0;
    const skipped: string[] = [];

    const { targetIssue, maxRounds } = input;
    const findTarget = (target: HealthIssue) =>
      [...currentHealth.blockers, ...currentHealth.suggestions].find(
        (item) => item.code === target.code && (item.targetId || "") === (target.targetId || "")
      );
    const needsRepair = targetIssue
      ? Boolean(findTarget(targetIssue))
      : currentHealth.blockers.length > 0 || currentHealth.suggestions.length > 0;

    if (input.provider !== "demo" && needsRepair) {
      if (!input.model.trim()) {
        return NextResponse.json({ ok: false, error: "Model audit/repair belum dipilih." }, { status: 400 });
      }
      const user = await getCurrentUser();
      const resolvedKey = await resolveServerSavedKey(user?.id || null, input.provider, input.apiKey);

      const limit = targetIssue ? Math.min(2, maxRounds) : maxRounds;
      while (rounds < limit) {
        const activeTarget = targetIssue && findTarget(targetIssue);
        if (targetIssue && !activeTarget) break;
        const polish = !activeTarget && currentHealth.blockers.length === 0;
        let issues = currentHealth.blockers;
        if (activeTarget) issues = [activeTarget];
        else if (polish) issues = currentHealth.suggestions.slice(0, 6);
        if (!issues.length) break;

        const aiRes = await runAiJsonStage(buildRepairPrompt(cfg, currentBundle, issues), {
          provider: input.provider,
          baseUrl: input.baseUrl,
          apiKey: resolvedKey,
          model: input.model,
          reasoningEffort: input.reasoningEffort,
          signal: req.signal
        });
        const patch = RepairPatchSchema.parse(sanitizeStrayCjkDeep(aiRes.parsed).value);
        const result = applyRepairPatchesV2(currentBundle, patch, cfg.starterId, {
          targetIssue: activeTarget,
          allowSuggestionOnly: polish
        });
        skipped.push(...result.skipped);
        rounds++;
        if (!result.applied) break;
        currentBundle = sanitizeStrayCjkDeep(result.bundle).value;
        currentHealth = evaluatePlanHealthV2(currentBundle, cfg.starterId);
        totalApplied += result.applied;
        if (polish) break; // At most one suggestion pass after all blockers are resolved.
      }
    }

    return NextResponse.json({
      ok: true,
      bundle: currentBundle,
      health: currentHealth,
      summary: {
        deterministicFixes,
        cjkCleaned: cjkCleaned.cleanedCount,
        aiPatchesApplied: totalApplied,
        rounds,
        beforeScore,
        afterScore: currentHealth.score,
        beforeBlockers,
        afterBlockers: currentHealth.blockers.length,
        skipped: skipped.slice(0, 8)
      },
      diagrams: {
        sequence: buildSequenceMermaid(currentBundle.prd),
        erd: buildErdMermaid(currentBundle.prd)
      }
    });
  } catch (err) {
    if (err instanceof BehaviorContractError) return NextResponse.json({ ok: false, error: err.message }, { status: 422 });
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json({ ok: false, error: "Auto-Repair dihentikan oleh pengguna." }, { status: 499 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
