import assert from "node:assert/strict";
import test from "node:test";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import {
  buildCopyableTaskPrompt,
  buildFolderTreeNodes,
  buildRoadmapGraphData,
  exportPrdToMarkdown,
  formatFolderTreeText
} from "../plan-engine/studio-helpers.ts";

test("phase4 folder tree: builds sorted nested tree and ASCII text export", () => {
  const entries = [
    { path: "src/app/page.tsx", purpose: "Layar utama" },
    { path: "src/app/api/menu/route.ts", purpose: "API menu" },
    { path: "src/db/schema.ts", purpose: "Skema Drizzle" },
    { path: "package.json", purpose: "Manifest proyek" }
  ];

  const tree = buildFolderTreeNodes(entries);
  assert.equal(tree.length, 2);
  // Directories sort before files
  assert.equal(tree[0].name, "src");
  assert.equal(tree[0].isDir, true);
  assert.equal(tree[1].name, "package.json");
  assert.equal(tree[1].isDir, false);
  assert.equal(tree[1].purpose, "Manifest proyek");

  const ascii = formatFolderTreeText(tree);
  assert.ok(ascii.includes("src/"));
  assert.ok(ascii.includes("route.ts  # API menu"));
  assert.ok(ascii.includes("package.json  # Manifest proyek"));
});

test("phase4 roadmap graph: builds root -> milestone -> feature DAG with live task stats", () => {
  const fnb = getDemoPlanV2("pos-fnb");
  assert.ok(fnb.prd && fnb.roadmap && fnb.tasks);

  // Mark one task completed to verify live counter
  const modifiedTasks = {
    tasks: fnb.tasks.tasks.map((t, idx) =>
      idx === 0 ? { ...t, status: "selesai" as const } : t
    )
  };

  const graph = buildRoadmapGraphData(fnb.prd, fnb.roadmap, modifiedTasks);
  const root = graph.nodes.find((n) => n.data.kind === "root");
  const milestones = graph.nodes.filter((n) => n.data.kind === "milestone");
  const features = graph.nodes.filter((n) => n.data.kind === "feature");

  assert.ok(root, "Root node must exist");
  assert.equal(root.data.doneTasks, 1);
  assert.equal(root.data.totalTasks, modifiedTasks.tasks.length);
  assert.equal(milestones.length, fnb.roadmap.milestones.length);
  assert.equal(features.length, fnb.prd.features.length);
  assert.ok(graph.edges.length >= milestones.length + features.length);
});

test("roadmap counts a task once per milestone while retaining all matching features", () => {
  const { prd, roadmap, tasks } = getDemoPlanV2("pos-fnb");
  assert.ok(prd && roadmap && tasks);
  prd.features = ["Cart", "Cart History", "Billing"].map((name, i) => ({
    ...prd.features[i], name
  }));
  roadmap.milestones = [
    { ...roadmap.milestones[1], order: 2, feature_refs: ["billing"] },
    { ...roadmap.milestones[0], order: 1, feature_refs: [" CART "] }
  ];
  tasks.tasks = [
    { ...tasks.tasks[0], feature: "Cart  History", milestone_ref: " m-001 ", status: "selesai" },
    { ...tasks.tasks[1], feature: "cart history", milestone_ref: "M-002", status: "belum mulai" },
    { ...tasks.tasks[2], feature: " f-003 ", milestone_ref: "M-001", status: "selesai" },
    { ...tasks.tasks[3], feature: " ", milestone_ref: "m-002", status: "selesai" }
  ];
  const graph = buildRoadmapGraphData(prd, roadmap, tasks);
  assert.deepEqual(graph.nodes.map(({ data: d }) => [d.id, d.doneTasks, d.totalTasks]), [
    ["root-project", 3, 4], ["M-001", 2, 3], ["F-001", 1, 2],
    ["F-002", 1, 2], ["M-002", 2, 3], ["F-003", 1, 1]
  ]);
  assert.deepEqual(graph.edges.map(e => e.animated), [true, true, true, true, false]);

  tasks.tasks[1].status = "selesai";
  const flat = buildRoadmapGraphData(prd, null, tasks);
  assert.deepEqual(flat.nodes.map(({ data: d }) => [d.id, d.doneTasks, d.totalTasks]), [
    ["root-project", 4, 4], ["F-001", 2, 2], ["F-002", 2, 2], ["F-003", 1, 1]
  ]);
});

test("phase4 copyable task prompt & markdown PRD export: complete for both FnB and Game 3D", () => {
  const fnb = getDemoPlanV2("pos-fnb");
  const game = getDemoPlanV2("game-3d");
  assert.ok(fnb.prd && fnb.tasks && fnb.tasks.tasks.length > 0);
  assert.ok(game.prd);

  const prompt = buildCopyableTaskPrompt(fnb.tasks.tasks[0], fnb.prd, "Antigravity");
  assert.ok(prompt.includes(fnb.tasks.tasks[0].id));
  assert.ok(prompt.includes(fnb.prd.project_name));
  assert.ok(prompt.includes("Antigravity"));

  const fnbMd = exportPrdToMarkdown(fnb.prd);
  assert.ok(fnbMd.includes("```mermaid"));
  assert.ok(fnbMd.includes("erDiagram"));
  assert.ok(fnbMd.includes("sequenceDiagram"));
  assert.ok(fnbMd.includes("/api/transactions"));

  const gameMd = exportPrdToMarkdown(game.prd);
  assert.ok(gameMd.includes("local_storage"));
  assert.ok(gameMd.includes("Local Storage Schema"));
});
