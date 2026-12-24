import { updateActiveProjectPointer } from "../plan-engine/global-mcp.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import {
  CONNECT_AGENTS, buildLeanMcpRulesMarkdown, buildProjectMcpConfigFile, buildZeroMcpCliKickoffPrompt
} from "../plan-engine/connect-bundle.ts";
import { ProjectConflict, ProjectInstall } from "../plan-engine/project-install.ts";
import { buildWorkerV2SupervisorScript } from "../plan-engine/worker-v2.ts";
import { buildMonitorActivityLog, gitSummary } from "../plan-engine/monitor-helpers.ts";

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pf-install-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const file = (name: string) => path.join(root, name);
  const put = (name: string, body: string) => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(file(name), body);
  };
  const read = (name: string) => fs.readFileSync(file(name), "utf8");
  const install = (key: string, mode: "cli-only" | "project-mcp" = "cli-only") => {
    const plan = new ProjectInstall(root);
    plan.worker();
    plan.agent(key, mode, "Demo", buildZeroMcpCliKickoffPrompt(root, CONNECT_AGENTS[key].rules));
    return plan.apply();
  };
  return { root, file, put, read, install };
}

test("every agent retains human text on either side of exactly one updatable rules block", t => {
  const { put, read, install, root } = fixture(t);
  const original = "# Team rules\r\nReview local changes. PlanForge is used here.";
  for (const [key, { rules }] of Object.entries(CONNECT_AGENTS)) {
    // Several agents share AGENTS.md. Reuse the same file across those switches.
    if (!fs.existsSync(path.join(root, rules))) put(rules, original);
    install(key);
    assert.ok(read(rules).startsWith(original));
    if (!read(rules).endsWith("Human footer")) put(rules, read(rules) + "Human footer");
    install(key, "project-mcp");
    const after = read(rules);
    assert.ok(after.startsWith(original) && after.endsWith("Human footer"));
    assert.equal(after.split("<!-- planforge:begin -->").length, 2);
    assert.deepEqual(install(key, "project-mcp"), []);
    assert.equal(read(rules), after);
  }
});

test("known legacy core and exact rules upgrade, customized Worker or instructions conflict before writes", t => {
  const { root, put, read, install } = fixture(t);
  const legacy = buildLeanMcpRulesMarkdown({ projectDir: root, agentKey: "codex", projectName: "Demo", connectMode: "cli-only" }, true);
  put("worker.mjs", fs.readFileSync("../../worker.mjs", "utf8"));
  put("AGENTS.md", legacy);
  install("codex");
  assert.equal(read("worker.mjs"), buildWorkerV2SupervisorScript());
  assert.equal(read("AGENTS.md").split("# Aturan Eksekusi PlanForge").length, 2);
  assert.deepEqual(install("codex"), []);
  for (const f of ["worker.mjs", ".planforge/worker-core.mjs", "AGENTS.md"]) {
    const generated = read(f);
    const custom = generated.replace("PlanForge", "PlanForge with edits");
    assert.notEqual(custom, generated);
    put(f, custom);
    assert.throws(() => install("codex", "project-mcp"), ProjectConflict);
    assert.equal(read(f), custom);
    assert.equal(fs.existsSync(path.join(root, ".codex/config.toml")), false);
    put(f, generated);
  }
});

test("linked targets, malformed or colliding config, customized generated docs fail closed", t => {
  const { root, file, put, read, install } = fixture(t);
  put("human", "private");
  fs.linkSync(file("human"), file("AGENTS.md"));
  assert.throws(() => install("codex"), ProjectConflict);
  assert.equal(read("human"), "private");
  fs.unlinkSync(file("AGENTS.md"));
  fs.mkdirSync(file("other"));
  fs.symlinkSync(file("other"), file(".github"), "junction");
  assert.throws(() => install("vscode"), ProjectConflict);
  assert.deepEqual(fs.readdirSync(file("other")), []);
  const target = buildProjectMcpConfigFile({ projectDir: root, agentKey: "claude" })!;
  for (const content of ["{", '{"mcpServers":[]}', JSON.stringify({ mcpServers: { [target.serverName]: { command: "custom" } } })]) {
    put(".mcp.json", content);
    assert.throws(() => install("claude", "project-mcp"), ProjectConflict);
    assert.equal(read(".mcp.json"), content);
    assert.equal(fs.existsSync(file("worker.mjs")), false);
  }
  const plan = new ProjectInstall(root);
  plan.document(".planforge/SOP.md", "generated");
  plan.apply();
  put(".planforge/SOP.md", "customized");
  assert.throws(() => new ProjectInstall(root).document(".planforge/SOP.md", "next"), ProjectConflict);
  assert.equal(read(".planforge/SOP.md"), "customized");
});

test("a historical log or stale SHA cannot override a failed delivery", () => {
  const state = { tasks: { "T-001": { status: "selesai", commit: "123abcd", git: { status: "failed" as const } } } };
  assert.equal(gitSummary(state), "Git (task): failed=1");
  assert.equal(buildMonitorActivityLog(state, {}, "[10:00:00] commit T-001: [main 123abcd] old")[0].commit, undefined);
});

test("the global active-project pointer rejects foreign and linked data and is idempotent", t => {
  const { root, file, read, put } = fixture(t);
  const pointer = ".planforge/active-project.json";
  put("draft", "human\n");
  fs.mkdirSync(file(".planforge"));
  fs.linkSync(file("draft"), file(pointer));
  assert.throws(() => updateActiveProjectPointer(root, root), ProjectConflict);
  assert.equal(read("draft"), "human\n");
  fs.unlinkSync(file(pointer));
  put(pointer, '{"custom":true}');
  assert.throws(() => updateActiveProjectPointer(root, root), ProjectConflict);
  assert.equal(read(pointer), '{"custom":true}');
  fs.unlinkSync(file(pointer));
  updateActiveProjectPointer(root, root);
  const first = read(pointer);
  updateActiveProjectPointer(root, root);
  assert.equal(read(pointer), first);
  updateActiveProjectPointer(file("other"), root);
  assert.equal(JSON.parse(read(pointer)).projectDir, file("other").replaceAll("\\", "/"));
});

test("incomplete sections and sealed Codex tables stay byte-for-byte intact", t => {
  const { put, read, install } = fixture(t);
  for (const original of [
    '[mcp_servers.other\ncommand = "broken"',
    'mcp_servers = { other = { command = "other" } }',
    '"mcp_servers" = {}',
    "'mcp_servers' = {}"
  ]) {
    put(".codex/config.toml", original);
    assert.throws(() => install("codex", "project-mcp"), ProjectConflict);
    assert.equal(read(".codex/config.toml"), original);
  }
});

test("portable and local legacy kickoff text supports agent changes without discarding human additions", t => {
  const { root, put, read, install } = fixture(t);
  put("AGENTS.md", buildLeanMcpRulesMarkdown({ projectDir: ".", agentKey: "codex", projectName: "Demo", connectMode: "cli-only" }, true));
  put(".planforge/KICKOFF.txt", buildZeroMcpCliKickoffPrompt(".", "AGENTS.md") + "\n");
  install("codex");
  assert.match(read("AGENTS.md"), /<!-- planforge:begin -->/);
  fs.unlinkSync(path.join(root, ".planforge/installation.json"));
  install("claude");
  assert.match(read(".planforge/KICKOFF.txt"), /CLAUDE.md/);
  const custom = read(".planforge/KICKOFF.txt") + "Human instructions";
  put(".planforge/KICKOFF.txt", custom);
  assert.throws(() => install("codex"), ProjectConflict);
  assert.equal(read(".planforge/KICKOFF.txt"), custom);
});
