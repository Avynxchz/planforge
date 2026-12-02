import { CURATED_MODELS, PROVIDERS } from "@/lib/ai/providers";
import { defaultGatesConfig } from "@/lib/plan-engine/connect-bundle";
import type { BriefDoc, PlanStageKey } from "@/lib/plan-engine/schema";
import type { ActivePlanRecord, ByokConfig } from "../types";

export const BYOK_STORAGE_KEY = "planforge.v2.byok.prefs";

export const DEFAULT_BYOK: ByokConfig = {
  provider: "openrouter",
  baseUrl: PROVIDERS.openrouter.baseUrl,
  apiKey: "",
  reasoningEffort: "balance",
  interactiveClarify: true,
  stageModels: {
    clarify: CURATED_MODELS.openrouter[0].id,
    prd: CURATED_MODELS.openrouter[0].id,
    blueprint: CURATED_MODELS.openrouter[0].id,
    roadmap: CURATED_MODELS.openrouter[0].id,
    tasks: CURATED_MODELS.openrouter[4]?.id || CURATED_MODELS.openrouter[0].id,
    audit: CURATED_MODELS.openrouter[0].id
  },
  savedKeyHints: {},
  verified: false
};

export function hasBlueprintSop(prd?: ActivePlanRecord["prd"]): boolean {
  const sop = prd?.blueprint_sop;
  if (!sop) return false;
  return Boolean(
    sop.pro_builder_sop_md?.trim() ||
      sop.database_locks_md?.trim() ||
      sop.state_machine_md?.trim() ||
      sop.conflict_matrix_md?.trim() ||
      sop.ui_states_contract_md?.trim() ||
      sop.stack_rationale_md?.trim() ||
      sop.rollback_plan_md?.trim()
  );
}

export function getNextMissingStage(p: ActivePlanRecord): PlanStageKey {
  if (!p.brief) return "clarify";
  if (!p.prd) return "prd";
  if (!hasBlueprintSop(p.prd) && !p.roadmap) return "blueprint";
  if (!p.roadmap) return "roadmap";
  return "tasks";
}

export function getDiscoveryQuestionCount(brief?: BriefDoc | null): number {
  if (!brief) return 0;
  return (brief.questions?.length || 0) + (brief.ai_questions?.length || 0);
}

export function hasUnansweredDiscovery(brief?: BriefDoc | null, prd?: ActivePlanRecord["prd"]): boolean {
  if (!brief || prd) return false;
  if (getDiscoveryQuestionCount(brief) === 0) return false;
  return !(brief.user_answers && brief.user_answers.length > 0);
}

export function makeBlankPlan(id = ""): ActivePlanRecord {
  return {
    id,
    title: "Sesi baru",
    idea: "",
    domainPack: "auto",
    starterId: "",
    language: "Bahasa Indonesia",
    targetAgent: "Antigravity",
    audience: "",
    constraints: "",
    status: "draft",
    brief: null,
    prd: null,
    roadmap: null,
    tasks: null,
    health: null,
    gates: defaultGatesConfig("agy"),
    connectMeta: null
  };
}
