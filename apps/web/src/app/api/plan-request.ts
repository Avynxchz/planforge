import { z } from "zod";
import type { DomainSelection, PlanConfig, StarterBlueprintId } from "@/lib/plan-engine/schema";

export const providerFields = {
  provider: z.string().min(1),
  baseUrl: z.string().optional().default(""),
  apiKey: z.string().optional().default(""),
  model: z.string().optional().default(""),
  reasoningEffort: z.enum(["low", "balance", "high", "xhigh", "max"]).optional()
};

// Validate the envelope first. Routes parse document contents after their own guards.
export const PlanDocsSchema = z.object({
  brief: z.unknown().optional(),
  prd: z.unknown().optional(),
  roadmap: z.unknown().optional(),
  tasks: z.unknown().optional()
});

export const PlanConfigSchema = z.object({
  idea: z.string().min(1),
  projectName: z.string().optional(),
  audience: z.string().optional(),
  constraints: z.string().optional(),
  language: z.string().optional(),
  targetAgent: z.string().optional(),
  domainPack: z.string().optional(),
  starterId: z.string().optional()
}).transform((config): PlanConfig => ({
  ...config,
  language: config.language || "Bahasa Indonesia",
  targetAgent: config.targetAgent || "Antigravity",
  domainPack: (config.domainPack || "auto") as DomainSelection,
  starterId: (config.starterId || "") as StarterBlueprintId
}));
