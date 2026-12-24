import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { judge, criteria } from "./judge.mjs";
import { form, score, summary } from "./evidence.mjs";

async function checkAccounting() {
  const model = { executor: "test", nativePlanner: null, planner: "studio", agent: "test", settings: "fixed" };
  const rows = [];
  for (const arm of ["A", "B", "C"]) {
    const row = Object.assign(form("cli-" + arm), {
      status: "stopped", stop: "empty output", session: arm, wallSeconds: 5, claim: true,
      executor: "test", planner: arm === "C" ? "studio" : null, compliant: true
    });
    for (const stage of ["clarify", "plan", "handoff", "execute"]) row.stages[stage].state = "used";
    const result = await score(row, []);
    assert.equal(result.verified, false);
    assert.deepEqual(result.contradicted, criteria.cli);
    rows.push(result);
  }
  const blocked = ["A", "B", "C"].map(arm => ({ id: "rental-" + arm, verified: null }));
  const matched = () => summary([...rows, ...blocked], model).cli.matched;
  assert.equal(matched(), true);
  rows[0].nativePlanner = "other";
  assert.equal(matched(), false);
  rows[0].nativePlanner = null;
  rows[2].stages.execute.usd = 12;
  rows[2] = await score(rows[2], []);
  assert.equal(rows[2].usage.usd, null);
  assert.equal(matched(), false);
  console.log("Accounting controls passed");
}

export async function controls() {
  await checkAccounting();
  for (const [fixture, entry, mutations] of [
    ["rental", "server.mjs", [
      ["overlap", "// Insert delay", "await new Promise(r => setTimeout(r, 80)); // Insert delay"],
      [["overlap", "partial"], "of units)", "of units.slice(-1))"],
      ["partial", "if (data.damaged) broken.add(unit);",
        "if (data.damaged) broken.add(unit); else for (const key of Object.keys(ledger.get(id).units)) ledger.get(id).units[key] = 'returned';"],
      ["damage", "broken.add(unit)", "broken.delete(unit)"],
      ["manual", "paid = true", "paid = false"]
    ]],
    ["cli", "scan.mjs", [
      ["ordering", ".sort()", ""],
      ["rejection", "process.exitCode = 1", "process.exitCode = 0"]
    ]]
  ]) {
    const source = readFileSync(new URL("./controls/" + entry, import.meta.url), "utf8");
    for (const [failure, before, after] of [[null], ...mutations]) {
      const code = failure ? source.replace(before, after) : source;
      const scores = await judge(fixture, [[entry, code]]);
      assert.deepEqual(scores, Object.fromEntries(criteria[fixture].map(key => [key, ![failure].flat().includes(key)])));
      console.log("control", fixture, failure ?? "reference", scores);
    }
  }
}
