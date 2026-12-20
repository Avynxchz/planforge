import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readGatesConfig } from "../plan-engine/gates-config.ts";
import { defaultGatesConfig, toWorkerGatesJson, buildLeanMcpRulesMarkdown } from "../plan-engine/connect-bundle.ts";
import { buildPrdSectionPrompt, buildStagePrompt } from "../plan-engine/prompts.ts";
import { buildWebChatMegaPrompt, buildWebChatStep2TasksPrompt } from "../plan-engine/webchat-bridge.ts";
import { ADVERSARIAL_REPORT_VALIDATOR_SOURCE, buildWorkerV2SupervisorScript } from "../plan-engine/worker-v2.ts";

test("engineering prompts: preserve hard gates and order final review after watchlist", () => {
  const gates = defaultGatesConfig();
  assert.deepEqual(gates.fullGates.map(g => g.id), ["audit", "fixbug", "visual", "refactor", "perf", "adversarial"]);
  assert.equal(gates.fullEvery, 5);
  assert.equal(gates.limits.fullAtMilestoneEnd, true);
  assert.match(gates.fullGates[0].prompt, /historical defects/);
  assert.match(gates.fullGates[3].prompt, /not a quota/);
  assert.match(gates.fullGates[4].prompt, /100x/);
  const emitted = toWorkerGatesJson(gates) as { reviews: { id: string; enabled: boolean }[]; hard: { id: string; blocking: boolean }[] };
  assert.deepEqual(emitted.reviews.map(g => g.id), ["light", "audit", "fixbug", "visual", "refactor", "perf", "watch", "adversarial"]);
  assert.ok(emitted.hard.find(g => g.id === "build")?.blocking);
  assert.ok(emitted.hard.find(g => g.id === "test")?.blocking);
  assert.match(buildLeanMcpRulesMarkdown({ projectDir: "/tmp/demo", agentKey: "codex" }), /be extreme in ambition/);
  const old = { ...gates, fullGates: gates.fullGates.filter(g => g.id !== "adversarial") };
  assert.ok(!(toWorkerGatesJson(old) as typeof emitted).reviews.some(g => g.id === "adversarial"));
  const imported = readGatesConfig({ hard: [], reviews: [
    { id: "audit", tier: "full", enabled: true, independent: true, prompt: "independent" }
  ] });
  assert.ok(imported);
  assert.equal(readGatesConfig(toWorkerGatesJson(imported))?.fullGates[0].independent, true);
});

test("engineering prompts: scope Range and Depth without changing resumable section keys", () => {
  const cfg = { idea: "rental kamera", language: "Bahasa Indonesia" };
  const product = buildPrdSectionPrompt(cfg, {}, 0, {}, 1024);
  assert.match(product[1].content, /five-second first value/);
  assert.match(product[0].content, /only top-level keys/);
  assert.match(buildStagePrompt("blueprint", cfg, {})[1].content, /implicit invariants/);
  assert.match(buildWebChatMegaPrompt(cfg), /five-second first value/);
  assert.match(buildWebChatStep2TasksPrompt(cfg), /pre-change characterization/);
});

test("adversarial report fails closed for missing, malformed, blocked, unsafe or ambiguous verdicts", () => {
  const validate = vm.runInNewContext(ADVERSARIAL_REPORT_VALIDATOR_SOURCE + `
    proof => reviewErrors({ state: { giliran: { langkah: ["adversarial"] } }, gates: { reviews: [] } },
      "candidate: test\\n" + proof, "test", [{ cmd: "npm test", code: 0, pass: true, out: "exit 0" }]).join(", ")
  `) as (proof: string) => string;
  const good = { status: "PASS", risk: "standard", reviewer: "self", critical: 0, high: 0, missing: [], evidence: ["npm test: exit 0"], findings: [], residual_risks: [] };
  const proof = (overrides: object = {}) => "adversarial: " + JSON.stringify({ ...good, ...overrides });
  assert.match(validate(proof({ evidence: ["npm test: fabricated result"] })), /tidak cocok/);
  assert.equal(validate(proof()), "");
  assert.match(validate(proof({ risk: "deep", reviewer: "independent" })), /BLOCKED/);
  for (const bad of ["audit: {}", "adversarial: {}", "adversarial: not JSON", proof() + "\n" + proof(), proof({ status: "REJECT" }), proof({ status: "BLOCKED" }), proof({ risk: "deep" }), proof({ high: 1 }), proof({ critical: 1 }), proof({ missing: ["runtime"] }), proof({ evidence: [] }), proof({ evidence: [""] })]) {
    assert.notEqual(validate(bad), "", bad);
  }
  // Exhaust the 192 combinations of declared mode, verdict and four evidence/finding flags.
  const eligibleModes = new Set(["standard/self", "standard/independent"]);
  for (const risk of ["standard", "deep"]) {
    for (const reviewer of ["self", "independent"]) {
      for (const status of ["PASS", "REJECT", "BLOCKED"]) {
        for (let flags = 0; flags < 16; flags++) {
          const row = proof({
            risk, reviewer, status,
            high: flags & 1 ? 1 : 0,
            critical: flags & 2 ? 1 : 0,
            missing: flags & 4 ? ["runtime"] : [],
            evidence: flags & 8 ? [] : ["npm test -> exit 0"]
          });
          const expected = status === "PASS" && flags === 0 && eligibleModes.has(`${risk}/${reviewer}`);
          assert.equal(validate(row) === "", expected, row);
        }
      }
    }
  }
  const script = buildWorkerV2SupervisorScript();
  assert.ok(script.includes(ADVERSARIAL_REPORT_VALIDATOR_SOURCE));
});
