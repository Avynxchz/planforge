// Run with node --expose-gc apps/web/scripts/bench-roadmap.mjs [case]
import { createHash } from "node:crypto";
import { getDemoPlanV2 } from "../src/lib/plan-engine/demo.ts";
import { buildRoadmapGraphData } from "../src/lib/plan-engine/studio-helpers.ts";

const demo = getDemoPlanV2("pos-fnb");
function scaled(count, perFeature, distinct = false) {
  const features = Array.from({ length: count }, (_, i) => {
    const code = String(i + 1).padStart(3, "0");
    return { ...demo.prd.features[i % 3], id: `F-${code}`, name: `Order workflow ${code}` };
  });
  const milestones = Array.from({ length: Math.ceil(count / 5) }, (_, i) => ({
    ...demo.roadmap.milestones[0], id: `M-${i + 1}`, order: i + 1,
    feature_refs: features.slice(i * 5, i * 5 + 5).map(f => f.name)
  }));
  const tasks = Array.from({ length: count * perFeature }, (_, i) => {
    const index = i % count;
    const name = features[index].name;
    return {
      ...demo.tasks.tasks[i % demo.tasks.tasks.length], id: `T-${i + 1}`,
      status: i % 3 ? "belum mulai" : "selesai",
      feature: distinct ? `${name} / step ${i}` : name,
      milestone_ref: milestones[Math.floor(index / 5)].id
    };
  });
  return { prd: { ...demo.prd, features }, roadmap: { ...demo.roadmap, milestones }, tasks: { tasks } };
}

const cases = {
  demo, medium: scaled(20, 5), large: scaled(100, 10),
  distinct: scaled(100, 10, true), dense: scaled(50, 40)
};
if (process.argv[2] && !Object.hasOwn(cases, process.argv[2])) throw Error("Unknown case");
for (const [name, plan] of Object.entries(cases)) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  const build = () => buildRoadmapGraphData(plan.prd, plan.roadmap, plan.tasks);
  const samples = name === "demo" ? 2000 : name === "medium" ? 500 : 120;
  for (let i = 0; i < 25; i++) build();
  global.gc?.();
  const times = [];
  let graph;
  const cpu = process.cpuUsage();
  for (let i = 0; i < samples; i++) {
    const start = performance.now();
    graph = build();
    times.push(performance.now() - start);
  }
  const { user, system } = process.cpuUsage(cpu);
  times.sort((a, b) => a - b);
  const percentile = p => +times[Math.ceil(samples * p) - 1].toFixed(4);
  console.log(JSON.stringify({
    name, samples, p50Ms: percentile(.5), p95Ms: percentile(.95),
    cpuMsPerCall: +((user + system) / 1000 / samples).toFixed(4),
    processPeakMiB: +(process.resourceUsage().maxRSS / 1024).toFixed(1),
    sha256: createHash("sha256").update(JSON.stringify(graph)).digest("hex")
  }));
}
