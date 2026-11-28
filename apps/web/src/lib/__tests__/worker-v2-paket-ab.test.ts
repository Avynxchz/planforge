import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildLeanMcpRulesMarkdown,
  buildPlanforgeBundleFiles,
  defaultGatesConfig,
  isTypeScriptProject,
  recommendedFullEvery,
  toWorkerGatesJson
} from "../plan-engine/connect-bundle.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import { ensureWorkerReadyPlan, isScaffoldTask } from "../plan-engine/worker-contract.ts";
import {
  buildWorkerV2SupervisorScript,
  normalizeCommandKey,
  rewriteBehaviorPort,
  selectCommitFilesWithGuard,
  shouldRunFullHardGates
} from "../plan-engine/worker-v2.ts";
import type { PlanBundle } from "../plan-engine/schema.ts";

test("paket A: catches false-positive 'kerangka' UI T-001 on empty static-3d-web folder and prepends real scaffold T-001", () => {
  const brokenPlan: PlanBundle = structuredClone(getDemoPlanV2("game-3d"));
  // Replicate exact tes-redesignplanforge failure case
  brokenPlan.tasks!.tasks = [
    {
      id: "T-001",
      title: "Terapkan token desain dan shell responsif",
      feature: brokenPlan.prd!.features[0].name,
      milestone_ref: "M-001",
      requirement_refs: ["R-001"],
      status: "belum mulai",
      priority: "utama",
      layer: "ui",
      description:
        "Pembangunan kerangka satu halaman berbasis starter yang sudah ada dengan token warna dan layout responsif.",
      files_or_areas: ["src/app/page.tsx", "src/styles.css", "index.html"],
      acceptance_criteria: ["Halaman utama tampil rapi di 360px dan 1440px"],
      verification: "npm run build",
      agent_prompt: "Bangun shell responsif berbasis starter yang sudah ada.",
      depends_on: [],
      size: "S",
      agent_hint: ""
    }
  ];

  // Must NOT be fooled by the word "kerangka" in prose when layer is ui and no package.json exists!
  assert.equal(isScaffoldTask(brokenPlan.tasks!.tasks[0]), false);

  const prepared = ensureWorkerReadyPlan(brokenPlan, {
    starterId: "static-3d-web",
    hasExistingProject: false
  });
  assert.equal(prepared.bundle.tasks!.tasks.length, 2);
  assert.equal(prepared.bundle.tasks!.tasks[0].id, "T-001");
  assert.equal(prepared.bundle.tasks!.tasks[0].layer, "scaffold");
  assert.ok(prepared.bundle.tasks!.tasks[0].files_or_areas.includes("package.json"));
  assert.ok(prepared.bundle.tasks!.tasks[0].files_or_areas.includes("vite.config.ts"));
  assert.ok(prepared.bundle.tasks!.tasks[0].files_or_areas.includes("index.html"));
  assert.match(prepared.bundle.tasks!.tasks[0].agent_prompt, /MASIH KOSONG/i);

  // Shifted T-002 must depend on T-001 and must no longer claim "berbasis starter yang sudah ada"
  assert.equal(prepared.bundle.tasks!.tasks[1].id, "T-002");
  assert.deepEqual(prepared.bundle.tasks!.tasks[1].depends_on, ["T-001"]);
  assert.equal(/berbasis starter yang sudah ada/i.test(prepared.bundle.tasks!.tasks[1].description), false);
});

test("paket A: auto-enables tsc for TS projects, bans ignoreBuildErrors, deduplicates gates schema, and builds lean MCP AGENTS.md", () => {
  const demo = getDemoPlanV2("pos-fnb");
  assert.equal(isTypeScriptProject(demo, "nextjs-fullstack"), true);
  assert.equal(recommendedFullEvery(demo, "nextjs-fullstack", { v2Async: true }), 4);
  assert.equal(recommendedFullEvery(getDemoPlanV2("game-3d"), "static-3d-web", { v2Async: true }), 5);

  const gates = defaultGatesConfig("agy");
  assert.ok(gates.watchlist.some((w) => /ignoreBuildErrors/i.test(w)));

  const emitted = toWorkerGatesJson(gates, {
    taskCount: 18,
    maxSafeFullEvery: 4,
    enableTsc: true,
    twoTierHardGates: true
  }) as {
    v: number;
    hard: Array<{ id: string; enabled: boolean; blocking: boolean }>;
    hardChecks?: unknown;
    fullGates?: unknown;
    limits: { twoTierHardGates: boolean; dedupeCommands: boolean };
  };

  assert.equal(emitted.v, 2);
  assert.equal(emitted.hardChecks, undefined, "Duplicate hardChecks key removed in v2 schema");
  assert.equal(emitted.fullGates, undefined, "Duplicate fullGates key removed in v2 schema");
  const tscGate = emitted.hard.find((h) => h.id === "tsc");
  assert.ok(tscGate && tscGate.enabled === true && tscGate.blocking === true);
  assert.equal(emitted.limits.twoTierHardGates, true);
  assert.equal(emitted.limits.dedupeCommands, true);

  const rules = buildLeanMcpRulesMarkdown({
    projectDir: "D:\\PROJECTS\\demo-app",
    agentKey: "agy",
    projectName: "Demo App"
  });
  assert.match(rules, /verify_status/);
  assert.match(rules, /Dilarang `git commit` manual/);
  assert.match(rules, /ignoreBuildErrors/);
  assert.equal(/--max-calls|workbuddy/i.test(rules), false, "No CLI runner noise in MCP rules");
});

test("paket B helpers: 2-tier hard gates, dynamic behavior port rewrite, and sticky anti-hollow commit guard", () => {
  const tasks = [
    { id: "T-001", layer: "scaffold", milestone_ref: "M-001" },
    { id: "T-002", layer: "ui", milestone_ref: "M-001" },
    { id: "T-003", layer: "api", milestone_ref: "M-001" },
    { id: "T-004", layer: "ui", milestone_ref: "M-002" },
    { id: "T-005", layer: "deploy", milestone_ref: "M-002" }
  ];
  assert.equal(shouldRunFullHardGates({ taskId: "T-001", tasks }), true);
  assert.equal(shouldRunFullHardGates({ taskId: "T-002", tasks }), false);
  assert.equal(shouldRunFullHardGates({ taskId: "T-003", tasks }), true, "Milestone boundary triggers full tier");
  assert.equal(shouldRunFullHardGates({ taskId: "T-004", tasks }), false);
  assert.equal(shouldRunFullHardGates({ taskId: "T-005", tasks }), true, "Deploy/final task triggers full tier");
  assert.equal(shouldRunFullHardGates({ taskId: "GILIRAN-1", isGiliran: true, tasks }), true);

  assert.equal(normalizeCommandKey("  npm   test  "), "npm test");

  const rewritten = rewriteBehaviorPort(
    {
      url: "http://127.0.0.1:3000/dashboard",
      viewport: { width: 1280, height: 800 },
      server: {
        cmd: "npm run dev -- --hostname 127.0.0.1 --port 3000",
        ready: "http://127.0.0.1:3000/",
        timeoutSec: 60
      },
      checks: [{ type: "visible", selector: "body" }]
    },
    41234
  );
  assert.equal(rewritten?.url, "http://127.0.0.1:41234/dashboard");
  assert.equal(rewritten?.server?.ready, "http://127.0.0.1:41234/");
  assert.equal(rewritten?.server?.cmd, "npm run dev -- --hostname 127.0.0.1 --port 41234");

  // Hollow commit scenario: T-022 files were already dirty before reconnect (stickyAwal === kini)
  const kini = {
    ".planforge/state.json": "new-hash",
    "next.config.ts": "same-hash",
    "src/db/client.ts": "same-hash",
    ".env.local": "secret-hash"
  };
  const stickyAwal = {
    "next.config.ts": "same-hash",
    "src/db/client.ts": "same-hash",
    ".env.local": "secret-hash"
  };
  const guarded = selectCommitFilesWithGuard(kini, stickyAwal);
  assert.equal(guarded.recoveredHollow, true);
  assert.ok(guarded.ikut.includes("next.config.ts"));
  assert.ok(guarded.ikut.includes("src/db/client.ts"));
  assert.equal(guarded.ikut.includes(".env.local"), false, "Must NEVER commit .env.local even in hollow recovery");
});

test("paket B end-to-end: deployed Worker v2 Supervisor runs real MCP async mark_done -> verify_status, dedupes npm test, and commits", async () => {
  const rootWorker = path.resolve(process.cwd(), "../../worker.mjs");
  assert.ok(fs.existsSync(rootWorker), "Root worker.mjs must exist");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-worker-v2-e2e-"));
  try {
    // 1. Initialize an isolated Git repo with test script that logs invocation count
    spawnSync("git", ["init"], { cwd: tmpDir, encoding: "utf8", windowsHide: true });
    spawnSync("git", ["config", "user.name", "PlanForge Test"], { cwd: tmpDir, windowsHide: true });
    spawnSync("git", ["config", "user.email", "test@planforge.local"], { cwd: tmpDir, windowsHide: true });

    fs.writeFileSync(
      path.join(tmpDir, "package.json"),
      JSON.stringify(
        {
          name: "v2-e2e-sample",
          version: "1.0.0",
          scripts: {
            test: "node -e \"const fs=require('fs'); fs.appendFileSync('test-runs.log','RUN\\n'); setTimeout(()=>{ console.log('ALL_TESTS_PASS'); }, 2600);\"",
            build: "node -e \"console.log('BUILD_OK')\""
          }
        },
        null,
        2
      ),
      "utf8"
    );
    fs.writeFileSync(path.join(tmpDir, ".gitignore"), "test-runs.log\n", "utf8");
    spawnSync("git", ["add", "package.json", ".gitignore"], { cwd: tmpDir, windowsHide: true });
    spawnSync("git", ["commit", "-m", "init"], { cwd: tmpDir, windowsHide: true });

    // 2. Write minimal 2-task plan.json + gates.json + Worker v2 Supervisor + worker-core.mjs
    const demo = structuredClone(getDemoPlanV2("pos-fnb"));
    demo.tasks!.tasks = [
      {
        ...demo.tasks!.tasks[0],
        id: "T-001",
        title: "Inisialisasi utilitas dasar",
        layer: "scaffold",
        ui: false,
        behavior: undefined,
        files_or_areas: ["src/hello.js"],
        verification: "npm test",
        depends_on: []
      },
      {
        ...demo.tasks!.tasks[1],
        id: "T-002",
        title: "Tambah helper lanjutan",
        layer: "data",
        ui: false,
        behavior: undefined,
        files_or_areas: ["src/more.js"],
        verification: "npm test",
        depends_on: ["T-001"]
      }
    ];

    const bundleFiles = buildPlanforgeBundleFiles({
      bundle: demo,
      gates: {
        ...defaultGatesConfig("agy"),
        hardChecks: [
          { id: "build", label: "Build", cmd: "npm run build", enabled: true, blocking: true },
          { id: "test", label: "Test", cmd: "npm test", enabled: true, blocking: true }
        ]
      },
      projectDir: tmpDir,
      agentKey: "agy",
      hasExistingProject: true,
      packageScripts: ["test", "build"]
    });
    for (const f of bundleFiles) {
      const abs = path.join(tmpDir, f.path);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, f.content, "utf8");
    }

    fs.copyFileSync(rootWorker, path.join(tmpDir, ".planforge", "worker-core.mjs"));
    const v2Path = path.join(tmpDir, "worker.mjs");
    fs.writeFileSync(v2Path, buildWorkerV2SupervisorScript(), "utf8");

    // 3. Spawn real MCP stdio server with short 2s async handoff threshold
    const proc = spawn(process.execPath, [v2Path, "mcp", "--dir", tmpDir], {
      cwd: tmpDir,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: { ...process.env, PLANFORGE_MCP_ASYNC_MS: "2000" }
    });

    const pending = new Map<number, (msg: Record<string, unknown>) => void>();
    let buf = "";
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk: string) => {
      buf += chunk;
      let idx: number;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        const obj = JSON.parse(line) as Record<string, unknown>;
        const cb = pending.get(Number(obj.id));
        if (cb) {
          pending.delete(Number(obj.id));
          cb(obj);
        }
      }
    });

    let seq = 1;
    const rpc = (method: string, params?: Record<string, unknown>) =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const id = seq++;
        const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 20000);
        pending.set(id, (res) => {
          clearTimeout(timer);
          resolve(res);
        });
        proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });

    try {
      // Check tools/list exposes verify_status (9 tools total)
      const toolsRes = (await rpc("tools/list")) as { result: { tools: Array<{ name: string }> } };
      assert.equal(toolsRes.result.tools.length, 9);
      assert.ok(toolsRes.result.tools.some((t) => t.name === "verify_status"));

      // Call next_task -> creates sticky snapshot
      await rpc("tools/call", { name: "next_task", arguments: {} });
      assert.equal(fs.existsSync(path.join(tmpDir, ".planforge", "task-snapshots.json")), true);

      // Simulate agent writing code for T-001
      fs.mkdirSync(path.join(tmpDir, "src"), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, "src", "hello.js"), "export const hello = () => 'ok';\n", "utf8");

      // Call mark_done -> must hand off to async jobId at ~2s instead of blocking!
      const markRes = (await rpc("tools/call", {
        name: "mark_done",
        arguments: { id: "T-001", verification: "npm test -> ALL_TESTS_PASS (verified locally)" }
      })) as { result: { content: Array<{ text: string }> } };
      const firstText = markRes.result.content[0].text;
      const jobMatch = firstText.match(/jobId:\s*(vj_[a-f0-9]+)/i);
      assert.ok(jobMatch, `Expected async handoff with jobId, got: ${firstText}`);
      const jobId = jobMatch[1];

      // Poll verify_status until completed
      let finalText = "";
      let lastPollText = "";
      for (let attempt = 0; attempt < 50; attempt++) {
        await new Promise((r) => setTimeout(r, 600));
        const stRes = (await rpc("tools/call", {
          name: "verify_status",
          arguments: { jobId }
        })) as { result: { content: Array<{ text: string }> } };
        const txt = stRes.result.content[0].text;
        lastPollText = txt;
        if (!/^STATUS:\s*running/i.test(txt)) {
          finalText = txt;
          break;
        }
      }

      assert.match(finalText, /ok, T-001 selesai/i, `Expected T-001 done, got finalText=${finalText} lastPoll=${lastPollText}`);

      // Verify npm test ran ONCE (deduped between hardChecks.test and T-001.verification!)
      const testRuns = fs
        .readFileSync(path.join(tmpDir, "test-runs.log"), "utf8")
        .trim()
        .split(/\r?\n/)
        .filter(Boolean);
      assert.equal(testRuns.length, 1, `Expected 1 deduped npm test run, got ${testRuns.length}`);

      // Verify real Git commit includes src/hello.js (not hollow!)
      const committedFiles = spawnSync("git", ["show", "--name-only", "--pretty=format:", "HEAD"], {
        cwd: tmpDir,
        encoding: "utf8",
        windowsHide: true
      }).stdout;
      assert.match(committedFiles, /src\/hello\.js/);
    } finally {
      proc.kill();
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // ignore Windows handle release delay
    }
  }
});
