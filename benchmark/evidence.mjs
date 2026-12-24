import assert from "node:assert/strict";
import { criteria, judge } from "./judge.mjs";

const usage = ["calls", "inputTokens", "outputTokens", "usd", "retries", "timeouts"];
const stages = ["clarify", "plan", "repair", "handoff", "execute", "verify"];
const keyed = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));
const nullable = keys => keyed(keys, () => null);

export function form(id) {
  const [fixture] = id.split("-");
  return {
    id, status: "blocked", stop: null, session: null, wallSeconds: null, compliant: null,
    executor: null, nativePlanner: null, planner: null, rate: null, access: null, deviation: null, productDefect: null,
    human: { observed: false, ...nullable(["activeSeconds", "clarifications", "corrections", "transfers"]) },
    simulatedClarifications: null,
    stages: keyed(stages, () => ({ ...nullable(usage), state: "unknown" })),
    claim: null,
    requirements: keyed(criteria[fixture], () => ({
      interpretation: null, plan: null, handoff: null, firstLoss: null, evidence: null, claimed: null
    }))
  };
}

function count(value, decimal = false) {
  assert.ok(value === null || (Number.isFinite(value) && value >= 0 && (decimal || Number.isInteger(value))));
}
function totals(row) {
  return keyed(usage, field => {
    let sum = 0;
    for (const stage of stages) {
      const record = row.stages[stage];
      assert.ok(["used", "unused", "unknown"].includes(record.state));
      const n = record[field];
      count(n, field === "usd");
      if (record.state === "unused") assert.ok(n === null || n === 0);
      else if (record.state === "unknown" || n === null) sum = null;
      else if (sum !== null) sum += n;
    }
    return sum;
  });
}

export async function score(row, files) {
  const [fixture, arm] = row.id.split("-");
  const keys = criteria[fixture];
  if (row.status === "blocked") {
    assert.equal(files.length, 0);
    assert.ok(row.session == null && row.wallSeconds == null);
    if (row.stages) assert.deepEqual(row.stages, form(row.id).stages);
    return { ...form(row.id), ...row, scores: nullable(keys), verified: null, contradicted: null, usage: nullable(usage) };
  }
  assert.ok(["stopped", "completed"].includes(row.status) && row.stop && row.session);
  count(row.wallSeconds, true);
  count(row.simulatedClarifications);
  assert.equal(typeof row.human.observed, "boolean");
  for (const field of ["activeSeconds", "clarifications", "corrections", "transfers"]) count(row.human[field], field === "activeSeconds");
  if (!row.human.observed) assert.equal(row.human.activeSeconds, null);
  const usageTotal = totals(row);
  assert.ok([null, true, false].includes(row.claim));
  const scores = files.length ? await judge(fixture, files) : keyed(keys, () => false);
  const failed = keys.filter(k => !scores[k]);
  for (const key of keys) {
    const req = row.requirements[key];
    for (const stage of ["interpretation", "plan", "handoff"]) {
      assert.ok([null, "absent", "present", "omitted"].includes(req[stage]));
    }
    assert.ok([null, true, false].includes(req.claimed));
    assert.ok([null, "interpretation", "plan", "handoff", "implementation", "verification"].includes(req.firstLoss));
    if (req.firstLoss || ["interpretation", "plan", "handoff"].some(s => ["present", "omitted"].includes(req[s]))) assert.ok(req.evidence);
  }
  const contradicted = failed.filter(k => row.claim || row.requirements[k].claimed);
  return { ...row, scores, verified: !failed.length, contradicted, usage: usageTotal,
    withinProtocol: Boolean(row.compliant === true && !row.deviation && row.wallSeconds > 0 && row.wallSeconds <= 1800 &&
      row.executor && row.stages.execute.state === "used" && (arm !== "C" ? row.planner === null : (row.planner &&
        ["clarify", "plan", "handoff"].every(s => row.stages[s].state === "used"))) &&
      !stages.some(s => row.stages[s].usd > 0)) };
}

export function summary(rows, configuration) {
  return keyed(Object.keys(criteria), fixture => {
    const cells = rows.filter(r => r.id.startsWith(fixture + "-"));
    const measured = cells.filter(r => r.verified !== null);
    const matched = Boolean(configuration?.agent && configuration.settings && measured.length === 3 &&
      measured.every(r => r.withinProtocol && r.executor === configuration.executor && r.nativePlanner === configuration.nativePlanner &&
        (!r.id.endsWith("-C") || r.planner === configuration.planner)));
    return {
      matched, measured: measured.length + "/3", verified: measured.filter(r => r.verified).length + "/" + measured.length,
      ...keyed(["A", "B", "C"], arm => {
        const cell = cells.find(r => r.id.endsWith("-" + arm));
        return cell.verified === null ? "BLOCKED" : (cell.verified ? "PASS " : "FAIL ") +
          Object.values(cell.scores).filter(Boolean).length + "/" + criteria[fixture].length;
      })
    };
  });
}
