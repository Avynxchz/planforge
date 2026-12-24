import { z } from "zod";
import { defaultGatesConfig, watchlistPrompt, type GatesConfigV2 } from "./connect-bundle.ts";

const rule = z.object({ id: z.string().min(1), label: z.string().optional(), enabled: z.boolean() });
const checks = z.array(rule.extend({
  cmd: z.string(), blocking: z.boolean().default(true), metrics: z.record(z.number()).optional()
}));
const review = rule.extend({ prompt: z.string(), independent: z.boolean().optional() });
const cadence = z.number().int().positive().optional();
const ceiling = z.number().nonnegative().nullable().optional();
const gatesInput = z.object({
  agent: z.union([z.string(), z.object({ name: z.string() })]).optional(),
  agentKey: z.string().optional(),
  hard: checks.optional(),
  hardChecks: checks.optional(),
  reviews: z.array(review.extend({ tier: z.enum(["light", "full"]) })).optional(),
  fullGates: z.array(review).optional(),
  lightReview: z.string().optional(),
  lightReviewEnabled: z.boolean().optional(),
  lightReviewLabel: z.string().optional(),
  extraLightReviews: z.array(review).optional(),
  autoScaleBudget: z.boolean().optional(),
  watchlist: z.array(z.string()).optional(),
  fullEvery: cadence,
  limits: z.object({
    fullEvery: cadence, fullAtMilestoneEnd: z.boolean().optional(),
    maxCalls: ceiling, maxCallsPerRun: ceiling, maxCostUsd: ceiling, maxTokens: ceiling,
    maxConsecutiveFails: z.number().nonnegative().optional(), fixRounds: z.number().nonnegative().optional(),
    autoCommit: z.boolean().optional(), twoTierHardGates: z.boolean().optional(), dedupeCommands: z.boolean().optional()
  }).optional()
});

// Studio stores editable rules. Worker JSON also includes derived watch and light rows.
// Decode both here, including sessions saved by older folder imports.
export function readGatesConfig(raw: unknown, agent = "agy"): GatesConfigV2 | null {
  const parsed = gatesInput.safeParse(raw ?? {});
  if (!parsed.success) return null;
  const g = parsed.data;
  if ((g.hard && g.hardChecks) || (g.reviews && g.fullGates)) return null;
  const defaults = defaultGatesConfig(g.agentKey || (typeof g.agent === "string" ? g.agent : g.agent?.name) || agent);
  const { fullEvery, ...limits } = g.limits ?? {};
  const light = g.reviews?.find(r => r.tier === "light" && r.id === "light");
  const extra = g.extraLightReviews ?? g.reviews?.filter(r => r.tier === "light" && r.id !== "light");
  const editable = ({ id, label = id, enabled, prompt, independent }: z.infer<typeof review>) =>
    ({ id, label, enabled, prompt, ...(independent !== undefined ? { independent } : {}) });
  const watch = g.watchlist && watchlistPrompt(g.watchlist);
  const full = g.fullGates ?? g.reviews?.filter(r => r.tier === "full" &&
    !(r.independent !== true && (r.id === "watch" || r.id === "watchlist") && r.prompt === watch && r.enabled === Boolean(watch)));
  return {
    agent: defaults.agent,
    autoScaleBudget: g.autoScaleBudget ?? !(g.hard || g.reviews),
    hardChecks: (g.hard ?? g.hardChecks ?? defaults.hardChecks).map(h => ({ ...h, label: h.label ?? h.id })),
    fullGates: full?.map(editable) ?? defaults.fullGates,
    lightReview: light?.prompt ?? g.lightReview ?? defaults.lightReview,
    lightReviewEnabled: light?.enabled ?? g.lightReviewEnabled ?? !g.reviews,
    ...(light?.label || g.lightReviewLabel ? { lightReviewLabel: light?.label ?? g.lightReviewLabel } : {}),
    ...(extra?.length ? { extraLightReviews: extra.map(editable) } : {}),
    watchlist: g.watchlist ?? (g.reviews ? [] : defaults.watchlist),
    fullEvery: fullEvery ?? g.fullEvery ?? defaults.fullEvery,
    limits: { ...defaults.limits, ...limits }
  };
}
