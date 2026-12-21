import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { buildWorkerV2SupervisorScript } from "../plan-engine/worker-v2.ts";

function fixture(t: TestContext, autoCommit = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pf-ownership-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const file = (name: string) => path.join(root, name);
  const put = (name: string, body: string) => fs.writeFileSync(file(name), body);
  const read = (name: string) => fs.readFileSync(file(name), "utf8");
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  const cli = (...args: string[]) => {
    const r = spawnSync(process.execPath, ["worker.mjs", "cli", ...args], { cwd: root, encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return r.stdout;
  };
  const done = (...files: string[]) => {
    const output = cli("done", "T-001", "--proof", "node check.cjs -> pass", ...files.flatMap(f => ["--file", f]));
    const job = JSON.parse(read(".planforge/verify-job.json"));
    const entry = JSON.parse(read(".planforge/state.json")).tasks["T-001"];
    assert.equal(job.status, "done");
    assert.equal(entry.status, "selesai");
    assert.equal(entry.gate.verify.pass, true);
    assert.deepEqual(entry.git, job.git);
    assert.ok(output.includes("Git: " + job.git.status));
    return job.git;
  };
  fs.mkdirSync(file(".planforge"));
  fs.copyFileSync("../../worker.mjs", file(".planforge/worker-core.mjs"));
  put("worker.mjs", buildWorkerV2SupervisorScript());
  const task = {
    id: "T-001", title: "Test ownership", layer: "data", ui: false, depends_on: [],
    verification: "node check.cjs", files_or_areas: ["code.js", "notes.md", "new file.js", ".env.test", "draft.txt", "src"]
  };
  put(".planforge/plan.json", JSON.stringify({ prd: {}, tasks: { tasks: [task] } }));
  put(".planforge/gates.json", JSON.stringify({ hard: [], reviews: [], limits: { autoCommit } }));
  put("check.cjs", 'console.log("pass")\n');
  put("notes.md", "original\n");
  put("code.js", "base\n");
  put("other.txt", "original\n");
  git("init", "-q");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "test@example.invalid");
  git("config", "core.autocrlf", "false");
  git("config", "commit.gpgsign", "false");
  git("add", ".");
  git("commit", "-qm", "old T-001: unrelated subject");
  const start = git("rev-parse", "HEAD");
  return { root, git, read, put, cli, done, start };
}

test("unchanged human draft and metadata alone never become task delivery, even with a matching old subject", t => {
  const { put, cli, git, done, start } = fixture(t);
  put("notes.md", "human private draft\n");
  const before = git("diff", "--", "notes.md");
  cli("next");
  assert.equal(done("notes.md").status, "ownership_conflict");
  assert.equal(git("rev-parse", "HEAD"), start);
  assert.equal(git("show", ":notes.md"), "original\n");
  assert.equal(git("diff", "--", "notes.md"), before);
  assert.equal(git("diff", "--cached"), "");
});

test("resumed task commits only claimed clean-start files, preserving human index, unstaged diff and untracked work", t => {
  const { put, cli, git, read, done } = fixture(t);
  put("notes.md", "human staged\n");
  git("add", "notes.md");
  put("notes.md", "human staged\nmore human\n");
  put("other.txt", "human unstaged\n");
  put("draft.txt", "untracked\n");
  const index = git("diff", "--cached", "--binary");
  const unstaged = git("diff", "--binary");
  cli("next");
  put("code.js", "task\n");
  put("new file.js", "new\n");
  put("unrelated.js", "concurrent human\n");
  put(".env.local", "fixture\n");
  cli("blocked", "T-001", "--reason", "fixture interrupt");
  cli("retry", "T-001");
  cli("next");
  const delivery = done("code.js", "new file.js");
  assert.equal(delivery.status, "committed");
  assert.equal(git("rev-parse", "HEAD").trim(), delivery.sha);
  assert.equal(git("show", "--format=", "--name-only", "HEAD"), "code.js\nnew file.js\n");
  assert.equal(git("show", "HEAD:code.js"), "task\n");
  assert.equal(git("show", "HEAD:new file.js"), "new\n");
  assert.equal(git("diff", "--cached", "--binary"), index);
  assert.equal(git("diff", "--binary"), unstaged);
  assert.equal(git("show", ":notes.md"), "human staged\n");
  assert.equal(git("show", "HEAD:notes.md"), "original\n");
  for (const f of ["draft.txt", "unrelated.js", ".env.local"]) assert.equal(git("ls-files", "--", f), "");
  const replay = done("code.js", "new file.js");
  assert.equal(replay.replayed, true);
  assert.equal(replay.status, "committed");
  assert.equal(replay.sha, delivery.sha);
  assert.equal(git("rev-parse", "HEAD").trim(), delivery.sha);
  assert.equal(git("diff", "--cached", "--binary"), index);
  assert.equal(read("draft.txt"), "untracked\n");
  assert.equal(read("unrelated.js"), "concurrent human\n");
});

test("mixed ownership, staging after dispatch, untracked baseline and sensitive files veto a claim", t => {
  const { put, cli, git, done, start, read } = fixture(t);
  put("notes.md", "human\n");
  put("draft.txt", "human\n");
  cli("next");
  put("notes.md", "human\nagent\n");
  put("draft.txt", "human\nagent\n");
  put("code.js", "human staged after next\n");
  git("add", "code.js");
  put("code.js", "agent\n");
  put(".env.test", "fixture\n");
  put("outside.js", "concurrent human\n");
  const index = git("diff", "--cached");
  put("new file.js", "-----BEGIN OPENSSH PRIVATE KEY-----");
  for (const name of ["notes.md", "draft.txt", "code.js", ".env.test", "outside.js", "new file.js"]) {
    assert.equal(done(name).status, "ownership_conflict", name);
  }
  assert.equal(git("rev-parse", "HEAD"), start);
  assert.equal(git("diff", "--cached"), index);
  assert.equal(read("notes.md"), "human\nagent\n");
  assert.equal(read("code.js"), "agent\n");
});

test("no claim, no baseline or changed contents during verification hold Git delivery", t => {
  const { put, cli, git, done, start, read } = fixture(t);
  put("check.cjs", 'require("node:fs").appendFileSync("code.js","concurrent\\n");console.log("pass")');
  cli("next");
  put("code.js", "agent\n");
  assert.equal(done().status, "ownership_conflict");
  assert.equal(done("code.js").status, "ownership_conflict");
  assert.match(read("code.js"), /concurrent/);
  put("check.cjs", 'console.log("pass")');
  assert.equal(done("code.js").status, "ownership_conflict", "replay must not absorb the concurrent edit");
  put(".planforge/task-snapshots.json", "{}");
  put("code.js", "agent\nconcurrent\n");
  assert.equal(done("code.js").status, "ownership_conflict");
  assert.equal(git("rev-parse", "HEAD"), start);
  assert.equal(git("diff", "--cached"), "");
});

for (const status of ["disabled", "unavailable", "failed"]) {
  test("verification survives Git " + status + " without a fabricated SHA or leaked staging", t => {
    const { put, cli, git, done, start, root } = fixture(t, status !== "disabled");
    if (status === "unavailable") fs.renameSync(path.join(root, ".git"), path.join(root, "saved-git"));
    cli("next");
    put("code.js", "agent\n");
    if (status === "failed") {
      git("config", "core.hooksPath", ".git/hooks");
      put(".git/hooks/pre-commit", "#!/bin/sh\nexit 1\n");
      fs.chmodSync(path.join(root, ".git/hooks/pre-commit"), 0o755);
    }
    assert.deepEqual(done("code.js"), { status });
    if (status === "unavailable") fs.renameSync(path.join(root, "saved-git"), path.join(root, ".git"));
    assert.equal(git("rev-parse", "HEAD"), start);
    assert.equal(git("diff", "--cached"), "");
    if (status === "failed") {
      fs.unlinkSync(path.join(root, ".git/hooks/pre-commit"));
      assert.equal(done("code.js").status, "committed");
      assert.equal(git("show", "HEAD:code.js"), "agent\n");
    }
  });
}

test("a real hook adding human work cannot publish it or change the user index", t => {
  const { put, git, cli, done, start, root } = fixture(t);
  git("config", "core.hooksPath", ".git/hooks");
  put(".git/hooks/pre-commit", "#!/bin/sh\ngit add notes.md\n");
  fs.chmodSync(path.join(root, ".git/hooks/pre-commit"), 0o755);
  put("notes.md", "private\n");
  cli("next");
  put("code.js", "agent\n");
  assert.equal(done("code.js").status, "failed");
  assert.equal(git("rev-parse", "HEAD"), start);
  assert.equal(git("diff", "--cached"), "");
  assert.equal(git("show", ":notes.md"), "original\n");
});

test("path collisions cannot drop staged descendants or ancestors", t => {
  for (const parentFirst of [true, false]) {
    const { put, cli, git, done, start, root } = fixture(t);
    const staged = parentFirst ? "src" : "src/draft.md";
    const claim = parentFirst ? "src/code.js" : "src";
    if (!parentFirst) fs.mkdirSync(path.join(root, "src"));
    put(staged, "human\n");
    git("add", staged);
    const entries = git("ls-files", "-s");
    cli("next");
    fs.unlinkSync(path.join(root, staged));
    if (parentFirst) fs.mkdirSync(path.join(root, "src"));
    else fs.rmdirSync(path.join(root, "src"));
    put(claim, "agent\n");
    assert.equal(done(claim).status, "ownership_conflict");
    assert.equal(git("ls-files", "-s"), entries);
    assert.equal(git("rev-parse", "HEAD"), start);
    assert.equal(git("show", ":" + staged), "human\n");
  }
});

test("a change to autoCommit during verification vetoes publication", t => {
  const { put, cli, git, done, start } = fixture(t);
  put("check.cjs", 'require("node:fs").writeFileSync(".planforge/gates.json", JSON.stringify({ limits: { autoCommit: false } })); console.log("pass")');
  cli("next");
  put("code.js", "agent\n");
  assert.equal(done("code.js").status, "disabled");
  assert.equal(git("rev-parse", "HEAD"), start);
  assert.equal(git("diff", "--cached"), "");
});

test("an index made read-only by a hook cannot leave a staged reversal", t => {
  const { root, put, git, cli, done, start } = fixture(t);
  git("config", "core.hooksPath", ".git/hooks");
  put(".git/hooks/pre-commit", "#!/bin/sh\nchmod -w .git/index || exit 1\n");
  fs.chmodSync(path.join(root, ".git/hooks/pre-commit"), 0o755);
  cli("next");
  put("code.js", "agent\n");
  const work = git("diff", "--binary");
  try {
    assert.equal(done("code.js").status, "failed");
    assert.equal(git("rev-parse", "HEAD"), start);
    assert.equal(git("show", ":code.js"), "base\n");
    assert.equal(git("diff", "--cached"), "");
    assert.equal(git("diff", "--binary"), work);
  } finally {
    fs.chmodSync(path.join(root, ".git/index"), 0o644);
  }
});

test("a concurrent ledger edit remains intact and requires a retry, even with green verification", t => {
  const { put, cli, git, read, root, start } = fixture(t);
  put("check.cjs", 'const fs=require("node:fs"), file=".planforge/state.json"; const state=JSON.parse(fs.readFileSync(file)); state.userData="keep"; fs.writeFileSync(file,JSON.stringify(state)); console.log("pass")');
  cli("next");
  put("code.js", "agent\n");
  const result = spawnSync(process.execPath, ["worker.mjs", "cli", "done", "T-001", "--proof", "node check.cjs -> pass", "--file", "code.js"], { cwd: root, encoding: "utf8", windowsHide: true });
  assert.equal(result.status, 1);
  const job = JSON.parse(read(".planforge/verify-job.json"));
  assert.equal(job.phase, "ledger");
  assert.equal(job.verified, true);
  assert.equal(job.git.status, "ownership_conflict");
  assert.doesNotMatch(result.stdout, /DITERIMA|LANJUT OTOMATIS/);
  assert.equal(JSON.parse(read(".planforge/state.json")).userData, "keep");
  assert.equal(git("rev-parse", "HEAD"), start);
});
