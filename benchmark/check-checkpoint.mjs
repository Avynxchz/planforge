import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Recreate the working-tree layout expected by both frozen runners.
const root = process.cwd();
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const base = JSON.parse(readFileSync("benchmark/freeze.json")).head;
const head = git("rev-parse", "HEAD");
const dir = mkdtempSync(join(tmpdir(), "pf-checkpoint-"));
git("clone", "--quiet", "--no-checkout", "--local", root, dir);
git("-C", dir, "config", "core.autocrlf", "false");
git("-C", dir, "checkout", "--quiet", "--detach", base);
const crlf = new Set(JSON.parse(readFileSync("benchmark/candidate-crlf.json")));
for (const path of git("diff", "--name-only", base, head, "--", "apps/web").split("\n")) {
  const source = execFileSync("git", ["show", head + ":" + path], { encoding: "utf8" });
  writeFileSync(join(dir, path), crlf.has(path) ? source.replaceAll("\n", "\r\n") : source);
}
cpSync("benchmark", join(dir, "benchmark"), { recursive: true });
console.log(dir);
for (const script of ["benchmark/run.mjs", "benchmark/cloud-03.3/run.mjs"]) {
  execFileSync(process.execPath, [script], { cwd: dir, stdio: "inherit" });
}
