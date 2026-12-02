import assert from "node:assert/strict";
import test from "node:test";
import {
  buildWebChatRevisionPrompt,
  WEBCHAT_END_MARKER,
  WEBCHAT_START_MARKER
} from "../plan-engine/webchat-bridge.ts";
import type { PlanBundle } from "../plan-engine/schema.ts";

/* ------------------------------------------------------------------ */
/* buildWebChatRevisionPrompt                                          */
/* ------------------------------------------------------------------ */

function makeDemoBundle(overrides: Partial<PlanBundle> = {}): PlanBundle {
  return {
    brief: {
      project_name: "Test App",
      one_liner: "A test application",
      audience: "developers",
      features_draft: ["auth", "dashboard"],
      design_direction: "modern clean"
    },
    prd: {
      project_name: "Test App",
      one_liner: "A test application",
      storage_mode: "sqlite",
      features: [
        { id: "F-001", name: "Authentication", scope: "Login and registration flow", tasks_est: 3, priority: "must" },
        { id: "F-002", name: "Dashboard", scope: "Main dashboard view", tasks_est: 2, priority: "must" }
      ],
      design_tokens: { primary_color: "#3B82F6", font: "Inter", radius: "8px", spacing: "16px", dark_mode: true }
    },
    roadmap: {
      milestones: [
        { id: "M-001", title: "MVP", features: ["F-001", "F-002"], deadline_days: 14 }
      ]
    },
    tasks: {
      tasks: [
        { id: "T-001", feature: "F-001", title: "Setup auth provider", dev_hours_est: 2, priority: "critical", deps: [] },
        { id: "T-002", feature: "F-001", title: "Build login page", dev_hours_est: 3, priority: "critical", deps: ["T-001"] },
        { id: "T-003", feature: "F-002", title: "Create dashboard layout", dev_hours_est: 2, priority: "high", deps: [] }
      ]
    },
    ...overrides
  } as PlanBundle;
}

test("buildWebChatRevisionPrompt includes markers for JSON extraction", () => {
  const prompt = buildWebChatRevisionPrompt({
    instruction: "Tambahkan fitur notifikasi push",
    bundle: makeDemoBundle()
  });
  assert.ok(prompt.includes(WEBCHAT_START_MARKER), "Should include start marker");
  assert.ok(prompt.includes(WEBCHAT_END_MARKER), "Should include end marker");
});

test("buildWebChatRevisionPrompt includes project title", () => {
  const prompt = buildWebChatRevisionPrompt({
    instruction: "Change database to PostgreSQL",
    bundle: makeDemoBundle()
  });
  assert.ok(prompt.includes("Test App"), "Should include project name");
  assert.ok(prompt.includes("sqlite"), "Should include current storage mode");
});

test("buildWebChatRevisionPrompt includes feature summary", () => {
  const prompt = buildWebChatRevisionPrompt({
    instruction: "Remove the dashboard feature",
    bundle: makeDemoBundle()
  });
  assert.ok(prompt.includes("F-001"), "Should include feature IDs");
  assert.ok(prompt.includes("Authentication"), "Should include feature names");
  assert.ok(prompt.includes("F-002"), "Should include F-002");
});

test("buildWebChatRevisionPrompt includes task summary", () => {
  const prompt = buildWebChatRevisionPrompt({
    instruction: "Split login into social + email",
    bundle: makeDemoBundle()
  });
  assert.ok(prompt.includes("T-001"), "Should include task IDs");
  assert.ok(prompt.includes("T-002"), "Should include T-002");
  assert.ok(prompt.includes("T-003"), "Should include T-003");
});

test("buildWebChatRevisionPrompt includes user instruction verbatim", () => {
  const instruction = "Ganti storage ke PostgreSQL dan tambahkan fitur multi-tenant";
  const prompt = buildWebChatRevisionPrompt({
    instruction,
    bundle: makeDemoBundle()
  });
  assert.ok(prompt.includes(instruction), "User instruction should appear verbatim");
});

test("buildWebChatRevisionPrompt includes JSON format instructions", () => {
  const prompt = buildWebChatRevisionPrompt({
    instruction: "Minor update",
    bundle: makeDemoBundle()
  });
  assert.match(prompt, /patches/i, "Should mention patches format");
  assert.match(prompt, /add_feature|update_feature|remove_feature/i, "Should list patch operations");
});

test("buildWebChatRevisionPrompt handles bundle with no features gracefully", () => {
  const bundle = makeDemoBundle({
    prd: {
      project_name: "Empty Project",
      one_liner: "Nothing yet",
      storage_mode: "database",
      features: []
    } as unknown as PlanBundle["prd"]
  });
  const prompt = buildWebChatRevisionPrompt({
    instruction: "Build from scratch",
    bundle
  });
  assert.ok(prompt.includes("Empty Project"), "Should still include project name");
  assert.ok(!prompt.match(/Fitur saat ini:.*F-/), "Should not list features when empty");
});

test("buildWebChatRevisionPrompt uses brief fallback when prd has no project_name", () => {
  const bundle = makeDemoBundle({
    prd: undefined,
    brief: {
      project_name: "Brief-Only Project",
      one_liner: "From brief",
      audience: "testers"
    } as unknown as PlanBundle["brief"]
  });
  const prompt = buildWebChatRevisionPrompt({
    instruction: "Update",
    bundle
  });
  assert.ok(prompt.includes("Brief-Only Project"), "Should use brief project_name as fallback");
});
