import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { promisify } from "node:util";
import { buildPlanforgeBundleFiles, defaultGatesConfig } from "../plan-engine/connect-bundle.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import { ProjectInstall } from "../plan-engine/project-install.ts";
import { prepareSafeResumeAndHandoffOnDisk } from "../plan-engine/agent-handoff-server.ts";
import { resolveWorkerCallMetrics } from "../plan-engine/monitor-helpers.ts";

function project(t: TestContext, server = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pf-recovery-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const bundle = getDemoPlanV2("pos-fnb");
  bundle.tasks!.tasks = bundle.tasks!.tasks.slice(0, 4).map((task, i) => ({
    ...task, depends_on: [], ui: server && i === 3,
    behavior: server && i === 3 ? task.behavior : undefined,
    verification: i === 3 ? "npm run build" : "node check.cjs"
  }));
  const gates = defaultGatesConfig("codex");
  gates.autoScaleBudget = false;
  gates.limits.maxCallsPerRun = 1;
  gates.limits.maxCalls = 5;
  gates.limits.autoCommit = false;
  gates.hardChecks = [];
  gates.fullGates = [];
  gates.watchlist = [];
  const install = new ProjectInstall(root);
  install.worker();
  for (const f of buildPlanforgeBundleFiles({ bundle, gates, hasExistingProject: true, packageScripts: ["build", "dev"] })) {
    install.document(f.path, f.content);
  }
  install.apply();
  fs.writeFileSync(path.join(root, "check.cjs"), "console.log('checked')");
  const file = (key: string) => path.join(root, ".planforge", key + ".json");
  const read = (key: string) => JSON.parse(fs.readFileSync(file(key), "utf8"));
  const save = (key: string, data: unknown) => fs.writeFileSync(file(key), JSON.stringify(data));
  const state = () => read("state");
  const opts = { cwd: root, encoding: "utf8" as const, windowsHide: true, timeout: 30000 };
  function run(...args: string[]) {
    const r = spawnSync(process.execPath, ["worker.mjs", ...args], opts);
    assert.ifError(r.error);
    return r;
  }
  function cli(...args: string[]) {
    const r = run("cli", ...args);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return r.stdout;
  }
  function mcp(...calls: [string, object?][]) {
    const input = calls.map(([name, args = {}], i) => JSON.stringify({
      jsonrpc: "2.0", id: i + 1, method: "tools/call", params: { name, arguments: args }
    }) + "\n").join("");
    const r = spawnSync(process.execPath, ["worker.mjs", "mcp"], { ...opts, input });
    assert.equal(r.status, 0, r.stderr);
    const rows = r.stdout.trim().split("\n").map(line => JSON.parse(line));
    assert.equal(rows.length, calls.length);
    return calls.map((_, i) => rows.find(row => row.id === i + 1).result.content[0].text as string);
  }
  const tasks = read("plan").tasks.tasks;
  assert.equal(tasks.length, 4);
  assert.ok(tasks.every((task: { depends_on: string[] }) => !task.depends_on.length));
  return { root, opts, run, cli, mcp, state, read, save, tasks };
}

test("generated CLI and MCP retry only the specified blocked task without certifying it", t => {
  const p = project(t);
  p.cli("blocked", "T-001", "missing input");
  const before = p.state();
  const unknown = p.run("cli", "retry", "T-999");
  assert.equal(unknown.status, 1);
  assert.deepEqual(p.state(), before);
  assert.match(p.cli("retry", "T-001"), /T-001.*dikerjakan/);
  assert.deepEqual(p.state().tasks["T-002"], before.tasks["T-002"]);
  assert.equal(p.run("cli", "retry", "T-001").status, 1);
  p.cli("blocked", "T-001", "missing input");
  assert.match(p.mcp(["retry_blocked", { id: "T-001" }])[0], /T-001.*dikerjakan/);
  assert.equal(p.state().doneTasks, 0);
  assert.equal(p.state().tasks["T-001"].finishedAt, undefined);
  assert.deepEqual(p.read("plan").tasks.tasks, p.tasks);
  assert.match(unknown.stdout, /T-999.*tidak ditemukan/);
});

test("Doctor identifies a later generated server, skipped probe, failed probe and absent server", t => {
  const p = project(t, true);
  assert.ok(p.tasks.slice(0, 3).every((task: { behavior?: object }) => !task.behavior));
  assert.match(p.tasks[3].behavior.server.cmd, /npm run dev/);
  const absent = project(t).run("doctor", "--no-gates").stdout;
  assert.match(absent, /tidak ada behavior.server.cmd/);
  const skipped = p.run("doctor", "--no-gates").stdout;
  assert.match(skipped, /Server Dev.*T-004.*live probe dilewati/);
  fs.writeFileSync(path.join(p.root, "package.json"), JSON.stringify({ scripts: { dev: "node dev.cjs" } }));
  fs.writeFileSync(path.join(p.root, "dev.cjs"), "require('node:fs').writeFileSync('invoked',''); process.exit(2)");
  assert.match(p.mcp(["doctor"])[0], /Server Dev.*T-004.*live probe dilewati.*MCP read-only/);
  assert.equal(fs.existsSync(path.join(p.root, "invoked")), false);
  const live = p.run("doctor");
  assert.match(live.stdout, /Server Dev.*GAGAL.*npm run dev/);
  assert.equal(live.status, 1);
  assert.equal(fs.existsSync(path.join(p.root, "invoked")), true);
  assert.equal(p.state().mcpCalls ?? 0, 0);
});

test("MCP reload, restart and CLI share one allowance until an explicit new run", t => {
  const p = project(t);
  assert.equal(p.read("gates").limits.maxCallsPerRun, 1);
  const [first, status, second] = p.mcp(["next_task"], ["plan_status"], ["next_task"]);
  const before = p.state();
  const [restart] = p.mcp(["next_task"]);
  assert.match(first, /^TASK T-001:/m);
  assert.equal(before.mcpCalls, 1);
  assert.equal(before.lastDispatch.runId, before.runId);
  assert.match(second, /^BERHENTI.*maxCallsPerRun/);
  assert.match(status, /sesi connector ini: 1 tool kerja/);
  assert.match(restart, /^BERHENTI.*maxCallsPerRun/);
  assert.match(p.cli("next"), /^BERHENTI.*maxCallsPerRun/);
  p.mcp(["plan_status"], ["gate_list"], ["audit_plan"], ["verify_status"], ["get_task", { id: "T-001" }], ["plan_status"]);
  assert.equal(p.state().mcpCalls, 1);
  assert.equal(p.state().runId, before.runId);
  p.cli("done", "T-001", "--proof", "node check.cjs -> checked");
  assert.equal(p.state().mcpCalls, 2);
  assert.match(p.cli("next"), /^BERHENTI.*maxCallsPerRun/);
  p.cli("new-run");
  assert.notEqual(p.state().runId, before.runId);
  assert.equal(p.state().mcpCalls, 2);
  assert.match(p.mcp(["next_task"])[0], /^TASK T-002:/m);
  assert.equal(p.state().mcpCalls, 3);
  assert.equal(p.state().calls, 0);
  assert.equal(p.state().mcpCallsAtRunStart, 2);
});

test("two processes compete for the last allowance", async t => {
  const p = project(t);
  const results = await Promise.all([1, 2].map(() =>
    promisify(execFile)(process.execPath, ["worker.mjs", "cli", "next"], p.opts)));
  const lines = results.map(r => r.stdout.match(/^(TASK .*|BERHENTI.*)/m)?.[0] ?? "");
  assert.equal(lines.filter(line => /^TASK /.test(line)).length, 1, JSON.stringify(lines));
  assert.equal(lines.filter(line => /BERHENTI.*maxCallsPerRun/.test(line)).length, 1);
  assert.equal(p.state().mcpCalls, 1);
});

test("death before MCP output retains the authorization without claiming delivery or completion", t => {
  const p = project(t);
  fs.writeFileSync(path.join(p.root, "interrupt.cjs"), "process.stdout.write = () => process.exit(77);");
  const r = spawnSync(process.execPath, ["--require", "./interrupt.cjs", "worker.mjs", "mcp"], {
    ...p.opts, input: JSON.stringify({ id: 1, method: "tools/call", params: { name: "next_task" } }) + "\n"
  });
  assert.equal(r.status, 77, r.stderr);
  assert.equal(r.stdout, "");
  assert.equal(p.state().lastDispatch.id, "T-001");
  assert.equal(p.state().mcpCalls, 1);
  assert.equal(p.state().doneTasks, 0);
  assert.match(p.cli("status"), /T-001 #1.*tidak dapat dipastikan/);
  assert.match(p.mcp(["next_task"])[0], /BERHENTI.*maxCallsPerRun/);
});

test("legacy counts are carried conservatively, lifetime usage survives new runs and reads are free", t => {
  const p = project(t);
  p.save("state", { tasks: {}, runId: "old", calls: 1 });
  assert.match(p.cli("status"), /Ledger lama.*tidak lengkap/);
  assert.match(p.cli("next"), /BERHENTI.*maxCallsPerRun/);
  p.save("state", { tasks: {}, runId: "old", calls: 2, callsThisRun: 0, mcpCalls: 1 });
  assert.match(p.cli("next"), /BERHENTI.*maxCallsPerRun/);
  p.cli("new-run");
  assert.match(p.cli("next"), /^TASK T-001:/m);
  p.cli("blocked", "T-001", "missing input");
  p.cli("retry", "T-001");
  p.cli("new-run");
  assert.match(p.cli("next"), /BERHENTI.*\(maxCalls\)/);
  const ledger = p.state();
  assert.equal(ledger.mcpCalls, 3);
  assert.equal(ledger.calls, 2);
  assert.equal(resolveWorkerCallMetrics(ledger).totalCalls, 5);
  assert.equal(resolveWorkerCallMetrics({ doneTasks: 9 }).totalCalls, 0);
  const gates = p.read("gates");
  gates.limits.maxCalls = gates.limits.maxCallsPerRun = null;
  p.save("gates", gates);
  assert.match(p.cli("next"), /^TASK T-001:/m);
  assert.match(p.cli("next"), /^TASK T-001:/m);
});

test("legacy omissions use compatibility defaults only within installation ownership", async t => {
  const p = project(t);
  const legacy = { hard: [], reviews: [], fullEvery: 2, limits: { maxCalls: 0 } };
  const owner = new ProjectInstall(p.root);
  owner.document(".planforge/gates.json", JSON.stringify(legacy));
  owner.apply();
  for (const owned of [true, false]) {
    if (!owned) p.save("gates", legacy);
    const install = new ProjectInstall(p.root);
    assert.ok((await prepareSafeResumeAndHandoffOnDisk({ projectDir: p.root, install })).ok);
    install.apply();
    if (owned) assert.deepEqual(p.read("gates").limits, { maxCalls: 0, fullEvery: 2, maxCallsPerRun: 120 });
    else assert.deepEqual(p.read("gates"), legacy);
    assert.match(p.cli("status"), owned ? /0\/120/ : /0\/40/);
    assert.match(p.cli("next"), /BERHENTI.*\(maxCalls\)/);
  }
});

test("resume and retry preserve a verified task, an outstanding review and a human stop", async t => {
  const p = project(t);
  const gates = p.read("gates");
  gates.limits.fullEvery = gates.fullEvery = 1;
  gates.limits.maxCallsPerRun = 10;
  gates.limits.maxCalls = 15;
  gates.reviews = [{ id: "audit", tier: "full", enabled: true, prompt: "Review" }];
  p.save("gates", gates);
  p.cli("blocked", "T-002", "needs input");
  assert.match(p.cli("next"), /BERHENTI.*terkendala/);
  assert.equal(p.state().mcpCalls, 1);
  p.cli("done", "T-001", "--proof", "node check.cjs -> checked");
  const prior = p.state();
  const turn = prior.giliran.id;
  assert.deepEqual(prior.giliran.coverage, ["T-001"]);
  const resume = async () => {
    const install = new ProjectInstall(p.root);
    install.worker();
    const result = await prepareSafeResumeAndHandoffOnDisk({ projectDir: p.root, install });
    assert.ok(result.ok);
    assert.equal(result.progress.pendingGiliranId, turn);
    assert.equal(result.progress.done, 1);
    install.apply();
  };
  await resume();
  p.cli("retry", "T-002");
  assert.deepEqual(p.state().giliran, prior.giliran);
  assert.deepEqual(p.state().tasks["T-001"], prior.tasks["T-001"]);
  assert.match(p.cli("next"), /GILIRAN-1.*T-001/);
  assert.match(p.cli("next"), /GILIRAN-1.*T-001/);
  assert.equal(p.state().mcpCalls, 3);
  p.cli("failed", turn, "review failed");
  // A historical halt can coexist with a blocked task that is otherwise eligible.
  const blocked = p.state();
  blocked.tasks["T-002"].status = "terkendala";
  p.save("state", blocked);
  const stopped = p.state();
  assert.ok(stopped.fullHalt);
  await resume();
  assert.equal(p.run("cli", "new-run").status, 1);
  const retry = new ProjectInstall(p.root);
  retry.retry("T-002");
  assert.throws(() => retry.apply(), /state.json/);
  assert.match(p.mcp(["retry_blocked", { id: "T-002" }])[0], /TOLAK/);
  assert.match(p.cli("next"), /BERHENTI.*manusia/);
  assert.deepEqual(p.state(), stopped);
});
