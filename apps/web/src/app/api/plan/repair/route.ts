import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, resolveServerSavedKey } from "@/lib/auth";
import { runAiJsonStage } from "@/lib/plan-engine/ai-runner";
import { applyRepairPatchesV2, evaluatePlanHealthV2 } from "@/lib/plan-engine/health";
import { buildErdMermaid, buildSequenceMermaid } from "@/lib/plan-engine/mermaid";
import {
  normalizePlanV2,
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import { buildRepairPrompt } from "@/lib/plan-engine/prompts";
import {
  RepairPatchSchema,
  type DomainSelection,
  type PlanBundle,
  type PlanConfig,
  type StarterBlueprintId
} from "@/lib/plan-engine/schema";
import { checkRateLimitPersistent } from "@/lib/rate-limit-store";
import { getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 300;

const RepairRequestSchema = z.object({
  provider: z.string().min(1),
  baseUrl: z.string().optional().default(""),
  apiKey: z.string().optional().default(""),
  model: z.string().optional().default(""),
  reasoningEffort: z.enum(["low", "balance", "high", "xhigh", "max"]).optional(),
  maxRounds: z.number().int().min(1).max(5).optional().default(3),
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
  docs: z.object({
    brief: z.unknown().optional(),
    prd: z.unknown().optional(),
    roadmap: z.unknown().optional(),
    tasks: z.unknown().optional()
  })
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

    const initialBundle: PlanBundle = {
      brief: input.docs.brief ? parseBriefDoc(input.docs.brief) : undefined,
      prd: input.docs.prd ? parsePrdDoc(input.docs.prd) : undefined,
      roadmap: input.docs.roadmap ? parseRoadmapDoc(input.docs.roadmap) : undefined,
      tasks: input.docs.tasks ? parseTasksDoc(input.docs.tasks) : undefined
    };

    const normalized = normalizePlanV2(initialBundle);
    let currentBundle = normalized.bundle;
    let currentHealth = evaluatePlanHealthV2(currentBundle, cfg.starterId);
    const beforeBlockers = currentHealth.blockers.length;
    let totalApplied = 0;
    let rounds = 0;
    const skipped: string[] = [];

    if (input.provider !== "demo" && currentHealth.blockers.length > 0) {
      if (!input.model.trim()) {
        return NextResponse.json({ ok: false, error: "Model audit/repair belum dipilih." }, { status: 400 });
      }
      const user = await getCurrentUser();
      const resolvedKey = await resolveServerSavedKey(user?.id || null, input.provider, input.apiKey);
      while (currentHealth.blockers.length > 0 && rounds < input.maxRounds) {
        const msgs = buildRepairPrompt(cfg, currentBundle, currentHealth.blockers);
        const aiRes = await runAiJsonStage(msgs, {
          provider: input.provider,
          baseUrl: input.baseUrl,
          apiKey: resolvedKey,
          model: input.model,
          reasoningEffort: input.reasoningEffort,
          signal: req.signal
        });
        const patchObj = RepairPatchSchema.parse(aiRes.parsed);
        const applied = applyRepairPatchesV2(currentBundle, patchObj, cfg.starterId);
        skipped.push(...applied.skipped);
        if (applied.applied === 0) break;
        currentBundle = applied.bundle;
        currentHealth = applied.health;
        totalApplied += applied.applied;
        rounds++;
      }
    }

    return NextResponse.json({
      ok: true,
      bundle: currentBundle,
      health: currentHealth,
      summary: {
        deterministicFixes: normalized.fixes.length,
        aiPatchesApplied: totalApplied,
        rounds,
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
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json({ ok: false, error: "Auto-Repair dihentikan oleh pengguna." }, { status: 499 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
