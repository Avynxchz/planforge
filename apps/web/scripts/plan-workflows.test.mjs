import { nilaiCheck } from "../../../src/worker/browser/checks.mjs";
// Run after npm run build. Exercise the production routes with isolated SQLite and loopback HTTP.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createClient } from "@libsql/client";
import { buildPlanforgeBundleFiles, defaultGatesConfig } from "../src/lib/plan-engine/connect-bundle.ts";
import { ProjectInstall } from "../src/lib/plan-engine/project-install.ts";
import { getDemoPlanV2 } from "../src/lib/plan-engine/demo.ts";
import { PRD_SECTIONS, readPrdSection } from "../src/lib/plan-engine/prd-sections.ts";
import { buildWebChatRevisionPrompt } from "../src/lib/plan-engine/webchat-bridge.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-workflows-"));
const demo = getDemoPlanV2("pos-fnb");
const config = { idea: "Coffee shop", domainPack: "pos-fnb" };
const answers = [];
let server, origin, baseUrl, calls = 0;
const upstream = createServer(async (req, res) => {
  req.resume();
  calls++;
  const content = await answers.shift()?.();
  res.writeHead(content ? 200 : 400, { "content-type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }] }));
});

async function listen(http) {
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  return "http://127.0.0.1:" + http.address().port;
}

const dbUrl = "file:" + path.join(dir, "plans.db").replaceAll("\\", "/");
before(async () => {
  // Keep Next and its native SQLite handles in a child so Windows can remove the DB after exit.
  server = spawn(process.execPath, ["--input-type=module", "-e", `
    import next from "next";
    import { createServer } from "node:http";
    const app = next({ dev: false });
    await app.prepare();
    const server = createServer(app.getRequestHandler());
    server.listen(0, "127.0.0.1", () => process.send(server.address().port));
    process.on("disconnect", () => process.exit());
  `], {
    stdio: ["ignore", "inherit", "inherit", "ipc"], windowsHide: true,
    env: { ...process.env, HOME: dir, USERPROFILE: dir, NODE_ENV: "production", PLANFORGE_DB_URL: dbUrl, PLANFORGE_ENABLE_LOCAL_CONNECT: "true" }
  });
  const [port] = await Promise.race([
    once(server, "message"), once(server, "exit").then(() => { throw Error("Next exited before startup"); })
  ]);
  origin = "http://127.0.0.1:" + port;
  baseUrl = await listen(upstream);
});

after(async () => {
  upstream.close();
  if (server?.connected) {
    const exited = once(server, "exit");
    server.disconnect();
    await exited;
  }
  await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

function request(route, body, method = body ? "POST" : "GET", guest = "guest_workflows") {
  return fetch(origin + "/api/" + route, {
    method, headers: { "content-type": "application/json", cookie: "pf_guest_id=" + guest },
    body: JSON.stringify(body)
  });
}
async function json(route, body, method, expected = 200) {
  if ((method === "PATCH" || body?.action === "webchat-revise" || body?.action === "restore") && !body.revision) {
    const session = route.split("/").slice(0, 2).join("/");
    body = { ...body, revision: (await json(session)).plan.updatedAt };
  }
  const res = await request(route, body, method);
  const data = await res.json();
  assert.equal(res.status, expected, route + " HTTP " + res.status + " " + (data.error || ""));
  return data;
}
async function plan(docs) {
  const route = "plans/" + (await json("plans", config)).plan.id;
  if (docs) await json(route, docs, "PATCH");
  return route;
}
const revision = data => ({
  action: "webchat-revise", instruction: "Revise project",
  rawText: "<think>ignore</think><<<PLANFORGE_JSON_START>>>" + JSON.stringify(data) + "<<<PLANFORGE_JSON_END>>>"
});

test("Web Chat applies the advertised patch and previously issued feature operations", async () => {
  const route = await plan(demo);
  const prompt = buildWebChatRevisionPrompt({ instruction: "Revise project", bundle: demo });
  const example = JSON.parse(prompt.split("\n").find(line => line.startsWith('{"reply"')));
  await json(route + "/chat", revision(example));
  const saved = (await json(route)).plan;
  assert.notDeepEqual(saved.prd.features, demo.prd.features);
  const id = demo.prd.features[0].id;
  const legacy = { patches: [{ op: "update_feature", payload: { id, summary: "Saved legacy edit" } }] };
  await json(route + "/chat", revision(legacy));
  assert.equal((await json(route)).plan.prd.features.find(f => f.id === id).summary, "Saved legacy edit");
});

test("Web Chat persists a revised PRD, preserves omitted documents, snapshots the original and rejects no-ops", async () => {
  const route = await plan(demo);
  const chat = route + "/chat";
  const doc = { prd: { ...demo.prd, project_name: "Revised", summary: "New summary" } };
  assert.equal((await request(chat, revision(doc), "POST", "guest_otherperson")).status, 404);
  const result = await json(chat, revision(doc));
  assert.equal(result.bundle.prd.summary, "New summary");
  const saved = (await json(route)).plan;
  assert.equal(saved.title, "Revised");
  assert.equal(saved.prd.summary, "New summary");
  assert.deepEqual(saved.tasks, demo.tasks);
  assert.deepEqual(saved.roadmap, demo.roadmap);
  for (const bad of [{}, { reply: "ok" }, { patches: [] }, { prd: {} }, { prd: "invalid" },
    { prd: saved.prd }, { ...doc, patches: [] }, { patches: [{ op: "unknown", payload: {} }] }]) {
    await json(chat, revision(bad), "POST", 422);
  }
  const history = await json(chat);
  assert.equal(history.messages.length, 2);
  assert.equal(history.revisions.length, 1);
  await json(route + "/revisions", { action: "restore", revisionId: history.revisions[0].id });
  assert.deepEqual((await json(route)).plan.prd, demo.prd);
});

async function zip(gates, docs = demo) {
  const res = await request("connect/export", { gates, docs });
  assert.equal(res.status, 200);
  const bytes = Buffer.from(await res.arrayBuffer());
  const files = {};
  for (let i = 0; bytes.readUInt32LE(i) === 0x04034b50;) {
    assert.equal(bytes.readUInt16LE(i + 8), 0);
    const nameEnd = i + 30 + bytes.readUInt16LE(i + 26);
    const name = bytes.toString("utf8", i + 30, nameEnd);
    const start = nameEnd + bytes.readUInt16LE(i + 28);
    i = start + bytes.readUInt32LE(i + 18);
    if (name === "PLANNING-LENGKAP.md" || /^\.planforge\/(gates|plan)\.json$/.test(name)) files[name] = bytes.toString("utf8", start, i);
  }
  return { files, disk: JSON.parse(files[".planforge/gates.json"]) };
}

test("ZIP -> folder -> Studio -> ZIP preserves blocking gates, review order and cadence", async () => {
  const gates = defaultGatesConfig("codex");
  Object.assign(gates.hardChecks.find(h => h.id === "lint"), { cmd: "npm run validate", enabled: true, blocking: true });
  gates.fullEvery = 3;
  gates.fullGates[0].prompt = "Project-specific review";
  gates.watchlist = ["One", "Two"];
  const { files, disk } = await zip(gates);
  const projectDir = path.join(dir, "project");
  fs.mkdirSync(path.join(projectDir, ".planforge"), { recursive: true });
  for (const [name, value] of Object.entries(files)) fs.writeFileSync(path.join(projectDir, name), value);
  const imported = (await json("plans/open-folder", { projectDir })).plan;
  assert.equal(imported.gates.fullGates[0].prompt, gates.fullGates[0].prompt);
  assert.equal(imported.gates.agent, "codex");
  const saved = (await json("plans/" + imported.id)).plan;
  assert.deepEqual(saved.gates, imported.gates);
  for (const input of [saved.gates, disk]) {
    const again = (await zip(input, saved)).disk;
    assert.deepEqual(again.hard, disk.hard);
    assert.deepEqual(again.reviews, disk.reviews);
    assert.deepEqual(again.limits, disk.limits);
  }
  const route = "plans/" + imported.id;
  const edited = structuredClone(saved.tasks);
  edited.tasks[0].title = "Updated in Studio";
  const receipt = await json(route, { tasks: edited }, "PATCH");
  const conflict = await json("plans/open-folder", { projectDir }, "POST", 409);
  assert.equal(conflict.revision, receipt.revision);
  assert.deepEqual((await json(route)).plan.tasks, edited);
  await json("plans/open-folder", { projectDir, replaceId: imported.id, revision: saved.updatedAt }, "POST", 409);
  assert.deepEqual((await json(route)).plan.tasks, edited);
  const reopened = await json("plans/open-folder", { projectDir, replaceId: imported.id, revision: receipt.revision });
  assert.equal(reopened.plan.id, imported.id);
  assert.deepEqual((await json(route)).plan.tasks, saved.tasks);
  fs.writeFileSync(path.join(projectDir, ".planforge/gates.json"), "{");
  await json("plans/open-folder", { projectDir }, "POST", 422);
  assert.deepEqual((await json("plans/" + imported.id)).plan.gates, saved.gates);
});

async function generate(route, fields) {
  const revision = fields.revision ?? (await json(route)).plan.updatedAt;
  return request("plan/generate", {
    provider: "custom", baseUrl, model: "fixture", config, revision, sessionId: route.split("/")[1], ...fields
  });
}

test("a delayed first section cannot roll back two saved PRD sections", { timeout: 30000 }, async () => {
  const route = await plan();
  const first = readPrdSection(0, demo.prd);
  const second = readPrdSection(1, demo.prd);
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const fields = { stage: "prd", prdDraftContext: "same", prdParts: [] };
  answers.push(() => { started.resolve(); return release.promise; }, () => second);
  const delayed = generate(route, fields);
  await started.promise;
  try {
    const newer = await generate(route, { ...fields, prdParts: [first] });
    assert.equal(newer.status, 200);
  } finally {
    release.resolve({ ...first, project_name: "Late" });
  }
  const late = await delayed;
  const draft = { context: "same", parts: [first, second] };
  assert.deepEqual((await json(route)).plan.prdDraft, draft);
  assert.equal(late.status, 409);
  const before = calls;
  assert.equal((await generate(route, fields)).status, 409);
  assert.equal(calls, before);
  await json(route, { prdDraft: { ...draft, parts: [first] } }, "PATCH", 409);
  await json(route, { prdDraft: { ...draft, parts: [{ ...first, summary: "Conflict" }, second] } }, "PATCH", 409);
  assert.deepEqual((await json(route)).plan.prdDraft, draft);
  const db = createClient({ url: dbUrl });
  try {
    const saved = await db.execute({ sql: "select prd_draft_json from plans where id = ?", args: [route.split("/")[1]] });
    assert.deepEqual(JSON.parse(saved.rows[0].prd_draft_json), draft);
  } finally {
    db.close();
  }
  const prdParts = PRD_SECTIONS.map((_, i) => readPrdSection(i, demo.prd));
  assert.equal((await generate(route, { ...fields, prdParts })).status, 200);
  const completed = (await json(route)).plan;
  assert.equal(completed.prdDraft, null);
  assert.equal(completed.prd.project_name, first.project_name);
  await json(route, { prd: null, prdDraft: draft }, "PATCH", 409);
});

test("a context change can start a new checkpoint and invalidates in-flight writes", { timeout: 30000 }, async () => {
  const first = readPrdSection(0, demo.prd);
  const route = await plan({ prdDraft: { context: "old", parts: [first] } });
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  answers.push(() => { started.resolve(); return release.promise; });
  const old = generate(route, { stage: "prd", prdDraftContext: "old", prdParts: [first] });
  await started.promise;
  const next = { context: "new", parts: [{ ...first, summary: "Changed" }] };
  try {
    await json(route, { prdDraft: next }, "PATCH");
  } finally {
    release.resolve(readPrdSection(1, demo.prd));
  }
  assert.equal((await old).status, 409);
  assert.deepEqual((await json(route)).plan.prdDraft, next);
});

test("invalid task indices cannot spend provider calls or replace saved tasks", async () => {
  const route = await plan(demo);
  const before = calls;
  for (const n of [0, 1, 2]) {
    const docs = { ...demo, roadmap: { milestones: demo.roadmap.milestones.slice(0, n) } };
    for (const milestoneIndex of [-1, 0.5, n, n + 100]) {
      const res = await generate(route, { stage: "tasks", milestoneIndex, docs });
      assert.equal(res.status, 400);
    }
  }
  assert.equal(calls, before);
  assert.deepEqual((await json(route)).plan.tasks, demo.tasks);
  answers.push(() => ({ tasks: [demo.tasks.tasks[1]] }));
  assert.equal((await generate(route, { stage: "tasks", milestoneIndex: 1, docs: demo })).status, 200);
  assert.equal(calls, before + 1);
});

test("repair accepts the exact sync issue emitted by health", async () => {
  const docs = { ...demo, tasks: { tasks: demo.tasks.tasks.slice(0, 1) } };
  const { health } = await json("plan/health", { docs });
  const targetIssue = health.blockers.find(b => b.code === "uncovered-feature");
  assert.equal(targetIssue.stage, "sync");
  const input = { provider: "demo", config, docs, targetIssue };
  assert.ok((await json("plan/repair", input)).ok);
  const feature = demo.prd.features.find(f => f.id === targetIssue.targetId);
  const object = demo.tasks.tasks.find(t => t.feature === feature.name);
  assert.ok(object);
  answers.push(() => ({ patches: [{ document: "tasks", collection: "tasks", action: "add", object }] }));
  const repaired = await json("plan/repair", { ...input, provider: "custom", model: "fixture", baseUrl, maxRounds: 1 });
  assert.equal(repaired.summary.aiPatchesApplied, 1);
  assert.ok(!repaired.health.blockers.some(b => b.code === targetIssue.code && b.targetId === targetIssue.targetId));
  await json("plan/repair", { ...input, targetIssue: { ...targetIssue, stage: "typo" } }, "POST", 400);
});

test("Connect and Handoff reject foreign Workers before any installation writes", async () => {
  const projectDir = path.join(dir, "foreign-worker");
  fs.mkdirSync(projectDir);
  const worker = path.join(projectDir, "worker.mjs");
  const agents = path.join(projectDir, "AGENTS.md");
  const original = "// PlanForge Worker Engine v2 Supervisor\n// human customization\n";
  fs.writeFileSync(worker, original);
  fs.writeFileSync(agents, "Existing instructions\n");
  const local = { projectDir, agentKey: "codex", connectMode: "cli-only", docs: demo, includeStarter: true };
  const handoff = { projectDir, targetAgentKey: "claude", targetConnectMode: "cli-only" };
  for (const [route, payload] of [["connect/local", local], ["connect/handoff", handoff]]) {
    const error = await json(route, payload, "POST", 409);
    assert.equal(error.file, "worker.mjs");
    assert.equal(error.code, "ownership_conflict");
    assert.equal(fs.readFileSync(worker, "utf8"), original);
    assert.equal(fs.readFileSync(agents, "utf8"), "Existing instructions\n");
    assert.deepEqual(fs.readdirSync(projectDir).sort(), ["AGENTS.md", "worker.mjs"]);
  }
});

test("production reconnect and handoff preserve human instructions, config, snapshots and Git index", async () => {
  const projectDir = path.join(dir, "preservation");
  const file = name => path.join(projectDir, name);
  const read = name => fs.readFileSync(file(name), "utf8");
  const put = (name, content) => fs.writeFileSync(file(name), content);
  const git = (...args) => execFileSync("git", args, { cwd: projectDir, encoding: "utf8", windowsHide: true });
  const cli = (...args) => execFileSync(process.execPath, ["worker.mjs", "cli", ...args], { cwd: projectDir, encoding: "utf8", windowsHide: true });
  fs.mkdirSync(file(".codex"), { recursive: true });
  const human = "# Local instructions\r\nKeep this line exactly. No trailing newline.";
  const config = 'model = "example"\n[mcp_servers.other]\ncommand = "other"\n';
  put("AGENTS.md", human);
  put("CLAUDE.md", human);
  put(".codex/config.toml", config);
  put(".mcp.json", JSON.stringify({ mcpServers: { other: { command: "example" } } }));
  put("check.cjs", 'console.log("pass")');
  const docs = structuredClone(demo);
  docs.tasks.tasks = docs.tasks.tasks.slice(0, 2).map((task, i) => ({
    ...task, ui: false, behavior: undefined, layer: i ? "data" : "scaffold", verification: "node check.cjs",
    files_or_areas: ["code.js"], depends_on: i ? ["T-001"] : []
  }));
  const local = { projectDir, agentKey: "codex", connectMode: "project-mcp", gates: { ...defaultGatesConfig("codex"), hardChecks: [] }, docs };
  const handoff = { projectDir, fromAgentKey: "codex", targetAgentKey: "claude", targetConnectMode: "project-mcp" };
  await json("connect/local", local);
  assert.ok(read("AGENTS.md").startsWith(human));
  assert.ok(read(".codex/config.toml").startsWith(config));
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "core.autocrlf", "false");
  put("notes.md", "human staged\n");
  git("add", "notes.md");
  put("notes.md", "human unstaged\n");
  cli("next");
  put("code.js", "agent\n");
  const preserved = ["worker.mjs", ".planforge/worker-core.mjs", ".planforge/plan.json", ".planforge/task-snapshots.json",
    ".planforge/state.json", "AGENTS.md", ".codex/config.toml", "code.js", "notes.md"];
  const before = preserved.map(read);
  const result = await json("connect/local", local);
  assert.deepEqual(result.filesWritten, []);
  assert.deepEqual(preserved.map(read), before);
  const first = await json("connect/handoff", handoff);
  assert.doesNotMatch(first.handoffPrompt, /ter-commit/);
  assert.ok(read("CLAUDE.md").startsWith(human));
  assert.deepEqual(JSON.parse(read(".mcp.json")).mcpServers.other, { command: "example" });
  const target = ["CLAUDE.md", ".mcp.json", ".planforge/KICKOFF.txt", ".planforge/RESUME.txt"];
  const firstBytes = target.map(read);
  await json("connect/handoff", handoff);
  assert.deepEqual(target.map(read), firstBytes);
  assert.deepEqual(preserved.map(read), before);
  assert.equal(git("show", ":notes.md"), "human staged\n");
  const done = cli("done", "T-001", "--proof", "node check.cjs passed", "--file", "code.js");
  assert.match(done, /Git: committed/);
  assert.equal(git("show", "--format=", "--name-only", "HEAD"), "code.js\n");
  assert.equal(git("show", ":notes.md"), "human staged\n");
  assert.equal(read("notes.md"), "human unstaged\n");
  const next = await json("connect/handoff", handoff);
  assert.match(next.handoffPrompt, /committed=1/);
  const edited = read("CLAUDE.md").replace("## Aturan Integritas", "Custom ## Aturan Integritas");
  put("CLAUDE.md", edited);
  assert.equal((await json("connect/handoff", handoff, "POST", 409)).file, "CLAUDE.md");
  assert.equal(read("CLAUDE.md"), edited);
  put("worker.mjs", read("worker.mjs") + "\n// customized\n");
  assert.equal((await json("connect/local", local, "POST", 409)).file, "worker.mjs");
  assert.ok(read("worker.mjs").endsWith("// customized\n"));
});

for (const action of ["resume", "handoff"]) {
  test("ordinary " + action + " preserves the installed limits, blocking build and UI proof", async () => {
    const projectDir = fs.mkdtempSync(path.join(dir, action));
    const gates = defaultGatesConfig("codex");
    gates.autoScaleBudget = false;
    Object.assign(gates.limits, { maxCallsPerRun: 1, maxCalls: 3, fullAtMilestoneEnd: true });
    gates.fullEvery = 2;
    gates.hardChecks = [{ id: "build", cmd: "npm run build:release", label: "Release", enabled: true, blocking: true }];
    const bundle = structuredClone(demo);
    bundle.tasks.tasks[3].verification = "npm run build";
    const install = new ProjectInstall(projectDir);
    for (const file of buildPlanforgeBundleFiles({ bundle, gates, packageScripts: ["dev", "build", "build:release"] })) {
      if (file.path.endsWith(".json")) install.document(file.path, file.content);
    }
    install.apply();
    fs.writeFileSync(path.join(projectDir, "package.json"), JSON.stringify({
      scripts: { test: "node tests.cjs", build: "node build.cjs", "build:release": "node release.cjs" }
    }));
    const snapshot = () => ["gates", "plan"].map(name =>
      fs.readFileSync(path.join(projectDir, ".planforge", name + ".json"), "utf8"));
    const before = snapshot();
    const policy = JSON.parse(before[0]);
    assert.equal(policy.limits.maxCallsPerRun, 1);
    assert.equal(policy.limits.maxCalls, 3);
    assert.equal(policy.hard[0].cmd, "npm run build:release");
    assert.equal(policy.hard[0].blocking, true);
    const ui = JSON.parse(before[1]).tasks.tasks[3];
    assert.ok(ui.behavior.server.cmd);
    assert.equal(ui.verification, "npm run build");
    const result = await json("connect/" + action, {
      projectDir, agentKey: "codex", connectMode: "cli-only", targetAgentKey: "claude", targetConnectMode: "cli-only"
    });
    assert.deepEqual(snapshot(), before);
    assert.match(result.recommendations.join(" "), /maxCallsPerRun/);
    const cli = (...args) => execFileSync(process.execPath, ["worker.mjs", "cli", ...args], {
      cwd: projectDir, encoding: "utf8", windowsHide: true
    });
    assert.match(cli("next"), /^TASK T-001:/m);
    const ledger = () => JSON.parse(fs.readFileSync(path.join(projectDir, ".planforge/state.json"), "utf8"));
    const issued = ledger();
    const stopped = await json("connect/" + action, {
      projectDir, agentKey: "codex", connectMode: "cli-only", targetAgentKey: "claude", targetConnectMode: "cli-only"
    });
    assert.equal(stopped.progress.delivery.reasonCode, "budget");
    assert.match(stopped[action + "Prompt"], /maxCallsPerRun/);
    assert.doesNotMatch(stopped[action + "Prompt"], /cli next|next_task/);
    assert.equal((await json("monitor/status", { projectDir })).stoppage.reasonCode, "budget");
    assert.equal(ledger().runId, issued.runId);
    assert.equal(ledger().mcpCalls, 1);
    assert.match(cli("next"), /BERHENTI.*maxCallsPerRun/);
    assert.deepEqual(snapshot(), before);
  });
}

test("Connect, Monitor, Resume and Handoff agree on manual, verified and retired evidence", async () => {
  const projectDir = path.join(dir, "evidence");
  fs.mkdirSync(projectDir);
  const put = (name, body) => fs.writeFileSync(path.join(projectDir, name), body);
  const ledger = () => JSON.parse(fs.readFileSync(path.join(projectDir, ".planforge/state.json"), "utf8"));
  const cli = (...args) => execFileSync(process.execPath, ["worker.mjs", "cli", ...args], {
    cwd: projectDir, encoding: "utf8", windowsHide: true
  });
  const docs = structuredClone(demo);
  docs.tasks.tasks = docs.tasks.tasks.slice(0, 2).map((task, i) => ({
    ...task, id: i ? "T-002" : "T-001", ui: false, behavior: undefined, layer: i ? "data" : "scaffold",
    files_or_areas: ["code.js"], depends_on: i ? ["T-001"] : [], verification: "node check.cjs", status: "selesai"
  }));
  const gates = { ...defaultGatesConfig("codex"), hardChecks: [], fullGates: [] };
  gates.limits.autoCommit = false;
  const local = { projectDir, agentKey: "codex", connectMode: "cli-only", docs, gates };
  const resume = { projectDir, agentKey: "codex", connectMode: "cli-only", optimizeAntiTimeout: false };
  const handoff = { projectDir, targetAgentKey: "claude", targetConnectMode: "cli-only", optimizeAntiTimeout: false };
  const monitor = () => json("monitor/status", { projectDir });
  const fallback = await json("monitor/status", { fallbackTasks: docs.tasks.tasks });
  assert.equal(fallback.source, "session-db");
  assert.equal(fallback.kpi.done, 2);
  assert.equal(fallback.stoppage, undefined);
  put("check.cjs", 'console.log("verified")');
  await json("connect/local", local);
  const initial = await monitor();
  assert.equal(initial.kpi.done, 0);
  assert.equal(initial.tasks[0].planningStatus, "selesai");
  assert.equal((await json("connect/resume", resume)).progress.done, 0);
  assert.match(cli("next"), /T-001/);
  put("code.js", "task\n");
  cli("done", "T-001", "--proof", "node check.cjs -> verified");
  const verified = ledger().tasks["T-001"];
  assert.equal(verified.status, "selesai");
  assert.equal((await monitor()).kpi.done, 1);
  assert.equal((await json("connect/resume", resume)).progress.done, 1);
  await json("connect/resume", { ...resume, retryTaskId: "T-001" }, "POST", 409);
  assert.deepEqual(ledger().tasks["T-001"], verified);
  docs.tasks.tasks[0].acceptance_criteria.push("Verify a new acceptance condition");
  await json("connect/local", local);
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await json("connect/resume", resume);
    assert.equal(result.progress.done, 0);
    assert.equal(result.progress.nextTaskId, "T-001");
    assert.match(result.resumePrompt, /T-001 \(invalidated\)/);
    assert.equal((await json("connect/handoff", handoff)).progress.done, 0);
    assert.equal((await monitor()).tasks[0].evidence, "invalidated");
    assert.equal(ledger().tasks["T-001"].finishedAt, undefined);
    assert.equal(ledger().history.filter(h => h.previous?.finishedAt === verified.finishedAt).length, 1);
    assert.match(cli("status"), /selesai 0/);
  }

  gates.watchlist = [];
  gates.fullGates = [{ id: "audit", label: "Audit", prompt: "Check persistence", enabled: true }];
  await json("connect/local", local);
  for (const id of ["T-001", "T-002"]) cli("done", id, "--proof", "node check.cjs -> verified");
  const turn = ledger().giliran.id;
  // The two task certificates cannot approve the mandatory audit. Compare
  // each surface against the persisted transition, including a fresh read.
  async function compare(reason, pending, opened, accepted, canResume, expected, done = 2) {
    const status = cli("status");
    assert.match(status, expected);
    assert.match(status, new RegExp("GILIRAN diterima: " + accepted));
    if (!canResume) assert.doesNotMatch(status, /ambil lewat next_task/);
    const snapshot = await monitor();
    assert.equal(snapshot.kpi.done, done);
    assert.equal(snapshot.pendingGiliranId, pending);
    assert.equal(snapshot.giliranCount, opened);
    assert.equal(snapshot.delivery.acceptedGiliranCount, accepted);
    assert.equal(snapshot.stoppage.reasonCode, reason);
    assert.equal(snapshot.stoppage.state === "completed", reason === "completed");
    assert.equal(snapshot.stoppage.recommendedTargets.length > 0, canResume);
    assert.match(snapshot.stoppage.headline + " " + snapshot.stoppage.reasonText, expected);
    for (const [action, input] of [["resume", resume], ["handoff", handoff]]) {
      const result = await json("connect/" + action, input, "POST", reason === "verifying" ? 409 : 200);
      assert.equal(result.progress.done, done);
      assert.equal(result.progress.pendingGiliranId, pending);
      assert.equal(result.progress.giliranCount, opened);
      assert.deepEqual(result.progress.delivery, snapshot.delivery);
      const prompt = result[action + "Prompt"];
      assert.match(prompt, expected);
      assert.match(prompt, new RegExp(opened + " GILIRAN dibuka, " + accepted + " diterima"));
      if (canResume) assert.match(prompt, /cli next/);
      else {
        assert.deepEqual(result.actionsApplied, []);
        assert.doesNotMatch(prompt + JSON.stringify(result.tutorialSteps), /cli next|next_task|task berikutnya|Ctrl\+V/);
      }
    }
    assert.deepEqual((await monitor()).delivery, snapshot.delivery);
  }
  const job = ".planforge/verify-job.json";
  const previous = fs.readFileSync(path.join(projectDir, job));
  put(job, JSON.stringify({ jobId: "vj_active", id: turn, isGiliran: true, pid: process.pid, status: "running" }));
  await compare("verifying", turn, 1, 0, false, /verify-status vj_active/);
  assert.match(cli("next"), /vj_active/);
  put(job, previous);
  await compare("review_pending", turn, 1, 0, true, /GILIRAN-1/);
  const pending = await monitor();
  assert.equal(pending.pendingGiliranId, turn);
  assert.notEqual(pending.stoppage.state, "completed");
  const candidate = cli("next").match(/candidate: [0-9a-f]{64}/)?.[0];
  assert.ok(candidate);
  cli("done", turn, "--proof", candidate + '\naudit: {"status":"PASS","evidence":["node check.cjs -> exit 0"]}');
  assert.deepEqual(ledger().history.at(-1).cek, ["T-001=OK", "T-002=OK"]);
  assert.equal((await monitor()).stoppage.state, "completed");
  handoff.targetAgentKey = "cursor";
  await compare("completed", null, 1, 1, false, /Proyek terverifikasi/);
  put("code.js", "changed after review\n");
  assert.notEqual((await monitor()).stoppage.state, "completed");
  cli("status");
  const reopened = ledger().giliran.id;
  const fresh = cli("next").match(/candidate: [0-9a-f]{64}/)[0];
  assert.throws(() => cli("done", reopened, "--proof", fresh + '\naudit: {"status":"REJECT","evidence":[]}'));
  await compare("failed_gate", reopened, 2, 1, true, /REJECT/);
  cli("failed", reopened, "needs owner");
  const halt = ledger();
  await compare("human_halt", reopened, 2, 1, false, /giliran --ulang/);
  assert.deepEqual(ledger(), halt);
  execFileSync(process.execPath, ["worker.mjs", "giliran", "--lewati"], { cwd: projectDir, windowsHide: true });
  assert.notEqual((await monitor()).stoppage.state, "completed");
  await compare("waived", null, 2, 1, false, /dilewati manusia/);
  put("check.cjs", "process.exit(1)");
  assert.throws(() => cli("done", "T-001", "--proof", "node check.cjs -> failed"));
  await compare("failed_gate", null, 2, 1, true, /Verifikasi gagal.*T-001/, 0);
  cli("blocked", "T-001", "needs input");
  const blocked = await monitor();
  assert.equal(blocked.activeTask, null);
  assert.equal(blocked.delivery.retryTaskId, "T-001");
  assert.match(cli("next"), /BERHENTI.*T-001/);
  const recovery = await json("connect/handoff", handoff);
  assert.match(recovery.handoffPrompt, /cli retry T-001/);
  assert.doesNotMatch(recovery.handoffPrompt, /cli next/);
  assert.equal((await json("connect/resume", { ...resume, retryTaskId: "T-001" })).progress.done, 0);
  assert.match(cli("next"), /TASK T-001/);
});

// Phase 02D: observe both the HTTP acknowledgement and a separate read.
test("02D save, reopen, prepare and evaluate the actual Worker ZIP", async () => {
  const docs = structuredClone(demo);
  const checks = [
    { type: "text", selector: "main", equals: "Paid" },
    { type: "text", selector: "main", contains: "Paid" },
    { type: "attr", selector: "#amount", name: "data-id", equals: "012", contains: "12" },
    { type: "text", selector: "aside", matches: " USD " },
    { type: "count", selector: "li", min: 0, max: 2 },
    { type: "url", equals: "https://example.org/paid?" },
    { type: "request", urlContains: "paid/" },
    { type: "count", selector: "button" }
  ];
  docs.tasks.tasks[1].behavior = { url: "https://example.org/paid?", checks };
  const route = await plan(docs);
  const saved = (await json(route)).plan;
  assert.deepEqual(saved.tasks, docs.tasks);
  const prepared = await json("plan/health", { docs: saved });
  const { files } = await zip(undefined, prepared.bundle);
  const exported = JSON.parse(files[".planforge/plan.json"]);
  assert.match(files["PLANNING-LENGKAP.md"], /"equals":\s*"Paid"/);
  const behavior = exported.tasks.tasks.find(t => t.id === "T-002").behavior;
  const results = behavior.checks.slice(0, 2).map(c =>
    ["Paid", "Not Paid"].map(teks => nilaiCheck(c, { ada: true, teks }, {}).pass));
  assert.deepEqual(checks.slice(0, 2).map(c => nilaiCheck(c, { ada: true, teks: "Not Paid" }, {}).pass), [false, true]);
  console.log("02D exported", behavior, results, prepared.fixes);
  assert.deepEqual(results, [[true, false], [true, true]]);
  assert.equal(behavior.url, docs.tasks.tasks[1].behavior.url);
  assert.deepEqual(behavior.checks, [...checks.slice(0,-1), { ...checks.at(-1), min: 1 }]);
});

test("02D unrepresentable checks cannot silently become Worker defaults", async () => {
  for (const extra of [
    { type: "request", urlContains: "/pay", status: 201 },
    { type: "request", urlContains: "/pay", urlMatches: "complete$" },
    { type: "text", selector: "main", matches: "[" },
    { type: "unknown" }
  ]) {
    const docs = structuredClone(demo);
    docs.tasks.tasks[1].behavior = { url: "https://example.org/", checks: [
      { type: "text", selector: "main", equals: "Paid" }, extra
    ] };
    const failed = await json("connect/export", { docs }, "POST", 422);
    assert.match(failed.error, /checks\[1\]/);
  }
});

test("02D Web Chat validates checks before schema defaults and unknown field removal", async () => {
  const route = await plan(demo);
  const tasks = structuredClone(demo.tasks);
  const check = { type: "text", selector: "#root", contains: "Paid", notContains: "Not Paid" };
  tasks.tasks[1].behavior = { url: "https://example.org", checks: [check] };
  const error = await json(route + "/chat", revision({ tasks }), "POST", 422);
  assert.match(error.error, /notContains/);
  assert.deepEqual((await json(route)).plan.tasks, demo.tasks);
  tasks.tasks[1].behavior.checks = [{ type: "textContains", expected: " Paid " }];
  await json(route + "/chat", revision({ tasks }));
  assert.deepEqual((await json(route)).plan.tasks.tasks[1].behavior.checks, [
    { type: "text", selector: "body", contains: " Paid " }
  ]);
});

test("02D explicit obligations survive repair", async () => {
  const docs = structuredClone(demo);
  const t = docs.tasks.tasks[1];
  Object.assign(t, { ui: true, layer: "ui", files_or_areas: ["index.html"] });
  t.depends_on = ["T-001", "T-099"];
  t.verification = "npm run test:e2e";
  t.behavior = { url: "https://example.org/", checks: [
    { type: "text", selector: "main", equals: "Paid" }, { type: "text", selector: "aside", matches: "[" }
  ] };
  const result = await json("plan/repair", { provider: "demo", config, docs });
  const repaired = result.bundle.tasks.tasks[1];
  console.log("02D repair", repaired.depends_on, repaired.verification, repaired.behavior.checks, result.health.score);
  assert.deepEqual(repaired.depends_on, t.depends_on);
  assert.equal(repaired.verification, t.verification);
  assert.deepEqual(repaired.behavior.checks, t.behavior.checks);
  assert.equal(result.health.ready, false);
});

test("02D accepted edit, rejected payload and delayed older edit", async () => {
  const route = await plan(demo);
  const read = async () => (await json(route)).plan;
  const revision = (await read()).updatedAt;
  const delayed = () => request(route, { title: "older", revision }, "PATCH");
  const newer = await json(route, { title: "accepted", revision }, "PATCH");
  assert.ok(newer.ok);
  const accepted = await read();
  assert.equal(accepted.title, "accepted");
  assert.equal(newer.revision, accepted.updatedAt);
  assert.ok(newer.revision > revision);
  assert.equal((await request(route, { title: "foreign", revision: newer.revision }, "PATCH", "guest_otherperson")).status, 404);
  const bad = await json(route, { revision: accepted.updatedAt, title: "rejected", gates: "invalid" }, "PATCH", 400);
  assert.equal(bad.ok, false);
  assert.deepEqual(await read(), accepted);
  const old = await delayed();
  console.log("02D writes", newer.ok, bad.error, old.status, (await read()).title);
  assert.equal(old.status, 409);
  assert.deepEqual(await read(), accepted);
  assert.equal((await request(route, { title: "unversioned" }, "PATCH")).status, 428);
});

test("02D generation cannot replace a newer accepted edit", { timeout: 30000 }, async () => {
  const route = await plan(demo);
  const revision = (await json(route)).plan.updatedAt;
  const started = Promise.withResolvers(), release = Promise.withResolvers();
  answers.push(() => { started.resolve(); return release.promise; });
  const pending = generate(route, { stage: "roadmap", docs: demo, revision });
  try {
    await started.promise;
    await json(route, { title: "edited during generation", revision }, "PATCH");
  } finally { release.resolve(demo.roadmap); }
  const res = await pending;
  const saved = (await json(route)).plan;
  console.log("02D generation", res.status, saved.title);
  assert.equal(res.status, 409);
  assert.equal(saved.title, "edited during generation");
});

test("02D interrupted milestones retain accepted tasks on restart", async () => {
  const docs = { ...demo, tasks: null };
  const route = await plan(docs);
  const read = async () => (await json(route)).plan;
  const chunk = (milestoneIndex, docs) => generate(route, { stage: "tasks", milestoneIndex, docs });
  answers.push(() => ({ tasks: [demo.tasks.tasks[0]] }), () => null);
  assert.equal((await chunk(0, docs)).status, 200);
  const first = await read();
  assert.equal(first.tasks.tasks.length, 1);
  assert.equal(first.status, "tasks:1");
  assert.ok(!(await chunk(1, first)).ok);
  assert.deepEqual(await read(), first);
  const edit = structuredClone(first.tasks);
  edit.tasks[0].title = "accepted first task";
  await json(route, { tasks: edit, revision: first.updatedAt }, "PATCH");
  const edited = await read();
  const before = calls;
  answers.push(() => ({ tasks: [demo.tasks.tasks[1]] }));
  const restart = await chunk(0, edited);
  console.log("02D restart", restart.status, calls - before, (await read()).tasks.tasks[0].title);
  assert.equal(restart.status, 409);
  assert.equal(calls, before);
  assert.deepEqual((await read()).tasks, edit);
  assert.equal((await chunk(1, edited)).status, 200);
  const resumed = await read();
  assert.deepEqual(resumed.tasks.tasks[0], edit.tasks[0]);
  assert.equal(resumed.tasks.tasks.length, 2);
  assert.equal(resumed.status, docs.roadmap.milestones.length === 2 ? "ready" : "tasks:2");
});

test("02D rejected restores cannot publish or prune backups", async () => {
  const route = await plan(demo);
  const { revisionId } = await json(route + "/revisions", { action: "snapshot", note: "original" });
  const { revision } = await json(route, { title: "changed" }, "PATCH");
  const restore = () => request(route + "/revisions", { revisionId, revision, action: "restore" });
  const responses = await Promise.all([restore(), restore()]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const history = await json(route + "/chat");
  assert.equal(history.revisions.length, 2);
  assert.equal(history.messages.length, 1);
  assert.notEqual((await json(route)).plan.title, "changed");
});

test("02D invalid recovery preserves disk bytes, valid retry publishes once", async () => {
  const projectDir = path.join(dir, "retry");
  fs.mkdirSync(projectDir);
  await json("connect/local", { projectDir, docs: demo, connectMode: "cli-only" });
  execFileSync(process.execPath, ["worker.mjs", "cli", "blocked", "T-001", "input"], { cwd: projectDir, windowsHide: true });
  const pf = path.join(projectDir, ".planforge");
  const planPath = path.join(pf, "plan.json");
  const original = fs.readFileSync(planPath);
  const bytes = () => Object.fromEntries([...fs.readdirSync(pf).filter(f => fs.statSync(path.join(pf,f)).isFile()), "../worker.mjs"]
    .map(f => [f, fs.readFileSync(path.join(pf,f))]));
  const state = () => JSON.parse(bytes()["state.json"]);
  const before = state();
  const retry = { projectDir, connectMode: "cli-only", retryTaskId: "T-001" };
  fs.writeFileSync(planPath, "{");
  const invalid = bytes();
  await json("connect/resume", retry, "POST", 409);
  assert.deepEqual(bytes(), invalid);
  fs.writeFileSync(planPath, original);
  await json("connect/resume", retry);
  console.log("02D recovery", before.rev, before.tasks["T-001"].status, state().rev, state().tasks["T-001"].status);
  assert.equal(state().tasks["T-001"].status, "dikerjakan");
  assert.equal(state().rev, before.rev + 1);
});
