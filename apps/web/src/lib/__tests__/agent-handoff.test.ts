import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { prepareSafeResumeAndHandoffOnDisk } from "../plan-engine/agent-handoff-server.ts";
import {
  buildAgentHandoffPrompt,
  buildBeginnerHandoffTutorial,
  classifyStoppageFromMetrics,
  HANDOFF_AGENT_PRIORITY,
  recommendTargetAgents,
  type ExecutionStoppageSignal
} from "../plan-engine/agent-handoff.ts";
import type { WorkerProcessStatus } from "../plan-engine/monitor-helpers.ts";

test("Worker v2 resume and retry preserve review cadence, milestone policy and pending work", async (t) => {
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-resume-"));
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));
  const dir = path.join(projectDir, ".planforge");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "worker-core.mjs"), "");
  const tasks = Array.from({ length: 40 }, (_, i) => ({ id: "T-" + String(i + 1).padStart(3, "0") }));
  fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify({ tasks: { tasks } }));
  const state = JSON.stringify({ giliran: { id: "GILIRAN-1" }, sinceFull: 1 });
  const stateFile = path.join(dir, "state.json");
  fs.writeFileSync(stateFile, state);
  const gatesFile = path.join(dir, "gates.json");
  // At 40 tasks the budget exceeds the minimum and distinguishes all three intervals.
  const policies = [
    { fullEvery: 1, fullAtMilestoneEnd: true, perRun: 260 },
    { fullEvery: 2, fullAtMilestoneEnd: false, perRun: 200 },
    { fullEvery: 10, fullAtMilestoneEnd: true, perRun: 160 }
  ];
  for (const { fullEvery, fullAtMilestoneEnd, perRun } of policies) {
    const limits = { fullEvery, fullAtMilestoneEnd, maxCalls: 1 };
    fs.writeFileSync(gatesFile, JSON.stringify({ fullEvery, limits }));
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await prepareSafeResumeAndHandoffOnDisk({ projectDir, optimizeAntiTimeout: true });
      assert.ok(result.ok);
      assert.equal(result.progress.pendingGiliranId, "GILIRAN-1");
      assert.equal(fs.readFileSync(stateFile, "utf8"), state);
      const saved = JSON.parse(fs.readFileSync(gatesFile, "utf8"));
      assert.equal(saved.limits.maxCallsPerRun, perRun);
      assert.equal(saved.limits.maxCalls, 1);
      assert.match(result.recommendations.join(" "), new RegExp("maxCalls 1 -> " + perRun * 2));
      assert.equal(saved.limits.fullAtMilestoneEnd, fullAtMilestoneEnd);
      assert.equal(saved.limits.fullEvery, fullEvery);
      assert.equal(saved.fullEvery, fullEvery);
    }
  }
  // Verify the actual scheduler, which reads limits.fullEvery, including old top-level-only files.
  const worker = new URL("../../../../../src/worker/", import.meta.url);
  const { loadCtx } = await import(new URL("ledger/state.mjs", worker).href);
  const { shouldRunFull } = await import(new URL("workflow/full-review.mjs", worker).href);
  for (const input of [
    { fullEvery: 1 },
    { fullEvery: 1, limits: { maxCallsPerRun: 500, maxCalls: 1000 } },
    { fullEvery: 10, limits: { fullEvery: 1, fullAtMilestoneEnd: false } }
  ]) {
    fs.writeFileSync(gatesFile, JSON.stringify(input));
    assert.ok((await prepareSafeResumeAndHandoffOnDisk({ projectDir })).ok);
    const ctx = loadCtx(projectDir);
    assert.equal(ctx.gates.fullEvery, 1);
    assert.equal(ctx.gates.limits.fullEvery, 1);
    assert.equal(ctx.gates.limits.maxCallsPerRun, input.limits?.maxCallsPerRun ?? 260);
    assert.equal(ctx.gates.limits.maxCalls, input.limits?.maxCalls ?? 520);
    assert.equal(shouldRunFull(ctx, tasks[0]), true);
    assert.equal(fs.readFileSync(stateFile, "utf8"), state);
  }
});

/* ------------------------------------------------------------------ */
/* recommendTargetAgents                                               */
/* ------------------------------------------------------------------ */

test("recommendTargetAgents excludes the current agent from the list", () => {
  const targets = recommendTargetAgents("opencode");
  assert.ok(!targets.includes("opencode"), "Current agent should be excluded");
  assert.ok(targets.length >= 3, `Expected at least 3 alternatives, got ${targets.length}`);
  assert.ok(targets.includes("agy"), "Should include agy as first-class target");
});

test("recommendTargetAgents returns a valid list for unknown agent key", () => {
  const targets = recommendTargetAgents("some-unknown-agent");
  assert.ok(targets.length > 0, "Should still return alternatives for unknown agent");
  assert.ok(!targets.includes("some-unknown-agent"), "Unknown agent should be excluded");
});

test("recommendTargetAgents has no duplicates", () => {
  for (const key of HANDOFF_AGENT_PRIORITY) {
    const targets = recommendTargetAgents(key);
    const unique = new Set(targets);
    assert.equal(targets.length, unique.size, `Duplicates found for key=${key}`);
  }
});

/* ------------------------------------------------------------------ */
/* classifyStoppageFromMetrics                                         */
/* ------------------------------------------------------------------ */

function makeBaseParams(overrides: Partial<Parameters<typeof classifyStoppageFromMetrics>[0]> = {}) {
  return {
    workerProcess: { state: "running", pid: 1234, workerInstalled: true, mcpConfigPresent: true, ageMinutes: 2 } as WorkerProcessStatus,
    done: 3,
    inProgress: 1,
    failed: 0,
    total: 10,
    calls: 15,
    consecFails: 0,
    pendingGiliranId: null,
    idleMinutes: null,
    lastActivityAt: new Date().toISOString(),
    rateLimitEvidence: null,
    detectedAgentKey: "opencode",
    hasActiveVerifyJob: false,
    ...overrides
  };
}

test("classifyStoppageFromMetrics: completed state when all tasks done", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({ done: 10, total: 10, inProgress: 0, failed: 0 }));
  assert.equal(signal.state, "completed");
  assert.equal(signal.reasonCode, "completed");
  assert.equal(signal.remainingTasks, 0);
  assert.equal(signal.doneTasks, 10);
});

test("pending, halted or running verification prevents a completed handoff", () => {
  for (const extra of [{ pendingGiliranId: "GILIRAN-2" }, { reviewBlocked: true }, { hasActiveVerifyJob: true }]) {
    const signal = classifyStoppageFromMetrics(makeBaseParams({ done: 10, total: 10, inProgress: 0, ...extra }));
    assert.notEqual(signal.state, "completed");
    if (extra.pendingGiliranId) assert.equal(signal.pendingGiliranId, extra.pendingGiliranId);
  }
});

test("classifyStoppageFromMetrics: not_started when nothing has been done", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({ done: 0, inProgress: 0, failed: 0, calls: 0, pendingGiliranId: null }));
  assert.equal(signal.state, "not_started");
  assert.equal(signal.reasonCode, "not_started");
  assert.equal(signal.remainingTasks, 10);
});

test("classifyStoppageFromMetrics: rate_limit detected from evidence", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({ rateLimitEvidence: "rate limit exceeded (429)" }));
  assert.equal(signal.state, "likely_stopped");
  assert.equal(signal.reasonCode, "rate_limit");
  assert.equal(signal.rateLimitDetected, true);
  assert.equal(signal.rateLimitEvidence, "rate limit exceeded (429)");
});

test("classifyStoppageFromMetrics: failed_gate when tasks have failed", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({ failed: 2, rateLimitEvidence: null }));
  assert.equal(signal.state, "likely_stopped");
  assert.equal(signal.reasonCode, "failed_gate");
});

test("classifyStoppageFromMetrics: failed_gate from consecFails", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({ consecFails: 3, rateLimitEvidence: null }));
  assert.equal(signal.state, "likely_stopped");
  assert.equal(signal.reasonCode, "failed_gate");
});

test("classifyStoppageFromMetrics: idle_timeout after 5+ minutes", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({ idleMinutes: 10, rateLimitEvidence: null }));
  assert.equal(signal.state, "likely_stopped");
  assert.equal(signal.reasonCode, "idle_timeout");
  assert.equal(signal.idleMinutes, 10);
});

test("classifyStoppageFromMetrics: worker_stopped when process standby", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({
    workerProcess: { state: "standby", pid: null, workerInstalled: true, mcpConfigPresent: true, ageMinutes: null } as WorkerProcessStatus,
    idleMinutes: null,
    rateLimitEvidence: null
  }));
  assert.equal(signal.state, "likely_stopped");
  assert.equal(signal.reasonCode, "worker_stopped");
});

test("classifyStoppageFromMetrics: active when worker is running normally", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({ idleMinutes: 2 }));
  assert.equal(signal.state, "active");
  assert.equal(signal.reasonCode, "none");
  assert.equal(signal.rateLimitDetected, false);
});

test("classifyStoppageFromMetrics: rate_limit takes priority over idle_timeout", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({ idleMinutes: 15, rateLimitEvidence: "quota exceeded" }));
  assert.equal(signal.reasonCode, "rate_limit", "Rate limit should take precedence over idle");
});

test("classifyStoppageFromMetrics: recommendedTargets never includes current agent", () => {
  const signal = classifyStoppageFromMetrics(makeBaseParams({ detectedAgentKey: "cursor" }));
  assert.ok(!signal.recommendedTargets.includes("cursor"), "Should not recommend the current agent");
  assert.ok(signal.recommendedTargets.length > 0, "Should have at least 1 recommended target");
});

/* ------------------------------------------------------------------ */
/* buildAgentHandoffPrompt                                             */
/* ------------------------------------------------------------------ */

test("buildAgentHandoffPrompt for cli-only mode includes terminal instructions", () => {
  const prompt = buildAgentHandoffPrompt({
    projectDir: "D:\\PROJECTS\\my-app",
    fromAgentKey: "opencode",
    targetAgentKey: "cursor",
    connectMode: "cli-only",
    doneTasks: 5,
    totalTasks: 12,
    lastTask: "T-005",
    nextTaskId: "T-006",
    nextTaskTitle: "Implement auth"
  });
  assert.match(prompt, /cli status/i, "Should include CLI status check");
  assert.match(prompt, /cli next/i, "Should include CLI next command");
  assert.ok(prompt.includes("5/12"), "Should include task progress");
  assert.ok(prompt.includes("D:/PROJECTS/my-app"), "Should normalize directory path");
});

test("buildAgentHandoffPrompt for global-mcp mode includes MCP instructions", () => {
  const prompt = buildAgentHandoffPrompt({
    projectDir: "D:\\PROJECTS\\my-app",
    targetAgentKey: "agy",
    connectMode: "global-mcp",
    doneTasks: 3,
    totalTasks: 8
  });
  assert.match(prompt, /plan_status/i, "Should mention plan_status MCP call");
  assert.match(prompt, /next_task/i, "Should mention next_task MCP call");
  assert.match(prompt, /planforge/i, "Should mention the global MCP server name");
});

test("buildAgentHandoffPrompt for project-mcp mode includes connector name", () => {
  const prompt = buildAgentHandoffPrompt({
    projectDir: "D:\\PROJECTS\\my-app",
    targetAgentKey: "claude",
    connectMode: "project-mcp",
    doneTasks: 7,
    totalTasks: 10
  });
  assert.match(prompt, /plan_status/i, "Should mention plan_status");
  assert.ok(prompt.includes("7/10"), "Should include task progress");
});

test("buildAgentHandoffPrompt handles giliran info", () => {
  const prompt = buildAgentHandoffPrompt({
    projectDir: "/home/user/project",
    targetAgentKey: "opencode",
    connectMode: "global-mcp",
    doneTasks: 4,
    totalTasks: 10,
    giliranCount: 2,
    pendingGiliranId: "G-003",
    nextTaskId: "T-005"
  });
  assert.ok(prompt.includes("G-003"), "Should mention pending giliran");
  assert.ok(prompt.includes("2 GILIRAN"), "Should mention giliran count");
});

/* ------------------------------------------------------------------ */
/* buildBeginnerHandoffTutorial                                        */
/* ------------------------------------------------------------------ */

test("buildBeginnerHandoffTutorial returns exactly 4 steps", () => {
  const steps = buildBeginnerHandoffTutorial({
    projectDir: "D:\\PROJECTS\\my-app",
    fromAgentKey: "opencode",
    targetAgentKey: "cursor",
    connectMode: "global-mcp",
    doneTasks: 5,
    totalTasks: 12,
    nextLabel: "T-006",
    needsIdeReload: false
  });
  assert.equal(steps.length, 4, "Tutorial should have exactly 4 steps");
  assert.equal(steps[0].step, 1);
  assert.equal(steps[0].done, true, "Step 1 should be pre-marked as done");
  assert.ok(steps[3].detail.includes("Ctrl+V"), "Step 4 should mention paste shortcut");
});

test("buildBeginnerHandoffTutorial cli-only mode skips MCP setup", () => {
  const steps = buildBeginnerHandoffTutorial({
    projectDir: "/home/user/project",
    fromAgentKey: "cursor",
    targetAgentKey: "opencode",
    connectMode: "cli-only",
    doneTasks: 2,
    totalTasks: 8,
    nextLabel: "T-003",
    needsIdeReload: false
  });
  assert.ok(steps[2].title.includes("Tanpa"), "CLI mode step 3 should indicate no MCP needed");
  assert.ok(steps[2].detail.includes("terminal"), "CLI mode should mention terminal");
});

test("buildBeginnerHandoffTutorial global-mcp with auto-install", () => {
  const steps = buildBeginnerHandoffTutorial({
    projectDir: "/home/user/project",
    targetAgentKey: "agy",
    connectMode: "global-mcp",
    doneTasks: 0,
    totalTasks: 5,
    nextLabel: "T-001",
    needsIdeReload: true,
    globalAutoInstalled: true
  });
  assert.ok(steps[2].title.includes("Reload"), "Global auto-install should mention Reload");
});
