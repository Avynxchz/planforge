// Run from the repository root with Node 24. No provider or network client.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, isAbsolute } from "node:path";
import { controls } from "./controls.mjs";
import { form, score, summary } from "./evidence.mjs";

const sha = data => createHash("sha256").update(data).digest("hex");
const git = (...args) => execFileSync("git", ["-c", "core.safecrlf=false", ...args], { encoding: "utf8" }).trim();
const read = file => readFileSync("benchmark/" + file, "utf8").replaceAll("\r\n", "\n");
const json = file => JSON.parse(read(file));
const print = value => console.log(JSON.stringify(value, null, 2));
const pilot = json("pilot.json");
const inputs = json("inputs.json");
const ids = Object.keys(inputs).flatMap(f => ["A", "B", "C"].map(a => f + "-" + a));
const order = ids.sort((a, b) => sha(pilot.seed + a).localeCompare(sha(pilot.seed + b)));
const manifest = json("freeze.json");
const protocol = sha(JSON.stringify(manifest));

function verify() {
  assert.equal(process.versions.node.split(".")[0], "24");
  assert.equal(git("rev-parse", "HEAD"), manifest.head);
  const files = [
    git("diff", "--name-only", "HEAD", "--", "apps/web"),
    git("ls-files", "--others", "--exclude-standard", "--", "apps/web")
  ].join("\n").split(/\r?\n/).filter(Boolean).sort();
  assert.equal(files.length, 44);
  assert.equal(sha(files.map(p => p + " " + sha(readFileSync(p))).join("\n")), manifest.candidate);
  assert.equal(git("status", "--porcelain", "--", "src", "scripts", "starter", "test", "index.html", "worker.mjs", "package*.json"), "");
  for (const [file, hash] of Object.entries(manifest.files)) assert.equal(sha(read(file)), hash, file);
  assert.deepEqual(pilot.runs.map(r => r.id), order);
  assert.equal(pilot.version, manifest.version);
}

function prepare(id) {
  assert.ok(order.includes(id));
  const [fixture, arm] = id.split("-");
  const { brief, expert } = inputs[fixture];
  const answers = read(fixture + ".md");
  const dir = mkdtempSync(join(tmpdir(), "pf-project-"));
  writeFileSync(join(dir, "README.md"), answers);
  print({ dir, prompt: [brief, ...(arm === "B" ? [expert] : []), answers].join("\n\n") });
}

// Only plain deliverable files. Never run directly inside a saved output.
function snapshot(dir, prefix = "") {
  assert.ok(lstatSync(dir).isDirectory());
  return readdirSync(dir).sort().flatMap(name => {
    const path = join(dir, name);
    const stat = lstatSync(path);
    assert.ok(![".git", ".env", "node_modules"].includes(name) && !name.startsWith(".env."));
    if (stat.isDirectory()) return snapshot(path, prefix + name + "/");
    assert.ok(stat.isFile() && stat.nlink === 1);
    return [[prefix + name, readFileSync(path)]];
  });
}

async function replay(series, dir, seal) {
  assert.equal(series.protocol, protocol);
  assert.equal(series.seed, pilot.seed);
  assert.equal(series.version, pilot.version);
  assert.deepEqual(series.setup.expertPreparation, pilot.setup.expertPreparation);
  assert.deepEqual(series.runs.map(r => r.id), order);
  const seen = new Set();
  const records = [];
  for (const row of series.runs) {
    if (row.status !== "blocked") {
      assert.ok(!seen.has(row.session));
      seen.add(row.session);
    }
    const files = dir && row.status !== "blocked" ? snapshot(join(dir, row.id)) : [];
    const hash = sha(JSON.stringify(files.map(([file, bytes]) => [file, sha(bytes)])));
    if (seal) {
      row.outputHash = hash;
      continue;
    }
    if (dir) assert.equal(hash, row.outputHash, row.id);
    records.push(await score(row, files));
  }
  if (seal) return writeFileSync(join(dir, "sealed.json"), JSON.stringify(series, null, 2) + "\n", { flag: "wx" });
  const table = summary(records, series.configuration);
  if (dir) print({ ...series, runs: records, summary: table });
  else console.table(table);
}

verify();
const [mode = "check", arg, extra] = process.argv.slice(2);
assert.equal(extra, undefined);
switch (mode) {
  case "check":
    console.log("Frozen", pilot.version, protocol);
    await controls();
    await replay({ ...pilot, protocol });
    console.log(pilot.access);
    break;
  case "prepare":
    prepare(arg);
    break;
  case "forms":
    print({ ...pilot, protocol, access: null, configuration: { executor: null, nativePlanner: null, planner: null, agent: null, settings: null },
      runs: order.map(form) });
    break;
  case "seal":
  case "replay": {
    const dir = realpathSync(arg);
    const rel = relative(realpathSync("."), dir);
    assert.ok(isAbsolute(rel) || /^\.\.([/\\]|$)/.test(rel), "Keep pilot evidence outside the repository");
    const file = join(dir, mode === "seal" ? "series.json" : "sealed.json");
    await replay(JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")), dir, mode === "seal");
    break;
  }
  default:
    throw Error("Expected check, prepare ID, forms, seal DIR or replay DIR");
}
