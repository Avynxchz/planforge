import assert from "node:assert/strict";
import test from "node:test";
import { consumeOpenAiSseStream } from "../plan-engine/ai-runner.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import { detectDomainPack, DOMAIN_PACKS } from "../plan-engine/domains.ts";
import { applyRepairPatchesV2, evaluatePlanHealthV2 } from "../plan-engine/health.ts";
import { buildErdMermaid, buildSequenceMermaid } from "../plan-engine/mermaid.ts";
import {
  applyDiscoveryAnswersV2,
  extractJson,
  mergeTaskChunksV2,
  normalizePlanV2,
  parsePlanBundle,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "../plan-engine/normalize.ts";
import { buildMasterSystemPrompt, buildRepairPrompt, buildStagePrompt } from "../plan-engine/prompts.ts";
import { listStarterBlueprints } from "../plan-engine/starters.ts";

test("domains: detects all 6 domain packs accurately from Indonesian & English ideas", () => {
  assert.equal(detectDomainPack("Aplikasi kasir warung FnB dengan QR menu offline-first"), "pos-fnb");
  assert.equal(detectDomainPack("Game 3D jelajah antariksa pakai Three.js dan WebGL"), "game-3d");
  assert.equal(detectDomainPack("Mobile app absensi karyawan pakai GPS dan selfie kamera Expo"), "mobile-app");
  assert.equal(detectDomainPack("Webapp booking lapangan padel dengan jadwal slot dan admin"), "web-fullstack");
  assert.equal(detectDomainPack("Bot Telegram automation webhook dan CLI scraper"), "ai-cli-api");
  assert.equal(detectDomainPack("Landing page portfolio studio arsitektur modern"), "landing-static");
  assert.equal(detectDomainPack("Aplikasi bebas", "", "game-3d"), "game-3d");
  assert.equal(Object.keys(DOMAIN_PACKS).length, 6);
  assert.equal(listStarterBlueprints().length, 5);
});

test("prompts: 3-layer modular prompt stays lean, domain-aware, and locks starter blueprint", () => {
  const sysGame = buildMasterSystemPrompt({
    idea: "Game 3D antariksa Three.js tanpa backend",
    domainPack: "auto",
    starterId: "static-3d-web"
  });
  assert.ok(sysGame.length < 3600, "Core system prompt should stay lean and focused");
  assert.match(sysGame, /game-3d/);
  assert.match(sysGame, /STARTER TERKUNCI: Starter Static Web/);

  const prdMsgs = buildStagePrompt(
    "prd",
    { idea: "Sistem kasir warung", domainPack: "pos-fnb", starterId: "monorepo-fnb" },
    { brief: getDemoPlanV2("pos-fnb").brief }
  );
  assert.equal(prdMsgs.length, 2);
  assert.match(prdMsgs[1].content, /snapshot/i);
  assert.match(prdMsgs[1].content, /Starter Monorepo/);
});

test("demo plans & mermaid: both pos-fnb and game-3d pass Smart Health v2 cleanly", () => {
  for (const domain of ["pos-fnb", "game-3d"] as const) {
    const demo = getDemoPlanV2(domain);
    const health = evaluatePlanHealthV2(demo);
    assert.equal(health.ready, true, `${domain} blockers: ${JSON.stringify(health.blockers)}`);
    assert.equal(health.blockers.length, 0);
    assert.equal(health.score, 100);

    const seq = buildSequenceMermaid(demo.prd);
    assert.match(seq, /^sequenceDiagram/);
    if (domain === "pos-fnb") {
      const erd = buildErdMermaid(demo.prd);
      assert.match(erd, /^erDiagram/);
      assert.match(erd, /transaction_items/);
    } else {
      assert.equal(buildErdMermaid(demo.prd), "");
      assert.ok((demo.prd?.local_storage_schema.length || 0) >= 2);
    }
  }
});

test("health v2: zero false positives on Next.js page.tsx/route.ts and Indonesian+English fields", () => {
  const demo = getDemoPlanV2("pos-fnb");
  // Next.js App Router naturally has multiple page.tsx and route.ts files + Indonesian prose with English code identifiers
  assert.ok(demo.tasks?.tasks.some((t) => t.files_or_areas.includes("src/app/page.tsx")));
  assert.ok(demo.tasks?.tasks.some((t) => t.files_or_areas.includes("src/app/menu/page.tsx")));
  demo.tasks!.tasks[0].acceptance_criteria.push("Field nama produk dan jumlah pesanan tampil dengan properti item.name dan item.quantity");
  const health = evaluatePlanHealthV2(demo);
  assert.equal(health.blockers.length, 0);
  assert.equal(health.ready, true);
});

test("health v2: catches Game 3D storage-desync, shallow schema, and starter conflicts", () => {
  // 1) Game 3D desync bug (like competitor's /p/a08422b08f89)
  const game = getDemoPlanV2("game-3d");
  game.tasks!.tasks.push({
    id: "T-003",
    title: "Buat endpoint API dan migrasi database untuk simpan skor",
    feature: "HUD & Progres Lokal",
    milestone_ref: "M-001",
    requirement_refs: ["R-002"],
    status: "belum mulai",
    priority: "penting",
    layer: "api",
    description: "Buat tabel database PostgreSQL dan route API backend.",
    files_or_areas: ["src/api/scores.ts"],
    acceptance_criteria: ["Skor tersimpan di DB"],
    verification: "npm test",
    agent_prompt: "Buat API skor",
    depends_on: ["T-002"],
    size: "M",
    agent_hint: ""
  });
  const gameHealth = evaluatePlanHealthV2(game);
  assert.equal(gameHealth.ready, false);
  assert.ok(gameHealth.blockers.some((b) => b.code === "storage-desync" && b.targetId === "T-003"));

  // 2) Shallow DB schema bug (table with 0 columns like Raf Store) + Starter conflict
  const pos = getDemoPlanV2("pos-fnb");
  pos.prd!.data_schema.push({ entity: "empty_table", description: "Tanpa kolom", fields: [], relations: [] });
  pos.prd!.tech_stack.push({ layer: "DB", decision: "MongoDB 7", rationale: "Test conflict", alternatives_rejected: [] });
  const posHealth = evaluatePlanHealthV2(pos, "nextjs-fullstack");
  assert.ok(posHealth.blockers.some((b) => b.code === "incomplete-schema" && b.targetId === "empty_table"));
  assert.ok(posHealth.blockers.some((b) => b.code === "starter-conflict"));
});

test("auto-repair cherry-pick rescue: keeps valid patch and skips broken sibling patch", () => {
  const game = getDemoPlanV2("game-3d");
  game.tasks!.tasks.push({
    id: "T-003",
    title: "Buat endpoint API simpan posisi pesawat",
    feature: "HUD & Progres Lokal",
    milestone_ref: "M-001",
    requirement_refs: ["R-002"],
    status: "belum mulai",
    priority: "penting",
    layer: "api",
    description: "Endpoint API untuk menyimpan state game ke database.",
    files_or_areas: ["src/api/state.ts"],
    acceptance_criteria: ["State tersimpan"],
    verification: "npm test",
    agent_prompt: "Simpan state",
    depends_on: ["T-002"],
    size: "S",
    agent_hint: ""
  });
  const beforeHealth = evaluatePlanHealthV2(game);
  assert.equal(beforeHealth.blockers.length, 1);

  const repairMsgs = buildRepairPrompt({ idea: "Game 3D" }, game, beforeHealth.blockers);
  assert.match(repairMsgs[1].content, /storage-desync/);

  // Fix the stale storage description without deleting the task or substituting its verification.
  const res = applyRepairPatchesV2(game, {
    patches: [
      { document: "tasks", collection: "tasks", action: "remove", target_id: "T-003" },
      { document: "tasks", collection: "tasks", action: "update", target_id: "T-003",
        object: { layer: "integration", title: "Simpan posisi pesawat", description: "Simpan posisi di localStorage." } },
      {
        document: "tasks",
        collection: "tasks",
        action: "update",
        target_id: "T-001",
        object: { verification: "buka browser lalu lihat tampilan 3D" }
      }
    ]
  });

  assert.equal(res.applied, 1);
  assert.equal(res.beforeBlockers, 1);
  assert.equal(res.afterBlockers, 0);
  assert.equal(res.health.ready, true);
  assert.equal(res.bundle.tasks?.tasks.length, 3);
  assert.equal(res.bundle.tasks?.tasks[0].verification, game.tasks!.tasks[0].verification);
  assert.equal(res.skipped.length, 2);
});

test("repair rejects a new blocker even when the same patch removes two old ones", () => {
  const plan = getDemoPlanV2("pos-fnb");
  const task = plan.tasks!.tasks[0];
  const requirement_refs = task.requirement_refs;
  task.verification = "";
  task.requirement_refs = ["R-999"];
  const before = evaluatePlanHealthV2(normalizePlanV2(plan).bundle);
  assert.ok(before.blockers.some(b => b.code === "unknown-task-req"));
  assert.ok(before.blockers.some(b => b.code === "empty-verification"));
  const result = applyRepairPatchesV2(plan, {
    patches: [{
      document: "tasks", collection: "tasks", action: "update", target_id: task.id,
      object: { verification: "buka browser", requirement_refs }
    }]
  });
  assert.equal(result.applied, 0);
  assert.deepEqual(result.health.blockers, before.blockers);
  assert.equal(result.bundle.tasks!.tasks[0].verification, "");
});

test("partial chat updates preserve missing documents and distinguish empty tasks from absent tasks", () => {
  const saved = getDemoPlanV2("pos-fnb");
  const update = { brief: false, prd: null, tasks: [] };
  const revised = parsePlanBundle(update, saved);
  assert.equal(revised.brief, saved.brief);
  assert.equal(revised.prd, saved.prd);
  assert.equal(revised.roadmap, saved.roadmap);
  assert.deepEqual(revised.tasks, { tasks: [] });
  assert.equal(parsePlanBundle({ tasks: null }, saved).tasks, saved.tasks);
  assert.equal(parsePlanBundle(update).prd, undefined);
  assert.deepEqual(parsePlanBundle({ tasks: saved.tasks!.tasks }), parsePlanBundle({ tasks: saved.tasks }));
});

test("chunk merge retains external and invalid references through normalization and never edits the source", () => {
  const first = parseTasksDoc([{ id: "t1" }]).tasks;
  const chunk = parseTasksDoc({ tasks: [{ id: "t8", depends_on: ["t1", "t99", "t8", "t1"] }] });
  const tasks = mergeTaskChunksV2(first, chunk.tasks);
  assert.deepEqual(tasks[1].depends_on, ["T-001", "T-099", "T-002"]);
  const { bundle } = normalizePlanV2({ brief: null, tasks: { tasks } });
  assert.equal(bundle.brief, null);
  assert.deepEqual(bundle.tasks!.tasks[1].depends_on, ["T-001", "T-099", "T-002"]);
  assert.ok(evaluatePlanHealthV2(bundle).blockers.some(b => b.code === "invalid-dependency"));
  assert.deepEqual(tasks[1].depends_on, ["T-001", "T-099", "T-002"]);
  assert.equal(chunk.tasks[0].id, "T-008");
  const sparse = parseTasksDoc([{ id: "t1" }, { id: "t3" }]).tasks;
  const resumed = mergeTaskChunksV2(sparse, parseTasksDoc([{ id: "t4", depends_on: ["t3"] }]).tasks);
  assert.equal(resumed[2].id, "T-004");
  assert.deepEqual(resumed[2].depends_on, ["T-003"]);
});

test("normalize: extractJson strips fences/trailing commas, merges task chunks, applies discovery answers", () => {
  const parsed = extractJson('Here is JSON:\n```json\n{"ok": true, "items": [1, 2,],}\n```') as {
    ok: boolean;
    items: number[];
  };
  assert.deepEqual(parsed, { ok: true, items: [1, 2] });

  const demo = getDemoPlanV2("pos-fnb");
  const answered = applyDiscoveryAnswersV2(demo.brief!, [{ question_id: "Q-001", answer: "Kasir warung ayam geprek, pakai buku tulis" }]);
  assert.equal(answered.user_answers[0].answer, "Kasir warung ayam geprek, pakai buku tulis");
  assert.ok(answered.defaults_chosen.some((d) => d.decision.includes("ayam geprek")));

  const merged = mergeTaskChunksV2(demo.tasks!.tasks.slice(0, 2), [
    { ...demo.tasks!.tasks[2], id: "T-001", depends_on: ["T-002"] },
    { ...demo.tasks!.tasks[3], id: "T-002", depends_on: ["T-001"] }
  ]);
  assert.deepEqual(
    merged.map((t) => t.id),
    ["T-001", "T-002", "T-003", "T-004"]
  );
  assert.deepEqual(merged[3].depends_on, ["T-003"]);

  const normalized = normalizePlanV2(demo);
  assert.equal(normalized.bundle.tasks?.tasks.length, 4);
});

test("resilient parsing: strips <think> blocks, inner backticks, and coerces noisy LLM PRD/Roadmap/Tasks JSON", () => {
  const withThink = `<think>Let me draft { "draft": true } carefully first.</think>
\`\`\`json
{
  "project_name": "Kopi Kilat",
  "agent_prompt": "Run \`\`\`npm test\`\`\` and verify"
}
\`\`\`
Note: see {notes} above.`;
  const extracted = extractJson(withThink) as { project_name: string; agent_prompt: string };
  assert.equal(extracted.project_name, "Kopi Kilat");
  assert.match(extracted.agent_prompt, /npm test/);

  const noisyPrd = parsePrdDoc({
    project_name: "Kopi Kilat",
    storage_mode: "localStorage",
    starter_note: null,
    requirements: [{ id: "r1", title: "Order", priority: "utama", scope: "Phase 2" }],
    features: [{ id: "f1", name: "Menu QR", priority: "CRITICAL", sub_features: ["Scan QR"] }],
    data_schema: [
      {
        entity: "orders",
        fields: [{ name: "id", type: "UUID", note: null }],
        relations: [{ target: "items", type: "one-to-many", via: "order_id" }]
      }
    ],
    local_storage_schema: [{ key: "cart", sample_json: { version: 1, items: [] } }],
    api_contracts: [
      {
        method: "post",
        path: "/api/orders",
        auth: "authenticated",
        request_body: { items: ["kopi"] },
        response_sample: { ok: true }
      },
      {
        method: "GET",
        path: "/api/menu",
        auth: "none",
        request_body: null,
        response_sample: null
      }
    ],
    risks: [{ risk: "Offline", impact: "tinggi", mitigation: "Cache" }]
  });
  assert.equal(noisyPrd.storage_mode, "local_storage");
  assert.equal(noisyPrd.requirements[0].priority, "must");
  assert.equal(noisyPrd.requirements[0].scope, "v2");
  assert.equal(noisyPrd.data_schema[0].relations[0].type, "1:N");
  assert.equal(noisyPrd.api_contracts[0].method, "POST");
  assert.equal(noisyPrd.api_contracts[0].auth, "user");
  assert.equal(noisyPrd.api_contracts[0].request_body, '{"items":["kopi"]}');
  assert.equal(noisyPrd.api_contracts[1].auth, "public");
  assert.equal(noisyPrd.local_storage_schema[0].sample_json, '{"version":1,"items":[]}');

  const noisyRoadmap = parseRoadmapDoc({
    milestones: [{ id: "m1", order: "2", title: "Launch", effort: "XL", feature_refs: ["Menu QR"] }]
  });
  assert.equal(noisyRoadmap.milestones[0].id, "M-001");
  assert.equal(noisyRoadmap.milestones[0].order, 2);
  assert.equal(noisyRoadmap.milestones[0].effort, "L");

  const noisyTasks = parseTasksDoc({
    tasks: [
      {
        id: "t1",
        title: "Build API",
        feature: "Menu QR",
        layer: "backend",
        size: "XL",
        depends_on: null
      }
    ]
  });
  assert.equal(noisyTasks.tasks[0].layer, "api");
  assert.equal(noisyTasks.tasks[0].size, "L");
  assert.deepEqual(noisyTasks.tasks[0].depends_on, []);
});

test("ai-runner SSE stream: handles keep-alive comments, reasoning tokens, and chunked JSON cleanly", async () => {
  const chunks = [
    ": OPENROUTER PROCESSING\n\n",
    'data: {"choices":[{"delta":{"reasoning_content":"thinking..."}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"{\\"project_name\\":"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"\\"PlanForge\\"}"}}],"usage":{"prompt_tokens":120,"completion_tokens":45}}\n\n',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
    "data: [DONE]\n\n"
  ];
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    }
  });
  let activityCalls = 0;
  const res = await consumeOpenAiSseStream(stream, () => {
    activityCalls++;
  });
  assert.ok(activityCalls >= 1);
  assert.equal(res.text, '{"project_name":"PlanForge"}');
  assert.equal(res.reasoningLength, "thinking...".length);
  assert.equal(res.finishReason, "stop");
  assert.deepEqual(res.usage, { prompt_tokens: 120, completion_tokens: 45 });
});

test("legacy assertion aliases, numeric equality, defaults and explicit whitespace survive repeated preparation", () => {
  const demo = getDemoPlanV2("pos-fnb");
  const raw = {
    ...demo.tasks!.tasks[1],
    behavior: { url: "https://example.org/q?", checks: [
      { type: "textContains", expected: " Paid " },
      { type: "text", selector: "main", equals: 0 },
      { type: "attribute", selector: "main", property: "data-paid", equals: 0, contains: "0" },
      { type: "count", selector: "li", equals: "0", max: 1 },
      { type: "canvasNotBlank" }
    ] }
  };
  const once = normalizePlanV2({ tasks: parseTasksDoc([raw]) }).bundle;
  const twice = normalizePlanV2(once).bundle;
  assert.deepEqual(twice, once);
  assert.deepEqual(twice.tasks!.tasks[0].behavior?.checks, [
    { type: "text", selector: "body", contains: " Paid " },
    { type: "text", selector: "main", equals: "0" },
    { type: "attr", selector: "main", name: "data-paid", equals: "0", contains: "0" },
    { type: "count", selector: "li", equals: 0, max: 1 },
    { type: "canvasNotBlank", selector: "canvas", minPixels: 100 }
  ]);
});

test("a better Health score cannot authorize an AI patch to remove a gate or prerequisite", () => {
  const demo = getDemoPlanV2("pos-fnb");
  const task = demo.tasks!.tasks[1];
  task.depends_on = ["T-001", "T-099"];
  task.verification = "npm run test:e2e";
  task.behavior = { url: "https://example.org/", checks: [{ type: "text", selector: "main", equals: "Paid" }] };
  const result = applyRepairPatchesV2(demo, { patches: [{
    document: "tasks", collection: "tasks", action: "update", target_id: task.id,
    object: {
      depends_on: [], verification: "npm test",
      behavior: { url: task.behavior.url, checks: [{ type: "text", selector: "main", contains: "Paid" }] }
    }
  }] });
  assert.equal(result.applied, 0);
  assert.deepEqual(result.bundle.tasks!.tasks[1].behavior, task.behavior);
  assert.deepEqual(result.bundle.tasks!.tasks[1].depends_on, task.depends_on);
  assert.equal(result.bundle.tasks!.tasks[1].verification, task.verification);
  assert.equal(result.health.ready, false);
});
