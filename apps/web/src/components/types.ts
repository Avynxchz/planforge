import type { ProviderId } from "@/lib/ai/providers";
import type { ConnectMetaV2, GatesConfigV2 } from "@/lib/plan-engine/connect-bundle";
import type {
  BriefDoc,
  DomainSelection,
  HealthReport,
  PrdDoc,
  RoadmapDoc,
  StarterBlueprintId,
  TasksDoc
} from "@/lib/plan-engine/schema";

export type NavSection = "home" | "studio" | "connect" | "monitor" | "gates" | "templates";
export type StudioTab = "brief" | "prd" | "blueprint" | "roadmap" | "tasks" | "health" | "chat";
export type ReasoningEffort = "low" | "balance" | "high" | "xhigh" | "max";
export type StageKey = "clarify" | "prd" | "blueprint" | "roadmap" | "tasks" | "audit";

export interface RevisionItem {
  id: string;
  note: string;
  createdAt: string;
  featuresCount: number;
  tasksCount: number;
  storageMode: string;
  score: number | null;
}

export interface ChatPatchReceipt {
  appliedPatches: number;
  syncLog: string[];
  changedStages: string[];
  beforeScore?: number;
  afterScore?: number;
  revisionId?: string | null;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  patchSummary: ChatPatchReceipt | null;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface SessionSummary {
  id: string;
  title: string;
  idea: string;
  domainPack: string;
  starterId: string;
  status: string;
  taskCount: number;
  doneTaskCount?: number;
  hasPrd: boolean;
  blockerCount: number;
  updatedAt: string;
}

export interface PrdDraftSnapshot {
  context: string;
  parts: unknown[];
  raw?: string;
}

export interface ActivePlanRecord {
  id: string;
  title: string;
  idea: string;
  domainPack: DomainSelection;
  starterId: StarterBlueprintId;
  language: string;
  targetAgent: string;
  audience: string;
  constraints: string;
  status: string;
  brief: BriefDoc | null;
  prd: PrdDoc | null;
  prdDraft?: PrdDraftSnapshot | null;
  roadmap: RoadmapDoc | null;
  tasks: TasksDoc | null;
  health: HealthReport | null;
  gates?: GatesConfigV2 | null;
  connectMeta?: ConnectMetaV2 | null;
}

export interface ByokConfig {
  routingMode?: import("../lib/plan-engine/connection-pool").RoutingMode;
  backups?: import("../lib/plan-engine/connection-pool").BackupConnection[];
  outputLimit?: number;
  provider: ProviderId;
  baseUrl: string;
  apiKey: string;
  reasoningEffort: ReasoningEffort;
  interactiveClarify: boolean;
  stageModels: Record<StageKey, string>;
  savedKeyHints: Record<string, string>;
  verified: boolean;
}
