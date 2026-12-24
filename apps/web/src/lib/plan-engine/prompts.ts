import { PRD_SECTIONS } from "./prd-sections.ts";
import { detectDomainPack, getDomainPack } from "./domains.ts";
import { getStarterBlueprint } from "./starters.ts";
import type {
  DomainPackId,
  HealthIssue,
  PlanBundle,
  PlanConfig,
  PlanStageKey,
  PrdDoc
} from "./schema.ts";

export interface PromptMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ScopeProfile {
  tier: "lean" | "standard" | "deep";
  label: string;
  requirementsRange: string;
  nonFunctionalRange: string;
  featuresRange: string;
  milestonesRange: string;
  folderTreeRange: string;
  targetTasksHint: string;
}

const NEGATED_COMPLEXITY_RE =
  /\b(tanpa|no|without|bukan|tidak\s+perlu|nggak\s+perlu|gak\s+perlu)\s+(backend|database|db|auth|login|api|server|pembayaran|payment|admin\s?panel)\b/gi;

const DEEP_COMPLEXITY_RE =
  /\b(multi[-\s]?role|admin\s?panel|dashboard|backend|database|postgres|sqlite|drizzle|prisma|auth|login|payment|pembayaran|midtrans|stripe|xendit|checkout|booking|reservasi|rental|sewa|qr\s?menu|restoran|kasir|pos|inventory|stok|api|webhook|realtime|websocket)\b/i;

/**
 * Computes proportional planning depth so a simple static page does not bloat into 25+ tasks
 * while serious full-stack / transactional apps still receive full architectural rigor.
 */
export function estimateScopeProfile(domainId: DomainPackId, cfg: PlanConfig): ScopeProfile {
  const combined = `${cfg.idea || ""} ${cfg.constraints || ""}`;
  const hasDeepSignals = DEEP_COMPLEXITY_RE.test(combined.replace(NEGATED_COMPLEXITY_RE, " "));
  const explicitStatic = /\b(statis|static|tanpa backend|no backend|without backend|single[-\s]?page|satu halaman|portofolio|portfolio|landing\s?page)\b/i.test(
    combined
  );

  if (domainId === "landing-static" && !hasDeepSignals) {
    return {
      tier: "lean",
      label: "Ringkas / MVP Cepat",
      requirementsRange: "4-7",
      nonFunctionalRange: "3-4",
      featuresRange: "3-5",
      milestonesRange: "2-3",
      folderTreeRange: "5-10",
      targetTasksHint: "6-12 task tajam (hindari over-engineering; fokus pada nilai inti yang cepat jadi)"
    };
  }

  if (
    (domainId === "web-fullstack" || domainId === "pos-fnb" || domainId === "mobile-app") &&
    !explicitStatic
  ) {
    return {
      tier: "deep",
      label: "Full-Stack / Produksi",
      requirementsRange: "6-12",
      nonFunctionalRange: "4-6",
      featuresRange: "5-8",
      milestonesRange: "3-5",
      folderTreeRange: "10-16",
      targetTasksHint:
        "14-24 task Contract-First Vertical Slice (skema data & constraint -> kontrak API/domain -> irisan fitur UI 5-kondisi -> integrasi & tes)"
    };
  }

  return {
    tier: "standard",
    label: "Standar Terukur",
    requirementsRange: "5-9",
    nonFunctionalRange: "3-5",
    featuresRange: "4-6",
    milestonesRange: "2-4",
    folderTreeRange: "7-14",
    targetTasksHint: "9-16 task fokus (proporsional dengan kompleksitas ide, tanpa task basa-basi)"
  };
}

export interface TaskChunkFocus {
  milestone_ref: string;
  title: string;
  feature_refs: string[];
  requirement_refs: string[];
  existingIds: string[];
  startId: string;
  isFirst: boolean;
  isLast: boolean;
}

/**
 * Layer 1 (PlanForge V3): English Cognitive Engine -> Target Language Output.
 * Keeps total length strictly < 3600 chars even with the longest starter locked.
 */
export function buildMasterSystemPrompt(cfg: PlanConfig): string {
  const language = cfg.language || "Bahasa Indonesia";
  const domainId = detectDomainPack(cfg.idea, cfg.constraints, cfg.domainPack);
  const domain = getDomainPack(domainId);
  const scope = estimateScopeProfile(domainId, cfg);
  const starter = getStarterBlueprint(cfg.starterId);

  const lines = [
    "You are PlanForge V3: a Principal Product Manager, Staff Systems Architect, and Lead UI/UX Engineer.",
    "Transform human ideas into razor-sharp, proportional, production-grade software specifications optimal across all executor agent tiers (PRINSIP 4-KUADRAN: strict on public contracts & proof, adaptive on internal craft).",
    "OUTPUT CONTRACT:",
    "1. Reply with ONLY ONE valid JSON object. Zero markdown fences, zero prose outside JSON, zero trailing commas, zero raw newlines inside JSON strings.",
    `2. STRICT LATIN-ONLY LANGUAGE: Write ALL user-facing values, questions, options, PRD, Markdown blueprint sections, roadmap, and task text strictly in ${language} using Latin/ASCII characters only. NEVER emit a single CJK/Hanzi character or full-width East Asian punctuation. Keep JSON keys, file paths, code identifiers, HTTP methods, SQL types, and shell commands in English.`,
    "3. Sequential stable IDs without duplicates: R-001 (requirement), N-001 (non-functional), F-001 (feature), M-001 (milestone), T-001 (task).",
    "PRINSIP 4-KUADRAN & ARCHITECTURAL LAWS:",
    `4. 5-Axis Proportional Scaling (${scope.label} | Ringkas untuk ide sederhana, mendalam untuk sistem transaksi): evaluate Runtime, Persistence, Concurrency/Money/Stock Risk, UX Surface, and Scale. Deliver 'First Win' fast: never over-engineer static/simple tools, and never cut concurrency/security foundations on transactional apps.`,
    "5. Challenger Mindset: actively challenge weak UX, race conditions, or naive assumptions. Propose superior alternatives (Y > X) explicitly with concrete engineering reasons.",
    "6. Contract-First Vertical Slice: lock `storage_mode`, data schemas, DB-level constraints (anti-double-booking/atomic stock/integer money), state transitions, and API contracts FIRST, then build vertical feature slices with complete 5-State UX (Loading, Empty, Populated, Error, Offline/Retry) and automated verification.",
    "7. JANGAN mikromanajemen helper internal: lock public contracts, invariants, acceptance criteria, and verification commands tightly so smaller models never drift, while explicitly empowering stronger agents to choose cleaner internal architecture or UI polish (pendekatan Y > X) as long as contracts and tests stay green.",
    "8. Zero Desync Law: if `storage_mode` is `local_storage` or `stateless`, NEVER invent server DB migrations or backend API routes.",
    "9. Disiplin Ponytail & Anti-Slop: minimal dependencies (prefer native Web/Node APIs; NEVER list unused heavy packages in `package.json`), max 2 Hero CTAs, zero orphan wrap on desktop filter/tab bars, and >= 4.5:1 contrast across Light & Dark modes.",
    `ACTIVE PROFILE: ${domain.label} (${domain.id}) | Scale: ${scope.label}`,
    `Default storage_mode: ${domain.defaultStorageMode} | Recommended baseline: ${domain.defaultStackSummary}`,
    `Target executor agent: ${cfg.targetAgent || "Antigravity"}`
  ];

  if (starter) {
    lines.push("", `BLUEPRINT STARTER TERKUNCI: ${starter.name}`, ...starter.lockPromptLines);
  }

  return lines.join("\n");
}

function buildBriefContext(cfg: PlanConfig): string {
  return [
    "=== USER BRIEF ===",
    `Project name: ${cfg.projectName?.trim() || "(propose a concise, memorable name)"}`,
    `Target audience: ${cfg.audience?.trim() || "(identify primary persona)"}`,
    `Raw idea:\n${cfg.idea.trim()}`,
    `Constraints & preferences:\n${cfg.constraints?.trim() || "(no additional constraints)"}`
  ].join("\n");
}

const COMPACT_SCHEMAS = {
  clarify: {
    project_name: "string",
    one_liner: "string (1 sentence product value)",
    domain_pack: "web-fullstack|pos-fnb|mobile-app|game-3d|ai-cli-api|landing-static",
    axes_profile: {
      runtime_target: "string (e.g. Web Full-Stack SSR, Static Browser, Mobile Expo, CLI/API)",
      state_persistence: "string (e.g. PostgreSQL + Atomic Tx, Hybrid Offline IndexedDB, Browser LocalStorage, Stateless)",
      concurrency_risk: "string (e.g. High: date booking overlap & stock race, Low: single-user browser state)",
      ux_surface: "string (e.g. Multi-role customer catalog + admin dashboard, Single-page showcase)",
      scale_tier: "nano|lean|standard|deep"
    },
    audience: "string",
    first_win: "string (immediate tangible win the user can try first)",
    brief: "string (<=160 words)",
    primary_workflows: ["string"],
    assumptions: [{ text: "string", confidence: "high|medium|low", validate: "string" }],
    defaults_chosen: [{ question: "string", decision: "string (include concrete Y > X architectural upgrade)", reason: "string" }],
    cut_from_mvp: ["string"],
    success_signals: ["string"],
    questions: [
      {
        id: "Q-001",
        slot: "persona|aha|mvp_features|value_prop|retention",
        question: "context-specific question referencing user domain",
        type: "text|single|multi",
        options: ["3-4 domain-specific concrete options; empty if type=text"]
      }
    ],
    ai_questions: [
      {
        id: "A-001",
        question: "crucial architecture or business-rule question (1-3 for transactional/multi-role, 0-1 for lean static)",
        why: "specific technical/business impact",
        type: "single|multi",
        options: ["concrete option 1", "concrete option 2", "concrete option 3"]
      }
    ]
  },
  prd: {
    version: "1.0",
    project_name: "string",
    one_liner: "string",
    summary: "string (<=180 words)",
    first_win: "string",
    storage_mode: "database|local_storage|hybrid|stateless",
    problem: { statement: "string", who: "string", current_alternatives: ["string"] },
    personas: [{ name: "string", role: "string", goals: ["string"], pains: ["string"] }],
    goals: ["string"],
    non_goals: ["string"],
    requirements: [
      {
        id: "R-001",
        title: "string",
        description: "string",
        acceptance_criteria: ["2-4 measurable Given/When/Then behavioral assertions"],
        priority: "must|should|could",
        scope: "mvp|v2"
      }
    ],
    non_functional: [{ id: "N-001", category: "Performance|Security|Reliability|UX", title: "string", target: "measurable numeric target (ms, FPS, MB, %, RPS, sec)" }],
    features: [
      {
        id: "F-001",
        name: "Short Feature Name 2-4 words",
        summary: "concise summary",
        goal: "user-centric goal",
        done_when: ["3-5 sharp observable completion criteria"],
        priority: "high|medium|low",
        phase: "Fase 1",
        sub_features: [{ name: "string", description: "short description" }]
      }
    ],
    flows: [{ name: "A. Flow name", actor: "User|Admin|Kasir", phase_ref: "Fase 1", steps: ["ordered steps covering happy path & key conflict/error branch"] }],
    architecture_summary: "string (coherent architecture + DESIGN DIRECTION WAJIB: visual mood, primary+accent hex palette, typography, max 2 Hero CTAs, zero orphan wrap desktop, >=4.5:1 Light/Dark contrast)",
    data_schema: [
      {
        entity: "table_name",
        description: "purpose",
        fields: [{ name: "id", type: "UUID", constraints: "PK", note: "" }],
        relations: [{ target: "other_table", type: "1:N", via: "foreign_key_id" }]
      }
    ],
    local_storage_schema: [{ key: "appState", description: "key purpose", sample_json: "{\"version\":1}" }],
    api_contracts: [
      {
        method: "GET|POST|PUT|PATCH|DELETE",
        path: "/api/...",
        auth: "public|user|admin|api_key",
        summary: "string",
        request_body: "concise JSON sample or empty for GET",
        response_sample: "concise JSON sample",
        feature_ref: "Exact feature name from features"
      }
    ],
    folder_tree: [{ path: "src/app/page.tsx", purpose: "Main page" }],
    tech_stack: [{ layer: "Frontend|Backend|Database|Auth|Deploy", decision: "Name + major version", rationale: "concrete Ponytail reason", alternatives_rejected: ["alternative - honest rejection reason"] }],
    starter_note: "string",
    risks: [{ risk: "string", impact: "low|medium|high", mitigation: "string" }],
    metrics: [{ name: "string", target: "string" }]
  },
  blueprint: {
    storage_mode: "database|local_storage|hybrid|stateless",
    architecture_summary: "string (deep architecture overview preserving Design Direction hex palette & typography from PRD)",
    data_schema: [
      {
        entity: "table_name",
        description: "purpose & concurrency role",
        fields: [
          {
            name: "id",
            type: "UUID|INTEGER|BIGINT|TEXT|BOOLEAN|TIMESTAMP",
            constraints: "PK|FK|UNIQUE|NOT NULL|CHECK(...)|INDEX",
            note: "explicit invariant (e.g. integer minor currency unit, no float)"
          }
        ],
        relations: [{ target: "other_table", type: "1:N", via: "foreign_key_id" }]
      }
    ],
    local_storage_schema: [{ key: "app_state_v1", description: "client storage contract", sample_json: "{\"version\":1}" }],
    api_contracts: [
      {
        method: "GET|POST|PUT|PATCH|DELETE",
        path: "/api/...",
        auth: "public|user|admin|api_key",
        summary: "operation summary + exact error codes (400/401/409/422)",
        request_body: "realistic JSON request sample",
        response_sample: "realistic JSON response sample",
        feature_ref: "Exact feature name from prd.features"
      }
    ],
    folder_tree: [{ path: "src/...", purpose: "clear module responsibility" }],
    tech_stack: [
      {
        layer: "Frontend|Backend|Database|Auth|Deploy",
        decision: "Name + major version",
        rationale: "domain-specific rationale tied to 5 axes",
        alternatives_rejected: ["Alternative 1 - honest domain reason", "Alternative 2 - honest reason"]
      }
    ],
    starter_note: "string",
    risks: [{ risk: "string", impact: "low|medium|high", mitigation: "concrete technical defense" }],
    blueprint_sop: {
      stack_rationale_md: "Clean Markdown (###, -, **) NO |...| tables",
      database_locks_md: "Clean Markdown (###, -, **) NO |...| tables",
      state_machine_md: "Clean Markdown (###, -, **) NO |...| tables",
      ui_states_contract_md: "Clean Markdown (###, -, **) NO |...| tables",
      pro_builder_sop_md: "Clean Markdown (###, -, **) NO |...| tables",
      conflict_matrix_md: "Clean Markdown (###, -, **) NO |...| tables",
      rollback_plan_md: "Clean Markdown (###, -, **) NO |...| tables"
    }
  },
  roadmap: {
    milestones: [
      {
        id: "M-001",
        order: 1,
        title: "string",
        outcome: "concrete demonstrable result",
        feature_refs: ["Exact feature name from prd.features"],
        requirement_refs: ["R-001"],
        exit_criteria: ["objective verifiable exit criterion"],
        effort: "S|M|L"
      }
    ],
    sequencing_notes: ["string"],
    release_plan: [{ milestone_ref: "M-001", what_ships: "string" }]
  },
  tasks: {
    tasks: [
      {
        id: "T-001",
        title: "Short action verb title (Inisialisasi / Buat / Sambungkan ...)",
        feature: "Exact feature name from prd.features",
        milestone_ref: "M-001",
        requirement_refs: ["R-001"],
        status: "belum mulai",
        priority: "utama|penting|tambahan",
        layer: "scaffold|ui|data|api|integration|polish|test",
        description: "2-4 concrete sentences: functional goal, scope boundary, and how this task connects to system flow",
        files_or_areas: ["path/file.ts"],
        acceptance_criteria: [
          "Happy path behavior verified with concrete inputs/outputs",
          "Negative/boundary/conflict case rejected cleanly (e.g. 409/422 or guard)",
          "Data type / 5-State UI / responsive quality invariant"
        ],
        verification: "single safe shell command returning real exit code (e.g. npm test or npm run typecheck && npm run build)",
        agent_prompt:
          "4-8 dense sentences Surgical Execution Recipe: exact target modules & public contracts (tables/columns/constraints or endpoint payloads/status codes or component state), mandatory blueprint_sop invariants (atomic lock, state machine transition, integer money, or 5-State UI), explicit 4-Quadrant internal freedom (pendekatan Y > X), and concrete test scenarios including negative/edge cases to prove via verification.",
        depends_on: ["T-000"],
        size: "XS|S|M|L",
        agent_hint: "Deadliest technical/UX trap specific to this task (e.g. race condition, date timezone overlap, float money leak, desktop orphan wrap, silent catch)",
        behavior: {
          url: "http://127.0.0.1:5173/ (REQUIRED for UI tasks, omit for pure backend/scaffold tasks)",
          viewport: { width: 1280, height: 800 },
          server: { cmd: "npm run dev -- --host 127.0.0.1 --port 5173", ready: "http://127.0.0.1:5173/", timeoutSec: 60 },
          checks: [
            { type: "visible", selector: "body" },
            { type: "noConsoleError" },
            { type: "noHorizontalOverflow" }
          ]
        }
      }
    ]
  },
  repair: {
    patches: [
      {
        document: "prd|roadmap|tasks",
        collection: "requirements|non_functional|features|data_schema|local_storage_schema|api_contracts|folder_tree|tech_stack|milestones|tasks",
        action: "add|update|remove",
        target_id: "Target ID (R-001/M-001/T-001 or entity/feature name)",
        object: {}
      }
    ]
  }
};

export function buildPrdSectionPrompt(cfg: PlanConfig, docs: PlanBundle, index: number, accepted: Partial<PrdDoc>, maxOutputTokens: number): PromptMessage[] {
  const section = PRD_SECTIONS[index];
  const domain = getDomainPack(detectDomainPack(cfg.idea, cfg.constraints, cfg.domainPack));
  const scope = estimateScopeProfile(domain.id, cfg);
  const starter = getStarterBlueprint(cfg.starterId);
  const guidance = {
    product: "Define the user's problem, first win, goals and MVP boundaries. Challenge the user's underlying job rather than merely the requested feature. Use applicable domain methods (e.g. operations research, human factors) to compare simpler workflows and a no-new-feature alternative when useful; treat five-second first value as a stretch hypothesis, not a universal target. Preserve user agency and accessibility; separate observations, assumptions and measurable success. Keep entries crisp and return ONLY the requested top-level keys.",
    features: `Describe ${scope.featuresRange} MVP features using stable IDs F-001 onward and short 2-4 word names. Keep 1-3 concise sub_features and 2-4 observable done_when criteria per feature. Challenge unnecessary features and prefer a simpler mechanism within accepted scope. Do NOT output database tables, SQL, endpoints, requirements, flows, or tech stack in this section.`,
    requirements: `Cover the agreed features with ${scope.requirementsRange} requirements (R-001 onward) and ${scope.nonFunctionalRange} measurable non-functional targets (N-001 onward). Include acceptance criteria for conflicts and boundary cases.`,
    flows: "Give 2-4 end-to-end workflows with actors, happy paths and failure or recovery steps. Minimize unnecessary decisions without hiding critical states or removing control. Include concrete risks, mitigations and observable success metrics; distinguish proposed targets from evidence.",
    design: `Choose a minimal stack and ${scope.folderTreeRange} key paths. Explain design direction for the actual product surface. Prefer authoritative ownership and simpler mechanisms that eliminate defect classes. Default baseline if consistent with the brief: ${domain.defaultStorageMode}, ${domain.defaultStackSummary}.`,
    contracts: "Describe only contracts needed by the accepted features and storage mode. Use exact feature names in API references. Include applicable data integrity, authoritative invariant enforcement, error and concurrency rules. Keep request_body, response_sample, and sample_json as concise JSON strings. Use empty arrays for inapplicable contracts."
  };
  const schema = Object.fromEntries(section.fields.map(key => [key, COMPACT_SCHEMAS.prd[key]]));
  const brief = docs.brief;
  const userAnswers = brief
    ? brief.user_answers.map(a => ({
        question: a.question || [...brief.questions, ...brief.ai_questions].find(q => q.id === a.question_id)?.question || a.question_id,
        answer: a.answer
      }))
    : [];
  const compactDefaults = brief
    ? brief.defaults_chosen.slice(0, 6).map(d => ({
        question: d.question.slice(0, 120),
        decision: d.decision.slice(0, 180)
      }))
    : [];
  const discovery = brief && (
    section.id === "product"
      ? {
          brief: brief.brief, first_win: brief.first_win, audience: brief.audience,
          primary_workflows: brief.primary_workflows, cut_from_mvp: brief.cut_from_mvp,
          success_signals: brief.success_signals, user_answers: userAnswers
        }
      : section.id === "features"
        ? {
            brief: brief.brief, first_win: brief.first_win, audience: brief.audience,
            primary_workflows: brief.primary_workflows, cut_from_mvp: brief.cut_from_mvp,
            user_answers: userAnswers
          }
        : section.id === "requirements"
          ? {
              brief: brief.brief, first_win: brief.first_win,
              cut_from_mvp: brief.cut_from_mvp, user_answers: userAnswers
            }
          : section.id === "flows"
            ? {
                primary_workflows: brief.primary_workflows,
                assumptions: brief.assumptions.slice(0, 6),
                success_signals: brief.success_signals,
                user_answers: userAnswers
              }
            : {
                axes_profile: brief.axes_profile,
                defaults_chosen: compactDefaults,
                cut_from_mvp: brief.cut_from_mvp,
                user_answers: userAnswers
              }
  );
  const context = {
    first_win: accepted.first_win, goals: accepted.goals, non_goals: accepted.non_goals,
    features: accepted.features?.map(({ id, name, goal, done_when }) => ({ id, name, goal, done_when })),
    requirements: accepted.requirements?.map(({ id, title, scope }) => ({ id, title, scope })),
    storage_mode: accepted.storage_mode, tech_stack: accepted.tech_stack?.map(s => s.decision)
  };
  return [
    { role: "system", content: [
      `Write one PlanForge PRD section: ${section.label}. Reply with one complete JSON object whose only top-level keys are: ${section.fields.join(", ")}.`,
      `Write user-facing values in ${cfg.language || "Bahasa Indonesia"} using Latin characters. Keep the exact schema keys and enum values. No markdown or surrounding prose.`,
      "User answers take precedence over defaults. Use the supplied context as input only. Preserve agreed names and scope.",
      `The response budget is ${maxOutputTokens} tokens. Prefer the low end of suggested counts and short entries. Cover the mandatory outcomes and close the object in this response.`
    ].join("\n") },
    { role: "user", content: [
      buildBriefContext(cfg), `Domain: ${domain.label}. Scale: ${scope.label}.`,
      "Discovery decisions: " + JSON.stringify(discovery || {}),
      "Accepted product decisions: " + JSON.stringify(context),
      ...(starter && (section.id === "design" || section.id === "contracts") ? [`Locked starter: ${starter.name}. ${starter.summary}`] : []),
      ...(section.id === "contracts" ? ["Apply relevant domain rules within the requested fields:", ...domain.prdGuidance] : []),
      guidance[section.id], "Return exactly this object shape:", JSON.stringify(schema)
    ].join("\n") }
  ];
}

export function buildStagePrompt(
  stage: PlanStageKey,
  cfg: PlanConfig,
  docs: PlanBundle,
  focus?: TaskChunkFocus | null
): PromptMessage[] {
  const language = cfg.language || "Bahasa Indonesia";
  const domainId = detectDomainPack(cfg.idea, cfg.constraints, cfg.domainPack);
  const domain = getDomainPack(domainId);
  const scope = estimateScopeProfile(domainId, cfg);
  const starter = getStarterBlueprint(cfg.starterId);
  const sys = buildMasterSystemPrompt(cfg);
  const parts: string[] = [buildBriefContext(cfg)];

  if (stage === "clarify") {
    parts.push(
      "=== STAGE 1: 5-AXIS DISCOVERY & BRIEF ===",
      `Detected profile: ${domain.label} (${domain.id}) | Scale: ${scope.label} (${scope.tier === "lean" ? "Ringkas" : scope.label}).`,
      `Write all user-facing values strictly in ${language} (Latin-only).`,
      "1. Evaluate the idea on the 5 Universal Axes (`axes_profile`: runtime_target, state_persistence, concurrency_risk, ux_surface, scale_tier) so technology choices never land in the wrong category.",
      "2. Produce a sharp `brief`, tangible `first_win`, `primary_workflows`, `assumptions`, `cut_from_mvp`, and `success_signals`.",
      "3. CHALLENGER MINDSET: Inspect the raw idea for race conditions (double-booking/stock overlap), floating-point money bugs, weak auth, or clunky UX. Put explicit superior alternatives (Y > X) inside `defaults_chosen` with concrete engineering reasons.",
      "Challenge the user's underlying job rather than merely the requested feature. Use applicable domain methods (e.g. operations research, human factors) to compare simpler workflows and a no-new-feature alternative when useful; treat five-second first value as a stretch hypothesis, not a universal target. Preserve user agency and accessibility; separate observations, assumptions and measurable success.",
      "4. Generate EXACTLY 5 domain-specific product discovery questions (`questions` Q-001..Q-005) — NEVER generic options; every option must reference the user's real business context:",
      "   - Q-001 slot 'persona' (type: text): primary user & current workflow.",
      "   - Q-002 slot 'aha' (type: single): first tangible moment of value.",
      "   - Q-003 slot 'mvp_features' (type: multi): top 3 mandatory MVP capabilities.",
      "   - Q-004 slot 'value_prop' (type: single): decisive advantage over current alternatives.",
      "   - Q-005 slot 'retention' (type: single): recurring trigger bringing users back.",
      "5. Generate `ai_questions` (A-001..A-003, type: 'single' or 'multi' with concrete options + `why`): emit 1-3 crucial architecture/business-rule questions when the app touches transactions, booking/stock conflicts, penalties/payments, or multi-role access (emit 0-1 for lean static sites).",
      "Target JSON schema:\n" + JSON.stringify(COMPACT_SCHEMAS.clarify)
    );
  }

  if (stage === "prd") {
    parts.push(
      "=== STAGE 2: PRODUCT PRD, FLOWS & DESIGN DIRECTION ===",
      `Project scale profile: ${scope.label} (${scope.targetTasksHint}). Output language: ${language}.`,
      "Discovery brief (if `user_answers` exists, treat user answers as the HIGHEST source of truth):\n" +
        JSON.stringify(docs.brief || {}, null, 1),
      "DOMAIN-SPECIFIC RULES:\n- " + domain.prdGuidance.join("\n- "),
      ...(starter ? [`LOCKED STARTER RULES (${starter.name}):\n- ` + starter.lockPromptLines.join("\n- ")] : []),
      "Challenge the user's underlying job rather than merely the requested feature. Use applicable domain methods (e.g. operations research, human factors) to compare simpler workflows and a no-new-feature alternative when useful; treat five-second first value as a stretch hypothesis, not a universal target. Preserve user agency and accessibility; separate observations, assumptions and measurable success.",
      "Focus 100% of this stage on razor-sharp Product Definition, Acceptance Criteria, User Flows, Design Direction, and coherent baseline architecture (deep 7-pillar SOP will be generated in the next dedicated Blueprint stage):",
      `- requirements: ${scope.requirementsRange} items (R-001..), each with 2-4 concrete measurable Given/When/Then acceptance_criteria (never vague prose).`,
      `- non_functional: ${scope.nonFunctionalRange} items (N-001..) with measurable numeric targets (ms, FPS, MB, %, RPS, detik).`,
      `- features: ${scope.featuresRange} core features (F-001..), short consistent 2-4 word names (reused verbatim in Roadmap & Tasks), each with clear goal, 3-5 sharp done_when bullets, and 2-4 sub_features ({ name, description }).`,
      "- flows: 2-4 end-to-end user flows for Sequence Diagrams covering both the happy path and primary failure/conflict handling.",
      `- folder_tree: ${scope.folderTreeRange} key path entries as a clean baseline architecture map.`,
      "- DESIGN DIRECTION WAJIB (include explicitly in `architecture_summary`): visual mood, primary + accent hex color palette, typography pairing, anti-slop guardrails (max 2 Hero CTAs, zero orphan wrap on desktop filter/tab bars, >= 4.5:1 Light & Dark contrast), and mobile/desktop density.",
      "- Include coherent baseline `storage_mode`, Ponytail `tech_stack` (with honest `alternatives_rejected`, zero unused heavy libraries), `data_schema` / `local_storage_schema`, and `api_contracts` so the PRD is immediately self-contained.",
      "Target JSON schema:\n" + JSON.stringify(COMPACT_SCHEMAS.prd)
    );
  }

  if (stage === "blueprint") {
    const sopDepthGuide =
      scope.tier === "lean"
        ? "Scale tier is LEAN: keep all 7 blueprint_sop sections crisp, practical, and concise (3-6 sharp bullets per pillar, zero enterprise bloat)."
        : "Scale tier is STANDARD/DEEP: engineer all 7 blueprint_sop sections with ruthless production depth, exact domain entities/endpoints/status codes, and concrete race-condition defenses.";

    parts.push(
      "=== STAGE 3: PRO-BUILDER TECHNICAL BLUEPRINT & 7-PILLAR SOP ===",
      `Act as Staff Systems Architect & Security/QA Lead. Scale: ${scope.label} | Output language: ${language} (strictly Latin-only).`,
      sopDepthGuide,
      "Discovery Brief:\n" + JSON.stringify(docs.brief || {}, null, 1),
      "Product PRD from Stage 2:\n" + JSON.stringify(docs.prd || {}, null, 1),
      ...(starter ? [`LOCKED STARTER (${starter.name}):\n- ` + starter.lockPromptLines.join("\n- ")] : []),
      "Prefer mechanisms that prevent entire defect classes, not recurring symptom patches; compare a simpler alternative, define ownership, transitions, enforcement, detection and recovery. Preserve authorized contracts.",
      "Extract material implicit invariants and authoritative enforcement points. Map each critical failure scenario to reproducible regression/property or stateful tests; specify bounded/formal verification only where suitable, and record missing evidence rather than claiming proof. For existing systems, use available historical bug evidence; for greenfield, never invent history.",
      "TASK A — HARDEN TECHNICAL CONTRACTS (preserve Design Direction hex palette & typography in `architecture_summary`):",
      "- `storage_mode`: confirm/lock exact persistence strategy consistent with 5 axes (Zero Desync Law).",
      "- `tech_stack`: sharpen domain-specific rationale and include 1-2 honest `alternatives_rejected` per major layer (Ponytail discipline: no unused dependencies).",
      "- `data_schema` (when database/hybrid): every transactional table MUST specify precise column types, PK, FK, UNIQUE, CHECK, indexes, and audit/status columns. Money/prices/penalties MUST use INTEGER/BIGINT minor units (e.g., whole Rupiah), NEVER float/double.",
      "- `local_storage_schema`: concrete keys + realistic sample JSON when local_storage or hybrid.",
      "- `api_contracts` (when database/hybrid): realistic request/response JSON samples + explicit error codes (400, 401, 409 Conflict, 422 Validation) in summary.",
      "- `folder_tree` & `risks`: complete module map and concrete engineering risks.",
      "TASK B — POPULATE ALL 7 PILLARS OF `blueprint_sop` IN CLEAN MARKDOWN (" + language + "):",
      "FORMATTING RULE: Use `###` headings, `-` bullet lists, and `**bold**` ONLY. NEVER use Markdown pipe tables (`|...|`) inside `blueprint_sop` strings.",
      "1. `stack_rationale_md`: Why this exact stack fits the project's 5 axes, real throughput/cost boundaries, and why popular alternatives were intentionally rejected.",
      "2. `database_locks_md`: Machine-enforced data integrity locks (e.g. preventing 2 users from booking the same item/date slot at the same second via atomic transaction / UNIQUE constraint / date-overlap check, non-negative stock CHECK, integer money, migration rules). For stateless/local_storage apps, specify client schema validation, versioned keys, and corrupt-JSON recovery.",
      "3. `state_machine_md`: Lifecycle statuses of core entities (e.g. DRAFT -> MENUNGGU_BAYAR -> DISEWA -> DIKEMBALIKAN / TERLAMBAT / BATAL), valid transition triggers, and forbidden transitions the server/app MUST reject.",
      "4. `ui_states_contract_md`: 5-State UX Contract for core screens (Loading truthful skeleton, Empty informative CTA, Populated clean hierarchy with zero orphan wrap, Error clear message + retry button, Offline / Double-Submit Guard disabling action while submitting). For pure CLI/API, define exit codes, structured error/log format, and idempotency.",
      "5. `pro_builder_sop_md`: 5 Mandatory Project Laws for executor agents: (1) Single Source of Truth, (2) Strict Server/Input Validation, (3) Atomic Transactions & Idempotency, (4) Zero Silent Catch / Swallowed Errors, (5) Ponytail Minimal-Code Discipline (zero unused packages).",
      "6. `conflict_matrix_md`: 3-5 domain-specific hostile/race-condition scenarios (NEVER generic!) formatted as bullets: **Scenario** -> **Danger Impact** -> **Locked Technical Defense** -> **Executable Verification**. Generalize relevant known defects to properties; distinguish planned tests from executed proof.",
      "7. `rollback_plan_md`: Production/migration rollback steps, safe dev seed/reset strategy, and how to revert safely without corrupting user data.",
      "Target JSON schema:\n" + JSON.stringify(COMPACT_SCHEMAS.blueprint)
    );
  }

  if (stage === "roadmap") {
    const prd = docs.prd;
    const featNames = (prd?.features || []).map((f) => f.name);
    const reqIds = (prd?.requirements || []).map((r) => r.id);
    parts.push(
      "=== STAGE 4: CONTRACT-FIRST VERTICAL SLICE ROADMAP ===",
      `Project scale: ${scope.label} (${scope.targetTasksHint}). Output language: ${language}.`,
      "PRD & Technical Blueprint summary:\n" + JSON.stringify(prd || {}, null, 1),
      "OFFICIAL IDS (MUST COPY VERBATIM):",
      `feature_refs = ${JSON.stringify(featNames)}`,
      `requirement_refs = ${JSON.stringify(reqIds)}`,
      `Split MVP delivery into ${scope.milestonesRange} sequential milestones (M-001..) following Contract-First Vertical Slice order:`,
      "- M-001: Project Foundation, Core Data Schema + DB Constraints / State Schema, Shared Type Contracts, & Buildable Base Shell.",
      "- M-002 to M-(N-1): Core Vertical Feature Slices — wire API/Domain Contract + State Machine + 5-State UI + Anti-Conflict Validation end-to-end so `first_win` becomes real working software fast (not dead disconnected mocks).",
      "- Final Milestone: End-to-End Integration, Hostile/Race-Condition Scenarios from `blueprint_sop.conflict_matrix_md`, A11y/Responsive Polish, & Full Automated Verification. Schedule baseline/characterization protection before risky changes; avoid duplicate audit tasks already covered by GILIRAN.",
      "Every feature in `prd.features` and every requirement with scope 'mvp' MUST appear in at least one milestone.",
      "Target JSON schema:\n" + JSON.stringify(COMPACT_SCHEMAS.roadmap)
    );
  }

  if (stage === "tasks") {
    const prd = docs.prd;
    const roadmap = docs.roadmap;
    const featNames = (prd?.features || []).map((f) => f.name);
    const reqIds = (prd?.requirements || []).map((r) => r.id);
    const mIds = (roadmap?.milestones || []).map((m) => m.id);
    const compactPrd = prd
      ? {
          project_name: prd.project_name,
          storage_mode: prd.storage_mode,
          first_win: prd.first_win,
          architecture_summary: prd.architecture_summary,
          requirements: prd.requirements,
          features: prd.features,
          data_schema: prd.data_schema,
          local_storage_schema: prd.local_storage_schema,
          api_contracts: prd.api_contracts,
          folder_tree: prd.folder_tree,
          tech_stack: prd.tech_stack,
          blueprint_sop: prd.blueprint_sop
        }
      : {};

    const scopeLine = focus
      ? `CHUNK FOCUS: generate tasks ONLY for milestone ${focus.milestone_ref} (${focus.title}), features ${JSON.stringify(focus.feature_refs)}, and requirements ${JSON.stringify(focus.requirement_refs)}. Start IDs at ${focus.startId}; existing previous task IDs: ${JSON.stringify(focus.existingIds)}. Keep task count sharp and cohesive (typically 2-5 substantive tasks per milestone).`
      : `Generate a complete task list covering ALL features and ALL 'mvp' requirements. Proportional target: ${scope.targetTasksHint}.`;

    const scaffoldRule =
      !starter && (!focus || focus.isFirst)
        ? "- MANDATORY T-001 SCAFFOLD: No locked Starter is active and the target folder starts EMPTY. Task T-001 MUST have `layer: \"scaffold\"` with title containing 'Inisialisasi scaffold' / 'Setup struktur dasar' that creates `package.json` (with `dev`, `build`, `test` scripts), `.gitignore`, and TypeScript/bundler config before any downstream task runs build/tests."
        : "- If a Starter is locked or this is a later milestone chunk, do NOT duplicate scaffold; build feature deltas directly.";

    parts.push(
      "=== STAGE 5: SURGICAL EXECUTION TASKS (4-KUADRAN & CONTRACT-FIRST) ===",
      `Output language: ${language} (strictly Latin-only).`,
      "PRD + Blueprint SOP Contracts:\n" + JSON.stringify(compactPrd, null, 1),
      "Roadmap:\n" + JSON.stringify(roadmap || {}, null, 1),
      "OFFICIAL REFERENCES (MUST COPY VERBATIM):",
      `feature = ${JSON.stringify(featNames)}`,
      `requirement_refs = ${JSON.stringify(reqIds)}`,
      `milestone_ref = ${JSON.stringify(mIds)}`,
      scopeLine,
      "DOMAIN-SPECIFIC TASK RULES:\n- " + domain.taskGuidance.join("\n- "),
      "TASK EXECUTION CONTRACT (Worker audit_plan + Prinsip 4-Kuadran):",
      scaffoldRule,
      "- KETAT DI KONTRAK & HASIL: Lock exact tables/columns/constraints, endpoint paths/payloads/error codes, state transitions, and measurable acceptance criteria so even smaller executor models cannot drift.",
      "- LUWES DI CARA INTERNAL (Y > X): `files_or_areas` is an initial architectural map aligned with `folder_tree`, NOT a prison for internal helpers. Explicitly empower stronger agents to choose cleaner internal structure or UI craft (pendekatan Y > X) as long as public contracts, acceptance criteria, and verification pass.",
      "For risky edits, include pre-change characterization or a failing regression, then the smallest durable mechanism and risk-relevant proof. For routine tasks stay concise; do not invent test tooling, results or dependencies.",
      "- ANTI-SHALLOW CONTENT STANDARD (CRITICAL):",
      "  * `description` (2-4 concrete sentences): explain the task's functional goal, exact scope boundary, and how it integrates into the system flow.",
      "  * `agent_prompt` (MANDATORY 4-8 dense sentences Surgical Execution Recipe — NEVER shallow 1-2 sentences!): (1) name exact target files/modules and public input/output contracts (exact table/column + constraint from `data_schema`, or endpoint + payload + status codes from `api_contracts`, or component props/state); (2) cite mandatory guards from `blueprint_sop` applicable to this task (atomic anti-double-booking transaction, state-machine transition check, integer money, or full 5-State UI: Loading/Empty/Populated/Error/Double-Submit Guard); (3) explicitly affirm 4-Quadrant freedom (`pendekatan Y > X`) for cleaner internal helpers or UI polish; (4) specify concrete test scenarios (including >=1 negative/boundary/conflict case) to prove via `verification`.",
      "  * `acceptance_criteria` (3-5 sharp testable items): MUST cover >=1 happy path, >=1 negative/boundary/conflict rejection, and >=1 data-type or UI/responsive invariant.",
      "  * `agent_hint`: the deadliest task-specific engineering trap (e.g. double-booking race condition, rental date timezone boundary, float money rounding, desktop filter orphan wrap, silent catch).",
      "- `depends_on` may ONLY reference smaller existing task IDs; balance `priority` (utama/penting/tambahan) and use exact `layer` (`scaffold|ui|data|api|integration|polish|test`).",
      "- MANDATORY UI BEHAVIOR: Every task touching UI files/screens (.tsx/.jsx/.html/.css, components/, pages/, views/, canvas) MUST include a valid `behavior` object (`url` on http://127.0.0.1:PORT/..., `viewport`, `server: { cmd, ready, timeoutSec }`, `checks` with `visible`, `text` + `contains`, `canvasNotBlank` for 3D/chart, `noConsoleError`, `noHorizontalOverflow`). Pure backend/data/scaffold tasks omit `behavior`.",
      "- SAFE VERIFICATION COMMAND: `verification` MUST be a single safe terminal command returning a real exit code (use `npm run build` on T-001 scaffold/final task, and `npm test` or `node --test ...` on intermediate UI/feature tasks since hard gates already run build). FORBIDDEN: manual prose, `|| true`, `; echo ok`, destructive/remote-pipe commands (`curl|sh`, `rm -rf /`), invented npm scripts (`npm run test:e2e`, `npm run test:lighthouse`) unless `package.json` is in `files_or_areas`, and single-quoted shell operators incompatible with Windows cmd.exe.",
      "Target JSON schema:\n" + JSON.stringify(COMPACT_SCHEMAS.tasks)
    );
  }

  return [
    { role: "system", content: sys },
    { role: "user", content: parts.join("\n\n") }
  ];
}

/**
 * Focused, token-efficient surgical repair prompt: sends ONLY the blocker issues
 * plus the exact affected slices instead of dumping 25k tokens of unrelated text.
 */
export function buildRepairPrompt(
  cfg: PlanConfig,
  docs: PlanBundle,
  blockers: HealthIssue[]
): PromptMessage[] {
  const sys = buildMasterSystemPrompt(cfg);
  const featNames = (docs.prd?.features || []).map((f) => f.name);
  const reqIds = (docs.prd?.requirements || []).map((r) => r.id);
  const mIds = (docs.roadmap?.milestones || []).map((m) => m.id);
  const taskIds = (docs.tasks?.tasks || []).map((t) => t.id);

  const affectedIds = new Set(blockers.map((b) => b.targetId).filter(Boolean));
  const focusedTasks =
    affectedIds.size > 0 && affectedIds.size < (docs.tasks?.tasks.length || 0)
      ? (docs.tasks?.tasks || []).filter((t) => affectedIds.has(t.id))
      : docs.tasks?.tasks || [];
  const focusedNfr = (docs.prd?.non_functional || []).filter(
    (nf) => affectedIds.size === 0 || affectedIds.has(nf.id)
  );

  const user = [
    "=== PERBAIKAN BEDAH (SURGICAL REPAIR) ===",
    "Perbaiki HANYA daftar masalah di bawah ini dengan patch minimal yang tepat sasaran. Jangan merusak bagian yang sudah benar dan DILARANG menyelipkan aksara non-Latin/CJK.",
    "MASALAH YANG HARUS DIPERBAIKI:\n" + JSON.stringify(blockers, null, 1),
    "REFERENSI RESMI:",
    `storage_mode = ${JSON.stringify(docs.prd?.storage_mode || "database")}`,
    `features = ${JSON.stringify(featNames)}`,
    `requirement_refs = ${JSON.stringify(reqIds)}`,
    `milestone_refs = ${JSON.stringify(mIds)}`,
    `existing_task_ids = ${JSON.stringify(taskIds)}`,
    "Task terkait:\n" + JSON.stringify(focusedTasks, null, 1),
    "Non-Functional terkait:\n" + JSON.stringify(focusedNfr, null, 1),
    "Data Schema & API Contracts saat ini:\n" +
      JSON.stringify(
        {
          data_schema: docs.prd?.data_schema || [],
          local_storage_schema: docs.prd?.local_storage_schema || [],
          api_contracts: docs.prd?.api_contracts || []
        },
        null,
        1
      ),
    "Balas HANYA objek JSON patches sesuai skema:\n" + JSON.stringify(COMPACT_SCHEMAS.repair)
  ].join("\n\n");

  return [
    { role: "system", content: sys },
    { role: "user", content: user }
  ];
}
