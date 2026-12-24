import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { buildWorkerV2SupervisorScript } from "../plan-engine/worker-v2.ts";
import { ProjectConflict, ProjectInstall } from "../plan-engine/project-install.ts";
import { projectEvidence } from "../plan-engine/worker-evidence.ts";
import { diskDelivery } from "../plan-engine/agent-handoff-server.ts";
import { extractGateSummary } from "../plan-engine/monitor-helpers.ts";

const id = "T-001";
const proof = "node check.cjs -> pass";
const done = ["done", id, "--proof", proof, "--file", "code.js"];

function project(t: TestContext, repository = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pf-evidence-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 6 }));
  const file = (name: string) => path.join(root, name);
  const put = (name: string, text: string) => fs.writeFileSync(file(name), text);
  const save = (name: string, data: unknown) => put(".planforge/" + name + ".json", JSON.stringify(data));
  const read = (name: string) => JSON.parse(fs.readFileSync(file(".planforge/" + name + ".json"), "utf8"));
  const state = () => read("state");
  const job = () => read("verify-job");
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  const run = (...args: string[]) => spawnSync(process.execPath, ["worker.mjs", ...args], {
    cwd: root, encoding: "utf8", windowsHide: true, timeout: 30000
  });
  const cli = (...args: string[]) => {
    const r = run("cli", ...args);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return r.stdout;
  };
  fs.mkdirSync(file(".planforge"));
  fs.copyFileSync("../../worker.mjs", file(".planforge/worker-core.mjs"));
  put("worker.mjs", buildWorkerV2SupervisorScript());
  save("plan", { prd: { requirements: [{ id: "R1", title: "Save" }] }, tasks: { tasks: [{
    id, title: "Save", layer: "data", ui: false, verification: "node check.cjs",
    acceptance_criteria: ["persists"], requirement_refs: ["R1"], depends_on: [], files_or_areas: ["code.js"]
  }] } });
  save("gates", { hard: [], reviews: [], limits: { autoCommit: repository } });
  put("check.cjs", [
    "const fs = require('node:fs');",
    "if (process.env.PAUSE_GATE) {",
    "  fs.writeFileSync('paused', '');",
    "  const end = Date.now() + 30000;",
    "  while (!fs.existsSync('release') && Date.now() < end) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);",
    "}",
    "if (fs.existsSync('fail') && (!process.env.PAUSE_GATE || fs.existsSync('fail-paused'))) process.exit(2);",
    "console.log('pass');"
  ].join("\n"));
  if (repository) {
    git("init", "-q");
    git("config", "user.name", "Fixture");
    git("config", "user.email", "test@example.invalid");
    git("config", "commit.gpgsign", "false");
    git("config", "core.autocrlf", "false");
    git("config", "core.hooksPath", ".git/hooks");
    git("add", ".");
    git("commit", "-qm", "base");
  }
  const head = () => repository ? git("rev-parse", "HEAD") : null;
  const start = head();
  const dispatch = () => {
    cli("next");
    put("code.js", "agent\n");
  };
  const rpc = (name: string, args: object, pauseGate = false) => {
    const result = spawnSync(process.execPath, ["worker.mjs", "mcp"], {
      cwd: root, windowsHide: true, encoding: "utf8", timeout: 20000,
      env: { ...process.env, PLANFORGE_MCP_ASYNC_MS: "2000", PAUSE_GATE: pauseGate ? "1" : "" },
      input: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) + "\n"
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).result.content[0].text as string;
  };
  const waitFor = async (marker: string) => {
    for (let i = 0; i < 800 && !fs.existsSync(file(marker)); i++) await sleep(25);
    assert.ok(fs.existsSync(file(marker)), "missing marker " + marker);
  };
  const pause = async (args = done, hook = false) => {
    const proc = spawn(process.execPath, ["worker.mjs", "cli", ...args], {
      cwd: root, windowsHide: true, env: { ...process.env, PAUSE_GATE: hook ? "" : "1" }
    });
    const exit = once(proc, "exit");
    await waitFor("paused");
    return { proc, exit, resume: async () => { put("release", ""); return (await exit)[0]; } };
  };
  return { root, file, read, put, save, state, job, cli, run, head, start, dispatch, pause, rpc, waitFor };
}

test("a manual planning declaration neither counts nor skips dispatch", t => {
  const p = project(t);
  const plan = p.read("plan");
  plan.tasks.tasks[0].status = "selesai";
  p.save("plan", plan);
  const status = p.cli("status");
  const next = p.cli("next");
  assert.match(status, /selesai 0/, status + next);
  assert.match(next, /T-001/);
  assert.equal(p.read("plan").tasks.tasks[0].status, "selesai");
  assert.notEqual(p.state().tasks[id].status, "selesai");
});

test("metadata survives but changed acceptance retires completion across reloads", t => {
  const p = project(t);
  p.dispatch();
  p.cli(...done);
  const before = p.state().tasks[id];
  const plan = p.read("plan");
  plan.meta = { generatedAt: "tomorrow" };
  plan.tasks.tasks[0].priority = "utama";
  p.save("plan", plan);
  p.cli("status");
  assert.equal(p.state().tasks[id].finishedAt, before.finishedAt);
  plan.tasks.tasks[0].acceptance_criteria.push("reload persists");
  p.save("plan", plan);
  p.cli("status");
  const again = p.cli("status");
  assert.notEqual(p.state().tasks[id].status, "selesai", again);
  assert.equal(p.state().doneTasks, 0);
  assert.equal(p.state().tasks[id].finishedAt, undefined);
  assert.match(p.cli("next"), /T-001/);
  assert.ok(JSON.stringify(p.state().history).includes(before.finishedAt));
  assert.doesNotMatch(p.run("cli", "verify-status").stdout, /ok, T-001 selesai/i);
});

test("new mandatory failure supersedes previous completion and exposes retry", t => {
  const p = project(t);
  p.dispatch();
  p.cli(...done);
  const prior = p.state().tasks[id];
  p.put("fail", "");
  assert.equal(p.run("cli", ...done).status, 1);
  assert.equal(p.job().status, "rejected");
  const ledger = p.state();
  assert.equal(ledger.tasks[id].gate.verify.pass, false);
  assert.notEqual(ledger.tasks[id].status, "selesai", JSON.stringify(ledger.tasks[id]));
  assert.equal(ledger.tasks[id].finishedAt, undefined);
  assert.equal(extractGateSummary(ledger.tasks[id]).finishedAt, null);
  assert.equal(ledger.doneTasks, 0);
  assert.ok(JSON.stringify(ledger.history).includes(prior.finishedAt));
  assert.match(p.cli("next"), /T-001/);
});

test("failed human-controlled turn cannot be closed by direct proof", t => {
  const p = project(t);
  const gl = "GILIRAN-1";
  p.save("gates", { hard: [], reviews: [{ tier: "full", enabled: true, id: "audit" }] });
  p.dispatch();
  p.cli(...done);
  p.cli("failed", gl, "--reason", "human required");
  const halt = p.state().fullHalt;
  assert.ok(halt);
  const result = p.run("cli", "done", gl, "--proof", "audit: all steps checked");
  assert.deepEqual(p.state().fullHalt, halt, result.stdout);
  assert.equal(result.status, 1);
  assert.equal(p.run("giliran", "--ulang").status, 0);
  assert.equal(p.state().fullHalt, undefined);
  p.cli("done", gl, "--proof", reviewProof(p));
});

test("paused A cannot overwrite rejected B after explicit failure and retry", async t => {
  const p = project(t, true);
  p.dispatch();
  const a = await p.pause();
  p.put("code.js", "human edit during verification\n");
  p.cli("failed", id, "--reason", "cancel attempt");
  p.cli("retry", id);
  p.put("fail", "");
  const b = p.run("cli", ...done);
  const rejected = p.job();
  const ledger = p.state();
  const exit = await a.resume();
  assert.equal(b.status, 1);
  assert.equal(rejected.status, "rejected");
  assert.equal(exit, 1);
  assert.deepEqual(p.state(), ledger);
  assert.equal(p.head(), p.start);
  assert.deepEqual(p.job(), rejected);
  fs.unlinkSync(p.file("fail"));
  p.cli(...done);
  assert.equal(p.job().git.status, "ownership_conflict");
  assert.equal(p.head(), p.start);
});

test("contract changed in flight prevents verified publication and Git", async t => {
  const p = project(t, true);
  p.dispatch();
  const a = await p.pause();
  const plan = p.read("plan");
  plan.tasks.tasks[0].verification = "node missing.cjs";
  p.save("plan", plan);
  const exit = await a.resume();
  assert.equal(p.head(), p.start);
  assert.notEqual(p.state().tasks[id].status, "selesai", JSON.stringify(p.job()));
  assert.equal(exit, 1);
});

test("legacy green-looking ledger is readable but explicitly unbound, even with a matching fingerprint", t => {
  const p = project(t);
  p.cli("status");
  const state = p.state();
  state.tasks[id] = { status: "selesai", finishedAt: "2021-01-01", commit: "legacy",
    gate: { verify: { pass: true }, behavior: { pass: true }, hard: [] } };
  p.save("state", state);
  p.save("verify-job", { id, jobId: "old", status: "done", text: "ok, T-001 selesai" });
  assert.match(p.cli("status"), /insufficient/);
  const after = p.state();
  assert.equal(after.doneTasks, 0);
  assert.deepEqual(after.history.at(-1).previous, state.tasks[id]);
  assert.equal(p.job().status, "failed");
  assert.match(p.rpc("next_task", {}), /T-001/);
  p.cli("status");
  assert.equal(p.state().history.length, 1);
  assert.equal(p.run("verify", id, "--no-gates").status, 1);
  assert.equal(p.run("--no-gates", "--dir", p.root, "run").status, 1);
  assert.equal(p.state().doneTasks, 0);
});

test("bounded contract changes preserve unrelated proof and invalidate the dependency closure", t => {
  const p = project(t);
  const plan = p.read("plan");
  const [first] = plan.tasks.tasks;
  plan.prd.requirements.push({ id: "R2", title: "Other" });
  plan.tasks.tasks.push({ ...first, id: "T-002", depends_on: [id], requirement_refs: ["R2"] },
    { ...first, id: "T-003", requirement_refs: ["R2"] });
  p.save("plan", plan);
  for (const task of plan.tasks.tasks) p.cli("done", task.id, "--proof", proof);
  const original = p.state();
  assert.equal(original.doneTasks, 3);
  for (const patch of [
    { acceptance_criteria: ["stronger"] }, { verification: "node different.cjs" },
    { behavior: { checks: [{ type: "text", contains: "new assertion" }] } },
    { depends_on: ["T-003"] }, { requirement_refs: ["R2"] }
  ]) {
    const snapshot = structuredClone(original);
    plan.tasks.tasks[0] = { ...first, ...patch };
    projectEvidence(p.root, plan, snapshot);
    assert.equal(snapshot.doneTasks, 1, JSON.stringify(patch));
    assert.equal(snapshot.tasks["T-002"].evidence.status, "dependency");
    assert.deepEqual(snapshot.tasks["T-003"], original.tasks["T-003"]);
  }
  plan.tasks.tasks[0] = first;
  plan.prd.requirements[0].title = "New requirement";
  p.save("plan", plan);
  p.cli("status");
  assert.equal(p.state().doneTasks, 1);
  assert.equal(p.state().tasks["T-003"].finishedAt, original.tasks["T-003"].finishedAt);
  p.save("gates", { hard: [{ id: "quality", enabled: true, blocking: true, cmd: "node missing.cjs" }], reviews: [] });
  p.cli("status");
  assert.equal(p.state().doneTasks, 0);
  assert.equal(p.run("cli", "done", "T-003", "--proof", proof).status, 1);
  assert.equal(p.state().tasks["T-003"].gate.hard[0].pass, false);
});

test("concurrent CLI and independent MCP servers respect the live admission and interrupted recovery", async t => {
  const p = project(t);
  p.dispatch();
  const a = await p.pause();
  const running = p.job();
  const before = p.state();
  assert.equal(before.mcpCalls, 2);
  assert.equal(p.run("cli", "new-run").status, 1);
  assert.match(p.rpc("mark_done", { id, verification: proof }), new RegExp(running.jobId));
  assert.equal(p.run("cli", ...done).status, 1);
  assert.equal(p.run("cli", "retry", id).status, 1);
  assert.throws(() => new ProjectInstall(p.root).apply(), ProjectConflict);
  assert.deepEqual(p.job(), running);
  assert.deepEqual(p.state(), before);
  a.proc.kill();
  await a.exit;
  p.put("release", "");
  for (let i = 0; i < 2; i++) assert.equal(p.run("cli", "verify-status", running.jobId).status, 1);
  assert.equal(p.job().status, "failed");
  assert.equal(p.state().mcpCalls, 2);
  assert.equal(p.state().doneTasks, 0);
  assert.match(p.cli("next"), /T-001/);
  p.cli(...done);
  assert.equal(p.state().doneTasks, 1);
});

test("detached MCP owner cannot publish over CLI rejection, including its verification-status reply", async t => {
  const p = project(t);
  p.dispatch();
  const args = { id, verification: proof };
  const text = p.rpc("mark_done", args, true);
  await p.waitFor("paused");
  const a = p.job();
  assert.match(text, new RegExp(a.jobId));
  assert.equal(p.run("cli", ...done).status, 1);
  p.cli("failed", id, "--reason", "stop");
  p.put("fail", "");
  assert.equal(p.run("cli", ...done).status, 1);
  const b = p.job();
  assert.equal(b.status, "rejected");
  p.put("release", "");
  const alive = () => { try { process.kill(a.pid, 0); return true; } catch { return false; } };
  for (let i = 0; i < 400 && alive(); i++) await sleep(25);
  assert.ok(!alive());
  assert.deepEqual(p.job(), b);
  assert.match(p.rpc("verify_status", { jobId: b.jobId }), /TOLAK/);
  assert.equal(p.state().doneTasks, 0);
});

test("human halt cancels a running review and survives MCP, reset, retry and ambiguous decisions", async t => {
  const p = project(t);
  p.save("gates", { hard: [], reviews: [{ tier: "full", enabled: true, id: "audit" }], limits: { autoCommit: false } });
  p.dispatch();
  p.cli(...done);
  const gl = p.state().giliran.id;
  const review = ["done", gl, "--proof", reviewProof(p)];
  const a = await p.pause(review);
  assert.match(p.rpc("mark_failed", { id: gl, reason: "human needed" }), /BERHENTI/);
  const halted = p.state();
  assert.ok(halted.fullHalt);
  assert.equal(await a.resume(), 1);
  assert.match(p.rpc("mark_done", { id: gl, verification: review[3] }), /BERHENTI/);
  assert.equal(p.run("reset", id).status, 1);
  assert.equal(p.run("cli", "retry", id).status, 1);
  assert.equal(p.run("giliran", "--ulang", "--lewati").status, 1);
  assert.deepEqual(p.state(), halted);
  assert.equal(p.run("giliran", "--ulang").status, 0);
  p.put("fail", "");
  for (let i = 0; i < 2; i++) {
    assert.equal(p.run("cli", ...review).status, 1);
    assert.equal(p.state().doneTasks, 0);
    assert.equal(p.state().tasks[id].gate.verify.pass, false);
    assert.equal(p.state().giliran.id, gl);
  }
  fs.unlinkSync(p.file("fail"));
  review[3] = reviewProof(p);
  p.cli(...review);
  assert.match(p.cli("next"), /T-001/);
});

test("a real Git hook paused after private preparation cannot publish once its job is revoked", async t => {
  const p = project(t, true);
  p.put(".git/hooks/pre-commit", "#!/bin/sh\nPAUSE_GATE=1 node check.cjs\n");
  fs.chmodSync(p.file(".git/hooks/pre-commit"), 0o755);
  p.dispatch();
  const a = await p.pause(done, true);
  assert.equal(p.job().phase, "commit");
  assert.notEqual(p.state().tasks[id].status, "selesai");
  p.put("code.js", "intervening human work\n");
  p.cli("blocked", id, "--reason", "cancel before Git publication");
  const cancelled = p.job();
  assert.equal(await a.resume(), 1);
  assert.equal(p.head(), p.start);
  assert.deepEqual(p.job(), cancelled);
  assert.equal(p.state().tasks[id].status, "terkendala");
  assert.equal(fs.existsSync(p.file(".git/index.lock")), false);
  p.cli("retry", id);
  p.cli(...done);
  assert.equal(p.job().git.status, "ownership_conflict");
  assert.equal(p.head(), p.start);
  assert.equal(fs.readFileSync(p.file("code.js"), "utf8"), "intervening human work\n");
});

test("job replacement alone fences Git, including when the ledger bytes match", async t => {
  const p = project(t, true);
  p.dispatch();
  const a = await p.pause();
  const ledger = p.state();
  const replacement = { jobId: "vj_new", id, status: "rejected", text: "authoritative rejection" };
  p.save("verify-job", replacement);
  assert.equal(await a.resume(), 1);
  assert.deepEqual(p.job(), replacement);
  assert.deepEqual(p.state(), ledger);
  assert.equal(p.head(), p.start);
});

test("a failed command cannot borrow cached success from a different shell argument", t => {
  const p = project(t);
  const plan = p.read("plan");
  plan.tasks.tasks[0].verification = "node case.cjs FAIL";
  p.save("plan", plan);
  p.put("case.cjs", 'process.exit(process.argv[2] === "FAIL" ? 1 : 0)');
  p.save("gates", { hard: [{ id: "test", enabled: true, cmd: "node case.cjs fail" }], reviews: [] });
  assert.equal(p.run("cli", ...done).status, 1);
  const { gate } = p.state().tasks[id];
  assert.equal(gate.hard[0].pass, true);
  assert.equal(gate.verify.pass, false);
  assert.equal(p.state().doneTasks, 0);
});

test("a stale recovery preflight and a changed policy cannot authorize a result", async t => {
  const p = project(t);
  p.dispatch();
  p.cli("blocked", id, "--reason", "prerequisite");
  const recovery = new ProjectInstall(p.root);
  recovery.retry(id);
  p.cli("retry", id);
  const a = await p.pause();
  const policy = p.read("gates");
  policy.hard.push({ id: "mandatory", enabled: true, cmd: "node missing.cjs" });
  p.save("gates", policy);
  assert.equal(await a.resume(), 1);
  const state = p.state();
  assert.equal(state.doneTasks, 0);
  assert.throws(() => recovery.apply(), ProjectConflict);
  assert.deepEqual(p.state(), state);
  assert.equal(p.run("cli", ...done).status, 1);
  assert.equal(p.state().tasks[id].gate.hard[0].pass, false);
});

for (const interrupt of [false, true]) {
  test("a previous green cannot mask a " + (interrupt ? "killed recheck" : "failure across a priority edit"), async t => {
    const p = project(t);
    p.cli(...done);
    const original = p.state().tasks[id];
    const a = await p.pause();
    if (interrupt) {
      a.proc.kill();
      await a.exit;
      p.put("release", "");
    } else {
      const plan = p.read("plan");
      plan.tasks.tasks[0].priority = "utama";
      p.save("plan", plan);
      p.cli("status");
      p.put("fail", "");
      p.put("fail-paused", "");
      assert.equal(await a.resume(), 1);
      assert.equal(p.job().status, "rejected");
      assert.equal(p.state().tasks[id].gate.verify.hasil[0].code, 2);
    }
    assert.match(p.cli("next"), /T-001/);
    assert.equal(p.state().doneTasks, 0);
    assert.equal(p.state().tasks[id].finishedAt, undefined);
    assert.equal(p.state().history.at(-1).previous.finishedAt, original.finishedAt);
  });
}

test("a process killed during a private Git hook releases the project for a real delivery retry", async t => {
  const p = project(t, true);
  p.put(".git/hooks/pre-commit", "#!/bin/sh\nPAUSE_GATE=1 node check.cjs\n");
  fs.chmodSync(p.file(".git/hooks/pre-commit"), 0o755);
  p.dispatch();
  const a = await p.pause(done, true);
  assert.equal(p.job().phase, "commit");
  a.proc.kill();
  await a.exit;
  p.put("release", "");
  assert.equal(p.head(), p.start);
  assert.equal(fs.existsSync(p.file(".git/index.lock")), false);
  assert.equal(p.run("cli", "verify-status").status, 1);
  p.cli(...done);
  assert.equal(p.job().git.status, "committed");
  assert.equal(p.head()!.trim(), p.job().git.sha);
});

test("reset archives the original completion and removed blocked rows no longer stop dispatch", t => {
  const p = project(t);
  p.cli(...done);
  const before = p.state().tasks[id];
  assert.equal(p.run("reset", id).status, 0);
  assert.equal(p.state().history.at(-1).previous.finishedAt, before.finishedAt);
  p.cli("blocked", id, "--reason", "removed work");
  const plan = p.read("plan");
  plan.tasks.tasks[0].id = "T-002";
  p.save("plan", plan);
  assert.match(p.cli("next"), /T-002/);
  assert.equal(p.state().history.at(-1).previous.status, "terkendala");
});

test("npm lifecycle and effective gate activation are part of evidence applicability", t => {
  const p = project(t);
  const plan = p.read("plan");
  plan.tasks.tasks[0].verification = "shell: npm test";
  p.save("plan", plan);
  const scripts = { test: "node check.cjs" };
  p.put("package.json", JSON.stringify({ scripts }));
  const rule = { id: "check", cmd: "node missing.cjs", blocking: true, enabled: false, autoOff: true };
  p.save("gates", { hard: [rule], reviews: [], limits: { autoCommit: false } });
  p.cli(...done);
  p.put("package.json", JSON.stringify({ scripts: { ...scripts, pretest: "node missing.cjs" } }));
  assert.match(p.cli("status"), /selesai 0/);
  assert.equal(p.run("cli", ...done).status, 1);
  p.put("package.json", JSON.stringify({ scripts }));
  p.cli(...done);
  p.save("gates", { hard: [{ ...rule, enabled: true }], reviews: [], limits: { autoCommit: false } });
  assert.match(p.cli("status"), /selesai 0/);
  assert.equal(p.run("cli", ...done).status, 1);
});

test("an unrelated contract edit cannot hide a failed mandatory review recheck", async t => {
  const p = project(t);
  const plan = p.read("plan");
  plan.tasks.tasks.push({ ...plan.tasks.tasks[0], id: "T-002" });
  p.save("plan", plan);
  p.save("gates", { hard: [], reviews: [{ tier: "full", enabled: true, id: "audit" }],
    limits: { autoCommit: false, fullEvery: 1 } });
  p.cli(...done);
  const gl = p.state().giliran;
  assert.equal(gl.to, id);
  const a = await p.pause(["done", gl.id, "--proof", reviewProof(p)]);
  plan.tasks.tasks[1].acceptance_criteria = ["other change"];
  p.save("plan", plan);
  p.put("fail", "");
  p.put("fail-paused", "");
  assert.equal(await a.resume(), 1);
  assert.equal(p.job().status, "rejected");
  assert.equal(p.state().tasks[id].gate.verify.pass, false);
  assert.equal(p.state().tasks[id].finishedAt, undefined);
  assert.equal(p.state().doneTasks, 0);
  assert.deepEqual(p.state().giliran.recheck, [id]);
});

type Fixture = ReturnType<typeof project>;
const audit = { tier: "full", enabled: true, id: "audit" };
const report = { status: "PASS", evidence: ["node check.cjs -> exit 0"] };
function reviewProof(p: Fixture, body: object = report) {
  const card = p.cli("get", p.state().giliran.id);
  const candidate = card.match(/candidate: ([a-f0-9]{64})/)?.[0];
  assert.ok(candidate, card);
  return [candidate, "audit: " + JSON.stringify(body)].join("\n");
}
function fourTasks(p: Fixture) {
  const plan = p.read("plan");
  for (const n of [2, 3, 4]) plan.tasks.tasks.push({ ...plan.tasks.tasks[0], id: "T-00" + n, depends_on: [id] });
  p.save("plan", plan);
}
const check = { id: "test", enabled: true, cmd: "node check.cjs" };

test("B2 deferred build and explicitly disabled checks have no success or exit code", t => {
  const p = project(t);
  fourTasks(p);
  p.save("gates", { hard: [{ ...check, id: "build" }, { ...check, enabled: false }], reviews: [] });
  p.cli(...done);
  p.cli("done", "T-002", "--proof", proof);
  const { hard, behavior } = p.state().tasks["T-002"].gate;
  assert.deepEqual(hard.map((h: Record<string, unknown>) => [h.status, h.pass, h.code]),
    [["deferred", null, null], ["skipped", null, null]]);
  assert.equal(behavior.status, "skipped");
  assert.equal(behavior.pass, null);
});

for (const rule of [{ ...check, id: "tsc" }, { ...check, cmd: "npm run missing" }]) {
  test("B2 unavailable mandatory gate blocks final task " + rule.id, t => {
    const p = project(t);
    p.save("gates", { hard: [rule], reviews: [] });
    const result = p.run("cli", ...done);
    const gate = p.state().tasks[id].gate.hard[0];
    assert.equal(result.status, 1, JSON.stringify(gate));
    assert.equal(gate.status, "unavailable");
    assert.equal(gate.pass, null);
    assert.equal(p.state().doneTasks, 0);
  });
}

test("B2 disabled dedupe executes twice", t => {
  const p = project(t);
  p.put("check.cjs", "require('node:fs').appendFileSync('runs', 'x')");
  p.save("gates", { hard: [check], reviews: [], limits: { dedupeCommands: false } });
  p.cli(...done);
  assert.equal(fs.readFileSync(p.file("runs"), "utf8"), "xx");
  assert.equal(p.state().tasks[id].gate.verify.hasil[0].status, "passed");
});

test("B2 reused failure never logs OK", t => {
  const p = project(t);
  p.save("gates", { hard: [check], reviews: [] });
  p.put("fail", "");
  assert.equal(p.run("cli", ...done).status, 1);
  const log = fs.readFileSync(p.file(".planforge/RUN_LOG.md"), "utf8");
  assert.doesNotMatch(log, /verifikasi .*OK/);
  const gate = p.state().tasks[id].gate;
  assert.equal(gate.hard[0].status, "failed");
  assert.equal(gate.verify.hasil[0].status, "reused");
  assert.equal(gate.verify.hasil[0].pass, false);
  assert.equal(gate.verify.hasil[0].code, 2);
});

test("B2 a command that changes verification inputs breaks reuse", t => {
  const p = project(t);
  p.put("mutate.cjs", "require('node:fs').writeFileSync('fail','')");
  p.save("gates", { hard: [check, { ...check, id: "prepare", cmd: "node mutate.cjs" }], reviews: [] });
  assert.equal(p.run("cli", ...done).status, 1);
  assert.equal(p.state().tasks[id].gate.verify.hasil[0].code, 2);
});

test("B2 out-of-order turns cover exactly the outstanding certificates", t => {
  const p = project(t);
  fourTasks(p);
  p.save("gates", { hard: [], reviews: [audit], limits: { fullEvery: 3 } });
  for (const task of [id, "T-002", "T-004"]) p.cli("done", task, "--proof", proof);
  assert.match(p.cli("status"), /T-001, T-002, T-004/);
  p.cli("done", "GILIRAN-1", "--proof", reviewProof(p));
  assert.deepEqual(p.state().history.at(-1).cek, ["T-001=OK", "T-002=OK", "T-004=OK"]);
  p.cli("done", "T-003", "--proof", proof);
  p.cli("done", "GILIRAN-2", "--proof", reviewProof(p));
  assert.deepEqual(p.state().history.at(-1).cek, ["T-003=OK"]);
  assert.doesNotMatch(fs.readFileSync(p.file(".planforge/RUN_LOG.md"), "utf8"), /T-004\.\.T-003/);
  assert.equal(p.state().history.at(-1).checks["T-003"].verify.hasil[0].code, 0);
  p.cli("status");
  assert.equal(p.state().giliran, undefined);
});

for (const body of [{}, { ...report, status: "BLOCKED" }, { ...report, status: "REJECT" },
  { ...report, issues: [{ severity: "high", what: "lost data" }] }]) {
  test("B2 ordinary review rejects " + JSON.stringify(body), t => {
    const p = project(t);
    p.save("gates", { hard: [], reviews: [audit] });
    p.cli(...done);
    const gl = p.state().giliran.id;
    assert.equal(p.run("cli", "done", gl, "--proof", reviewProof(p, body)).status, 1);
    assert.equal(p.state().giliran.id, gl);
    assert.equal(p.state().tasks[id].pendingReview, true);
  });
}

test("B2 last task in execution order runs full gates even with reviews disabled", t => {
  const p = project(t);
  fourTasks(p);
  p.save("gates", { hard: [{ ...check, id: "build", cmd: "node build.cjs" }], reviews: [] });
  p.put("build.cjs", "process.exit(0)");
  for (const task of [id, "T-002", "T-004"]) p.cli("done", task, "--proof", proof);
  p.put("build.cjs", "process.exit(3)");
  assert.equal(p.run("cli", "done", "T-003", "--proof", proof).status, 1);
  assert.equal(p.state().tasks["T-003"].gate.hard[0].code, 3);
  assert.equal(p.state().doneTasks, 3);
});

test("B2 no scope cannot close an imported turn or authenticate historical green", t => {
  const p = project(t);
  p.save("gates", { hard: [], reviews: [audit] });
  p.cli("status");
  const state = p.state();
  state.giliran = { id: "GILIRAN-2", from: id, to: id, langkah: ["audit"] };
  state.history.push({ gate: "GILIRAN-1", jobId: "legacy", from: id, to: id, cek: [] });
  p.save("state", state);
  assert.equal(p.run("cli", "done", state.giliran.id, "--proof", reviewProof(p)).status, 1);
  assert.deepEqual(p.state().history, state.history);
  assert.deepEqual(p.state().giliran.coverage, []);
});

test("B2 candidate, policy and exact task attempt bind the review across reloads", t => {
  const p = project(t);
  const policy = { hard: [check], reviews: [audit], limits: { fullAtMilestoneEnd: false } };
  p.save("gates", policy);
  p.cli(...done);
  const gl = p.state().giliran.id;
  const old = reviewProof(p);
  p.put("code.js", "new candidate\n");
  const edited = reviewProof(p);
  assert.notEqual(edited, old);
  assert.equal(p.run("cli", "done", gl, "--proof", old).status, 1);
  p.save("gates", { ...policy, reviews: [{ ...audit, prompt: "Review persistence" }] });
  assert.equal(p.run("cli", "done", gl, "--proof", edited).status, 1);
  const fresh = reviewProof(p);
  p.cli("done", gl, "--proof", fresh);
  const record = p.state().history.at(-1);
  assert.equal(record.assurance, "declared");
  assert.equal(record.checks[id].verify.hasil[0].status, "reused");
  assert.equal(record.coverage[0][2], p.state().tasks[id].evidence.jobId);
  p.put("code.js", "changed again\n");
  assert.equal(p.run("cli", "verify-status").status, 1);
  assert.deepEqual(p.state().giliran.coverage, [id]);
  assert.deepEqual(p.state().history.at(-1), record);
  p.cli("done", p.state().giliran.id, "--proof", reviewProof(p));
  p.cli(...done);
  assert.equal(p.state().tasks[id].pendingReview, true);
  assert.notEqual(p.state().tasks[id].evidence.jobId, record.coverage[0][2]);
  assert.equal(p.run("cli", "done", p.state().giliran.id, "--proof", fresh).status, 1);
});

test("B2 CLI and MCP reject duplicate verdicts, empty proofs and unsupported independence", t => {
  const p = project(t);
  p.save("gates", { hard: [], reviews: [audit, { ...audit, id: "adversarial" }] });
  p.cli(...done);
  const gl = p.state().giliran.id;
  const base = reviewProof(p);
  const declaration = { ...report, risk: "standard", reviewer: "independent", critical: 0, high: 0,
    missing: [], findings: [], residual_risks: [] };
  const line = (patch = {}) => "\nadversarial: " + JSON.stringify({ ...declaration, ...patch });
  for (const v of [
    base + line({ status: "REJECT" }), base + line({ status: "BLOCKED" }), base + line({ missing: ["runtime"] }),
    base + line({ findings: ["HIGH: transaction loss"] }), base + line({ evidence: [""] }),
    base + line({ risk: "deep" }), base + line({ verdict: "BLOCKED" }),
    base + line({ evidence: ["node check.cjs: fabricated"] }), base + line({ evidence: ["npm test -> exit 0"] }),
    base + line({ evidence: [...report.evidence, "node check.cjs -> exit 2"] }),
    base + line({ findings: ["P0 data loss unresolved"] }),
    base.replace('"PASS"', '"BLOCKED","status":"PASS"') + line(),
    base.split("\n")[0] + "\naudit: {}" + line(), base + line() + "\nREJECT"
  ]) {
    const result = p.run("cli", "done", gl, "--proof", v);
    assert.equal(result.status, 1, v + result.stdout);
    assert.equal(p.state().giliran.id, gl);
  }
  const pass = base + line();
  const reject = base + line({ status: "REJECT" });
  for (const alias of ["--verification", "--proof"])
    assert.equal(p.run("cli", "done", gl, "--proof", pass, alias, reject).status, 1);
  assert.match(p.rpc("mark_done", { id: gl, verification: pass, proof: reject }), /TOLAK/);
  assert.match(p.rpc("mark_done", { id: gl, verification: base + line({ risk: "deep" }) }), /BLOCKED/);
  assert.match(p.rpc("mark_done", { id: gl, verification: base + line() }), /independensi tidak diautentikasi/);
  assert.equal(p.state().history.at(-1).assurance, "declared");
  p.save("gates", { hard: [], reviews: [{ ...audit, independent: true }] });
  p.cli("status");
  assert.equal(p.run("cli", "done", p.state().giliran.id, "--proof", reviewProof(p)).status, 1);
  assert.match(p.job().text, /BLOCKED/);
});

test("B2 stale and competing reviews cannot publish success", async t => {
  const p = project(t);
  p.save("gates", { hard: [], reviews: [audit] });
  p.cli(...done);
  const gl = p.state().giliran.id;
  const v = reviewProof(p);
  const a = await p.pause(["done", gl, "--proof", v]);
  assert.match(p.rpc("mark_done", { id: gl, verification: v }), new RegExp(p.job().jobId));
  p.put("code.js", "edited during review");
  assert.equal(await a.resume(), 1);
  assert.equal(p.job().status, "failed");
  assert.deepEqual(p.state().giliran.coverage, [id]);
  assert.ok(!p.state().history.some((h: { gate?: string }) => h.gate === gl));
});

test("B2 interrupted rechecks retain coverage, never restore a challenged task on retry", async t => {
  const p = project(t);
  p.save("gates", { hard: [], reviews: [audit] });
  p.cli(...done);
  const gl = p.state().giliran.id;
  const a = await p.pause(["done", gl, "--proof", reviewProof(p)]);
  a.proc.kill();
  await a.exit;
  p.put("release", "");
  assert.equal(p.run("cli", "verify-status").status, 1);
  assert.equal(p.state().tasks[id].evidence.status, "interrupted");
  assert.deepEqual(p.state().giliran.coverage, [id]);
  p.cli("done", gl, "--proof", reviewProof(p));
  assert.deepEqual(p.state().history.at(-1).cek, [id + "=OK"]);
  assert.equal(p.state().doneTasks, 0);
  assert.match(p.cli("next"), /T-001/);
});

test("B2 human skip releases dispatch but cannot certify review", t => {
  const p = project(t);
  fourTasks(p);
  p.save("gates", { hard: [], reviews: [audit], limits: { fullEvery: 1 } });
  p.cli(...done);
  p.cli("failed", "GILIRAN-1", "--reason", "decision required");
  assert.equal(p.run("giliran", "--lewati").status, 0);
  assert.equal(p.state().history.at(-1).assurance, "skipped");
  assert.match(p.cli("status"), /BLOCKED.*dilewati/);
  assert.match(p.cli("next"), /T-002/);
  p.cli("done", "T-002", "--proof", proof);
  assert.deepEqual(p.state().giliran.coverage, [id, "T-002"]);
});

test("B2 shared command preserves the verification runner's file-backed stdout", t => {
  const p = project(t);
  p.put("check.cjs", "if(require('fs').fstatSync(1).isFile()) process.exit(4)");
  for (const dedupeCommands of [true, false]) {
    p.save("gates", { hard: [check], reviews: [], limits: { dedupeCommands } });
    assert.equal(p.run("cli", ...done).status, 1);
    const row = p.state().tasks[id].gate.verify.hasil[0];
    assert.equal(row.code, 4);
    assert.equal(Boolean(row.cached), dedupeCommands);
  }
});

test("B2 a self-mutating check cannot lend its previous success", t => {
  const p = project(t);
  p.put("code.js", "ok");
  p.put("check.cjs", "const fs=require('fs'); if(fs.readFileSync('code.js','utf8')!=='ok') process.exit(9); fs.writeFileSync('code.js','bad')");
  p.save("gates", { hard: [check], reviews: [] });
  assert.equal(p.run("cli", ...done).status, 1);
  assert.equal(p.state().tasks[id].gate.hard[0].code, 0);
  assert.equal(p.state().tasks[id].gate.verify.hasil[0].code, 9);
});

test("B2 implicit inputs and final human waivers prevent a stale approval", t => {
  const p = project(t);
  fs.mkdirSync(p.file("dist"));
  p.put("dist/input.txt", "before");
  p.put("check.cjs", "console.log(require('fs').readFileSync('dist/input.txt','utf8'))");
  p.save("gates", { hard: [], reviews: [audit] });
  p.cli(...done);
  const v = reviewProof(p);
  p.put("dist/input.txt", "after");
  assert.equal(p.run("cli", "done", "GILIRAN-1", "--proof", v).status, 1);
  assert.match(p.job().text, /candidate/);
  assert.equal(p.run("giliran", "--lewati").status, 0);
  assert.match(p.cli("next"), /BLOCKED/);
});

test("B2 app and Supervisor both keep inherited reviews pending on legacy green", t => {
  const p = project(t);
  p.save("gates", { hard: [] });
  p.cli(...done);
  const state = p.state();
  delete state.giliran;
  delete state.tasks[id].pendingReview;
  state.history.push({ gate: "GILIRAN-1", from: id, to: id, cek: [id + "=OK"], out: "audit: {}" });
  p.save("state", state);
  projectEvidence(p.root, p.read("plan"), state);
  p.cli("status");
  assert.deepEqual(state.giliran.coverage, [id]);
  assert.deepEqual(state.giliran.langkah, p.state().giliran.langkah);
  assert.equal(state.tasks[id].pendingReview, true);
});

test("B2 a final failed task schedules review of the earlier completed task only", t => {
  const p = project(t);
  const plan = p.read("plan");
  plan.tasks.tasks.push({ ...plan.tasks.tasks[0], id: "T-002" });
  p.save("plan", plan);
  p.save("gates", { hard: [], reviews: [audit] });
  p.cli(...done);
  p.cli("failed", "T-002", "--reason", "failure");
  assert.deepEqual(p.state().giliran.coverage, [id]);
  assert.match(p.cli("status"), /Ambil kartu GILIRAN-1/);
  assert.match(p.cli("next"), /GILIRAN-1.*cek ulang/);
  p.cli("done", "GILIRAN-1", "--proof", reviewProof(p));
  assert.equal(p.state().tasks["T-002"].status, "gagal");
  assert.match(p.cli("next"), /cli retry T-002/);
});

test("a periodic receipt cannot become final by removing unfinished tasks", t => {
  const p = project(t);
  fourTasks(p);
  p.save("gates", { hard: [], reviews: [audit], limits: { fullEvery: 1, maxCalls: 4 } });
  p.cli(...done);
  p.cli("done", "GILIRAN-1", "--proof", reviewProof(p));
  assert.equal(p.state().history.at(-1).final, false);
  const plan = p.read("plan");
  plan.tasks.tasks.splice(1);
  p.save("plan", plan);
  p.put("check.cjs", "process.exit(9)");
  const observe = () => {
    const state = p.state();
    return diskDelivery(state, projectEvidence(p.root, p.read("plan"), state));
  };
  assert.equal(observe().reasonCode, "review_pending");
  assert.match(p.cli("status"), /Menunggu GILIRAN-2/);
  assert.match(p.cli("next"), /GILIRAN-2.*cek ulang/);
  p.put("check.cjs", "console.log('pass')");
  p.cli("done", "GILIRAN-2", "--proof", reviewProof(p));
  assert.equal(observe().reasonCode, "completed");
  assert.match(p.cli("next"), /maxCalls.*Proyek terverifikasi/);
  assert.equal(p.state().mcpCalls, 4);
});
