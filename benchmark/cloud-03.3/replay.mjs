// "seal" reads reviewed files only. "replay" belongs in the disposable offline grader.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, writeFileSync, realpathSync } from "node:fs";
import { join, relative, isAbsolute, sep } from "node:path";
import { score, summary } from "../evidence.mjs";

const sha = b => createHash("sha256").update(b).digest("hex");
const json = p => JSON.parse(readFileSync(p, "utf8"));
const [mode, folder, expected] = process.argv.slice(2);
assert.ok(["seal", "replay"].includes(mode));
const dir = realpathSync(folder);
const rel = relative(realpathSync("."), dir);
if (mode === "seal") assert.ok(isAbsolute(rel) || rel.startsWith(".." + sep));
else assert.equal(process.env.PILOT_ISOLATED_GRADER, "03.3");
const pinned = json("benchmark/cloud-03.3/freeze.json");
const { protocol, frozenAt, ...manifest } = pinned;
assert.ok(frozenAt && protocol === sha(JSON.stringify(manifest)));
assert.equal(protocol, expected);
const plan = json("benchmark/cloud-03.3/protocol.json");
const local = json("benchmark/freeze.json");
assert.equal(sha(JSON.stringify(local)), plan.parent);
for (const [file, hash] of Object.entries({ ...local.files, ...Object.fromEntries(
  Object.entries(manifest.files).map(([k, v]) => ["cloud-03.3/" + k, v])
)})) {
  assert.equal(sha(readFileSync(join("benchmark", file), "utf8").replaceAll("\r\n", "\n")), hash, file);
}
function snapshot(path, prefix = "") {
  assert.ok(lstatSync(path).isDirectory());
  return readdirSync(path).sort().flatMap(name => {
    assert.ok(![".git", "node_modules", ".env"].includes(name) && !name.startsWith(".env."));
    const file = join(path, name);
    const stat = lstatSync(file);
    if (stat.isDirectory()) return snapshot(file, prefix + name + "/");
    assert.ok(stat.isFile() && stat.nlink === 1);
    return [[prefix + name, readFileSync(file)]];
  });
}
const sealed = join(dir, "sealed.json");
const series = json(mode === "seal" ? join(dir, "series.json") : sealed);
assert.equal(series.protocol, protocol);
assert.equal(series.version, plan.version);
assert.equal(series.seed, plan.seed);
assert.deepEqual(series.configuration, plan.configuration);
assert.deepEqual(series.setup.expertPreparation, json("benchmark/pilot.json").setup.expertPreparation);
assert.deepEqual(series.runs.map(r => r.id), plan.order);
const sessions = new Set();
const inputs = series.runs.map(r => {
  assert.ok(["completed", "stopped"].includes(r.status) && r.session && !sessions.has(r.session));
  sessions.add(r.session);
  const files = snapshot(join(dir, "submitted", r.id));
  const hash = sha(JSON.stringify(files.map(([path, data]) => [path, sha(data)])));
  if (mode === "seal") r.outputHash = hash;
  else assert.equal(hash, r.outputHash, r.id);
  return files;
});
if (mode === "seal") {
  writeFileSync(sealed, JSON.stringify(series, null, 2) + "\n", { flag: "wx" });
  console.log("sealed", sha(readFileSync(sealed)));
} else {
  const rows = [];
  for (const [i, row] of series.runs.entries()) rows.push(await score(row, inputs[i]));
  console.log(JSON.stringify({ ...series, runs: rows, summary: summary(rows, series.configuration) }, null, 2));
}
