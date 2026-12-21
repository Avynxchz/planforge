import { z } from "zod";

export const DOMAIN_PACK_IDS = [
  "web-fullstack",
  "pos-fnb",
  "mobile-app",
  "game-3d",
  "ai-cli-api",
  "landing-static"
] as const;

export type DomainPackId = (typeof DOMAIN_PACK_IDS)[number];
export type DomainSelection = "auto" | DomainPackId;

export const STARTER_IDS = [
  "",
  "nextjs-fullstack",
  "monorepo-fnb",
  "mobile-expo",
  "tanstack-start",
  "static-3d-web"
] as const;

export type StarterBlueprintId = (typeof STARTER_IDS)[number];
export type StorageMode = "database" | "local_storage" | "hybrid" | "stateless";
export type PlanStageKey = "clarify" | "prd" | "blueprint" | "roadmap" | "tasks";

export interface PlanConfig {
  idea: string;
  projectName?: string;
  audience?: string;
  constraints?: string;
  language?: string;
  targetAgent?: string;
  domainPack?: DomainSelection;
  starterId?: StarterBlueprintId;
}

export const DiscoveryQuestionSchema = z.object({
  id: z.string(),
  slot: z.string().optional(),
  question: z.string(),
  why: z.string().optional(),
  type: z.enum(["text", "single", "multi"]).default("text"),
  options: z.array(z.string()).default([])
});

export const AxesProfileSchema = z.object({
  runtime_target: z.string().default(""),
  state_persistence: z.string().default(""),
  concurrency_risk: z.string().default(""),
  ux_surface: z.string().default(""),
  scale_tier: z.enum(["nano", "lean", "standard", "deep"]).default("standard")
});

export type AxesProfile = z.infer<typeof AxesProfileSchema>;

export const BlueprintSopSchema = z.object({
  stack_rationale_md: z.string().default(""),
  database_locks_md: z.string().default(""),
  state_machine_md: z.string().default(""),
  ui_states_contract_md: z.string().default(""),
  pro_builder_sop_md: z.string().default(""),
  conflict_matrix_md: z.string().default(""),
  rollback_plan_md: z.string().default("")
});

export type BlueprintSop = z.infer<typeof BlueprintSopSchema>;

export const BriefDocSchema = z.object({
  project_name: z.string().default("Proyek Baru"),
  one_liner: z.string().default(""),
  domain_pack: z.string().optional(),
  axes_profile: AxesProfileSchema.optional(),
  audience: z.string().default(""),
  first_win: z.string().default(""),
  brief: z.string().default(""),
  primary_workflows: z.array(z.string()).default([]),
  assumptions: z
    .array(
      z.object({
        text: z.string(),
        confidence: z.enum(["high", "medium", "low"]).default("medium"),
        validate: z.string().default("")
      })
    )
    .default([]),
  defaults_chosen: z
    .array(
      z.object({
        question: z.string(),
        decision: z.string(),
        reason: z.string().default("")
      })
    )
    .default([]),
  cut_from_mvp: z.array(z.string()).default([]),
  success_signals: z.array(z.string()).default([]),
  questions: z.array(DiscoveryQuestionSchema).default([]),
  ai_questions: z.array(DiscoveryQuestionSchema).default([]),
  user_answers: z
    .array(
      z.object({
        question_id: z.string(),
        question: z.string().optional(),
        answer: z.string()
      })
    )
    .default([])
});

export const DataFieldSchema = z.object({
  name: z.string(),
  type: z.string(),
  constraints: z.string().default(""),
  note: z.string().default("")
});

export const DataRelationSchema = z.object({
  target: z.string(),
  type: z.enum(["1:1", "1:N", "N:M"]).default("1:N"),
  via: z.string().default("")
});

export const PrdDocSchema = z.object({
  version: z.string().default("1.0"),
  project_name: z.string().default("Proyek Baru"),
  one_liner: z.string().default(""),
  summary: z.string().default(""),
  first_win: z.string().default(""),
  storage_mode: z.enum(["database", "local_storage", "hybrid", "stateless"]).default("database"),
  problem: z
    .object({
      statement: z.string().default(""),
      who: z.string().default(""),
      current_alternatives: z.array(z.string()).default([])
    })
    .default({ statement: "", who: "", current_alternatives: [] }),
  personas: z
    .array(
      z.object({
        name: z.string(),
        role: z.string().default(""),
        goals: z.array(z.string()).default([]),
        pains: z.array(z.string()).default([])
      })
    )
    .default([]),
  goals: z.array(z.string()).default([]),
  non_goals: z.array(z.string()).default([]),
  requirements: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        description: z.string().default(""),
        acceptance_criteria: z.array(z.string()).default([]),
        priority: z.enum(["must", "should", "could"]).default("must"),
        scope: z.enum(["mvp", "v2"]).default("mvp")
      })
    )
    .default([]),
  non_functional: z
    .array(
      z.object({
        id: z.string(),
        category: z.string().default("Performance"),
        title: z.string(),
        target: z.string()
      })
    )
    .default([]),
  features: z
    .array(
      z.object({
        id: z.string().default(""),
        name: z.string(),
        summary: z.string().default(""),
        goal: z.string().default(""),
        done_when: z.array(z.string()).default([]),
        priority: z.enum(["high", "medium", "low"]).default("high"),
        phase: z.string().default("Fase 1"),
        sub_features: z
          .array(
            z.union([
              z.string(),
              z.object({
                name: z.string(),
                description: z.string().default("")
              })
            ])
          )
          .default([])
      })
    )
    .default([]),
  flows: z
    .array(
      z.object({
        name: z.string(),
        actor: z.string().default("User"),
        phase_ref: z.string().default("Fase 1"),
        steps: z.array(z.string()).default([])
      })
    )
    .default([]),
  architecture_summary: z.string().default(""),
  data_schema: z
    .array(
      z.object({
        entity: z.string(),
        description: z.string().default(""),
        fields: z.array(DataFieldSchema).default([]),
        relations: z.array(DataRelationSchema).default([])
      })
    )
    .default([]),
  local_storage_schema: z
    .array(
      z.object({
        key: z.string(),
        description: z.string().default(""),
        sample_json: z.string().default("{}")
      })
    )
    .default([]),
  api_contracts: z
    .array(
      z.object({
        method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
        path: z.string(),
        auth: z.enum(["public", "user", "admin", "api_key"]).default("user"),
        summary: z.string().default(""),
        request_body: z.string().default(""),
        response_sample: z.string().default(""),
        feature_ref: z.string().default("")
      })
    )
    .default([]),
  folder_tree: z
    .array(
      z.object({
        path: z.string(),
        purpose: z.string().default("")
      })
    )
    .default([]),
  tech_stack: z
    .array(
      z.object({
        layer: z.string().default("Stack"),
        decision: z.string(),
        rationale: z.string().default(""),
        alternatives_rejected: z.array(z.string()).default([])
      })
    )
    .default([]),
  starter_note: z.string().default("tidak ada"),
  blueprint_sop: BlueprintSopSchema.optional(),
  risks: z
    .array(
      z.object({
        risk: z.string(),
        impact: z.enum(["low", "medium", "high"]).default("medium"),
        mitigation: z.string().default("")
      })
    )
    .default([]),
  metrics: z
    .array(
      z.object({
        name: z.string(),
        target: z.string()
      })
    )
    .default([])
});

export const RoadmapDocSchema = z.object({
  milestones: z
    .array(
      z.object({
        id: z.string(),
        order: z.number().int().positive().default(1),
        title: z.string(),
        outcome: z.string().default(""),
        feature_refs: z.array(z.string()).default([]),
        requirement_refs: z.array(z.string()).default([]),
        exit_criteria: z.array(z.string()).default([]),
        effort: z.enum(["S", "M", "L"]).default("M")
      })
    )
    .default([]),
  sequencing_notes: z.array(z.string()).default([]),
  release_plan: z
    .array(
      z.object({
        milestone_ref: z.string(),
        what_ships: z.string()
      })
    )
    .default([])
});

export const TaskBehaviorCheckSchema = z.object({
  type: z.enum([
    "text",
    "count",
    "visible",
    "attr",
    "canvasNotBlank",
    "click",
    "wait",
    "request",
    "url",
    "noConsoleError",
    "noHorizontalOverflow"
  ]),
  selector: z.string().optional(),
  contains: z.string().optional(),
  equals: z.union([z.string(), z.number()]).optional(),
  matches: z.string().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  name: z.string().optional(),
  minPixels: z.number().optional(),
  urlContains: z.string().optional(),
  urlMatches: z.string().optional(),
  status: z.number().optional(),
  ms: z.number().optional()
});

export const TaskBehaviorSchema = z.object({
  url: z.string(),
  viewport: z
    .object({
      width: z.number().positive(),
      height: z.number().positive()
    })
    .optional(),
  server: z
    .object({
      cmd: z.string(),
      ready: z.string().optional(),
      timeoutSec: z.number().positive().optional()
    })
    .optional(),
  checks: z.array(TaskBehaviorCheckSchema).default([]),
  settleMs: z.number().nonnegative().optional(),
  timeoutSec: z.number().positive().optional()
});

export const TaskItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  feature: z.string(),
  milestone_ref: z.string().default("M-001"),
  requirement_refs: z.array(z.string()).default([]),
  status: z.enum(["belum mulai", "dikerjakan", "selesai", "gagal", "terkendala"]).default("belum mulai"),
  priority: z.enum(["utama", "penting", "tambahan"]).default("penting"),
  layer: z
    .enum(["scaffold", "ui", "data", "api", "integration", "polish", "test"])
    .default("integration"),
  description: z.string().default(""),
  files_or_areas: z.array(z.string()).default([]),
  acceptance_criteria: z.array(z.string()).default([]),
  verification: z.string().default(""),
  agent_prompt: z.string().default(""),
  depends_on: z.array(z.string()).default([]),
  size: z.enum(["XS", "S", "M", "L"]).default("M"),
  agent_hint: z.string().default(""),
  ui: z.boolean().optional(),
  behavior: TaskBehaviorSchema.optional()
});

export const TasksDocSchema = z.object({
  tasks: z.array(TaskItemSchema).default([])
});

export const RepairPatchSchema = z.object({
  patches: z
    .array(
      z.object({
        document: z.enum(["prd", "roadmap", "tasks"]),
        collection: z.enum([
          "requirements",
          "non_functional",
          "features",
          "data_schema",
          "local_storage_schema",
          "api_contracts",
          "folder_tree",
          "tech_stack",
          "milestones",
          "tasks"
        ]),
        action: z.enum(["add", "update", "remove"]),
        target_id: z.string().default(""),
        object: z.record(z.string(), z.unknown()).optional()
      })
    )
    .default([])
});

export type BriefDoc = z.infer<typeof BriefDocSchema>;
export type PrdDoc = z.infer<typeof PrdDocSchema>;
export type RoadmapDoc = z.infer<typeof RoadmapDocSchema>;
export type TaskBehaviorCheck = z.infer<typeof TaskBehaviorCheckSchema>;
export type TaskBehavior = z.infer<typeof TaskBehaviorSchema>;
export type TaskItem = z.infer<typeof TaskItemSchema>;
export type TasksDoc = z.infer<typeof TasksDocSchema>;
export type RepairPatchBundle = z.infer<typeof RepairPatchSchema>;

export interface PlanBundle {
  brief?: BriefDoc | null;
  prd?: PrdDoc | null;
  roadmap?: RoadmapDoc | null;
  tasks?: TasksDoc | null;
}

export const HealthIssueSchema = z.object({
  id: z.string(),
  severity: z.enum(["blocker", "suggestion"]),
  code: z.string(),
  stage: z.enum(["prd", "roadmap", "tasks", "sync"]),
  targetId: z.string().optional(),
  message: z.string(),
  fixHint: z.string()
});
export type HealthIssue = z.infer<typeof HealthIssueSchema>;

export interface HealthReport {
  ready: boolean;
  score: number;
  label: string;
  blockers: HealthIssue[];
  suggestions: HealthIssue[];
  stats: {
    features: number;
    requirementsMvp: number;
    milestones: number;
    tasks: number;
    apiContracts: number;
    entities: number;
  };
}
