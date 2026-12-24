// Cloud coordinator. Run at repository root. Never launch submitted code here.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, relative, isAbsolute, sep } from "node:path";

const sha = b => createHash("sha256").update(b).digest("hex");
const read = p => readFileSync(p, "utf8").replaceAll("\r\n", "\n");
const readJson = p => JSON.parse(read(p));
const store = (p, data) => writeFileSync(p, data, { flag: "wx" });
const base = "benchmark/cloud-03.3";
const [mode = "check", folder, cell] = process.argv.slice(2);
const local = (...args) => JSON.parse(execFileSync(process.execPath, ["benchmark/run.mjs", ...args], { encoding: "utf8" }));
const inherited = local("forms"); // original candidate, order, ledger, evaluator and prompts verified
const plan = readJson(join(base, "protocol.json"));
assert.equal(inherited.protocol, plan.parent);
assert.equal(plan.version, "03.3");
assert.match(plan.seed, /^[0-9a-f]{20}$/);
assert.notEqual(plan.seed, inherited.seed);
const order = inherited.runs.map(r => r.id).sort((a, b) => sha(plan.seed + a).localeCompare(sha(plan.seed + b)));
assert.deepEqual(plan.order, order);
const files = Object.fromEntries(["README.md", "protocol.json", "preflight.json", "run.mjs", "replay.mjs"].map(p => [p, sha(read(join(base, p)))]));
const pre = readJson(join(base, "preflight.json"));
const manifest = { version: plan.version, parent: inherited.protocol, files };
const protocol = sha(JSON.stringify(manifest));
const freeze = join(base, "freeze.json");
assert.ok(["check", "freeze", "start"].includes(mode));
if (mode !== "check") {
  const dir = realpathSync(folder);
  const rel = relative(realpathSync("."), dir);
  assert.ok(isAbsolute(rel) || rel.startsWith(".." + sep));
  for (const [name, hash] of Object.entries(pre.privateScripts)) assert.equal(sha(readFileSync(join(dir, name))), hash, name);
  const path = join(dir, "series.json");
  if (mode === "freeze") {
    assert(!existsSync(freeze) && !existsSync(path));
    for (const k of ["candidate", "controls", "executor", "isolation", "handoff", "studio", "access"]) assert.equal(pre.checks[k], true, k);
    const series = { version: plan.version, protocol, seed: plan.seed, setup: inherited.setup, configuration: plan.configuration,
      runs: order.map(id => ({ ...inherited.runs.find(r => r.id === id), transfers: [], observedUsage: null })) };
    const text = JSON.stringify({ ...manifest, protocol, frozenAt: new Date().toISOString() }, null, 2) + "\n";
    store(join(dir, "freeze.json"), text);
    store(path, JSON.stringify(series, null, 2) + "\n");
    store(freeze, text);
  } else {
    assert.equal(read(join(dir, "freeze.json")), read(freeze));
    assert.equal(readJson(freeze).protocol, protocol);
    const series = readJson(path);
    assert.equal(series.protocol, protocol);
    assert.equal(series.seed, plan.seed);
    assert.deepEqual(series.configuration, plan.configuration);
    assert.deepEqual(series.runs.map(r => r.id), order);
    assert.deepEqual(series.setup.expertPreparation, inherited.setup.expertPreparation);
    assert.equal(series.runs.find(r => !["completed", "stopped"].includes(r.status))?.id, cell);
    const out = join(dir, cell);
    const prepared = local("prepare", cell);
    const body = read(join(prepared.dir, "README.md"));
    assert.equal(body, read("benchmark/" + cell.split("-")[0] + ".md"));
    mkdirSync(out); // exclusive start marker, no restart
    store(join(out, "README.md"), body);
    store(join(out, "request.txt"), prepared.prompt);
    if (!cell.endsWith("-C")) store(join(out, "prompt.txt"), prepared.prompt);
    console.log(cell, "request sha256", sha(prepared.prompt));
  }
}
const pinned = readJson(freeze);
assert.deepEqual(pinned, { ...manifest, protocol, frozenAt: pinned.frozenAt });
console.log(plan.version, protocol, pinned.frozenAt, order.join(" -> "));
