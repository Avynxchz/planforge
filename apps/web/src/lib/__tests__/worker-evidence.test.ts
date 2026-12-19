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
  p.cli("done", gl, "--proof", "audit: all steps checked");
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
  const review = ["done", gl, "--proof", "audit: tested all checks"];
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
  const a = await p.pause(["done", gl.id, "--proof", "audit: all checks tested"]);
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
