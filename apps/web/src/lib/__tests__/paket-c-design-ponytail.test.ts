import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLeanMcpRulesMarkdown,
  buildPlanforgeBundleFiles,
  defaultGatesConfig,
  toWorkerGatesJson
} from "../plan-engine/connect-bundle.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import {
  buildProjectDesignMarkdown,
  CURATED_DESIGN_REFERENCES
} from "../plan-engine/design-system.ts";
import { buildMasterSystemPrompt } from "../plan-engine/prompts.ts";

test("paket C: generates zero-conflict .planforge/DESIGN.md with anti-slop, Ponytail, PRD color hints, and clean direct reference links", () => {
  const demo = structuredClone(getDemoPlanV2("pos-fnb"));
  demo.prd!.architecture_summary =
    "Arsitektur lokal cepat. Design direction: warm craft editorial #0B1021, #00F2FF, #FFFFFF dengan kontras tinggi.";

  const md = buildProjectDesignMarkdown({
    bundle: demo,
    domainPack: "pos-fnb",
    starterId: "monorepo-fnb"
  });

  assert.match(md, /^# DESIGN\.md —/m);
  assert.match(md, /#0B1021/i);
  assert.match(md, /maksimal 2 tombol aksi utama di Hero/i);
  assert.match(md, /Zero Orphan Wrap/i);
  assert.match(md, /kontras >= 4\.5:1/i);
  assert.match(md, /Ponytail/i);
  assert.match(md, /package\.json/i);
  assert.match(md, /Cloudflare\/login/i);
  assert.doesNotMatch(md, /l\.threads\.com/i, "Reference links must be clean direct domains without Threads redirects");

  for (const group of CURATED_DESIGN_REFERENCES) {
    for (const site of group.sites) {
      assert.match(site.url, /^https:\/\//);
      assert.doesNotMatch(site.url, /threads\.com/i);
    }
  }
});

test("paket C: Worker v2 cadence defaults to fullEvery=5 (supports 5-10 without clamping), includes visual redline + Ponytail refactor gates, and bundles DESIGN.md", () => {
  const gates = defaultGatesConfig("agy");
  assert.equal(gates.fullEvery, 5);
  assert.equal(gates.limits.fullAtMilestoneEnd, true);
  const defaults = toWorkerGatesJson(gates) as { limits: { fullAtMilestoneEnd: boolean } };
  assert.equal(defaults.limits.fullAtMilestoneEnd, true);

  const visualGate = gates.fullGates.find((g) => g.id === "visual");
  assert.ok(visualGate && visualGate.enabled, "Visual Polish & Anti-Slop Redline full gate must be enabled");
  assert.match(visualGate.prompt, /orphan wrap/i);
  assert.match(visualGate.prompt, /DESIGN\.md/i);

  const refactorGate = gates.fullGates.find((g) => g.id === "refactor");
  assert.ok(refactorGate && /package\.json/i.test(refactorGate.prompt) && /Ponytail/i.test(refactorGate.prompt));

  // Verify user setting fullEvery=10 is preserved on Worker v2 Async (NOT clamped down to 1 or 4!)
  const gates10 = { ...gates, fullEvery: 10, limits: { ...gates.limits, fullAtMilestoneEnd: false } };
  const emitted10 = toWorkerGatesJson(gates10, {
    taskCount: 20,
    maxSafeFullEvery: 5,
    enableTsc: true,
    twoTierHardGates: true
  }) as { limits: { fullEvery: number; fullAtMilestoneEnd: boolean } };
  assert.equal(emitted10.limits.fullEvery, 10);
  assert.equal(emitted10.limits.fullAtMilestoneEnd, false);

  // Verify buildPlanforgeBundleFiles emits .planforge/DESIGN.md and lean AGENTS.md embeds Ponytail + DESIGN.md
  const demo = getDemoPlanV2("game-3d");
  const files = buildPlanforgeBundleFiles({
    bundle: demo,
    gates: gates10,
    domainPack: "game-3d",
    starterId: "static-3d-web",
    projectDir: "D:\\PROJECTS\\nexora-demo",
    agentKey: "agy"
  });
  const designFile = files.find((f) => f.path === ".planforge/DESIGN.md");
  assert.ok(designFile && designFile.content.includes("DESIGN.md"));
  const emittedGates = JSON.parse(files.find((f) => f.path === ".planforge/gates.json")!.content) as {
    limits: { fullEvery: number; fullAtMilestoneEnd: boolean };
  };
  assert.equal(emittedGates.limits.fullEvery, 10);
  assert.equal(emittedGates.limits.fullAtMilestoneEnd, false);

  const agentsMd = buildLeanMcpRulesMarkdown({
    projectDir: "D:\\PROJECTS\\nexora-demo",
    agentKey: "agy",
    projectName: "Nexora Demo"
  });
  assert.match(agentsMd, /DESIGN\.md/);
  assert.match(agentsMd, /Ponytail/i);
  assert.match(agentsMd, /package\.json/);

  const sysPrompt = buildMasterSystemPrompt({
    idea: "Landing page agensi desain modern",
    language: "Bahasa Indonesia",
    domainPack: "landing-static"
  });
  assert.match(sysPrompt, /Ponytail/i);
  assert.match(sysPrompt, /orphan wrap/i);
});
