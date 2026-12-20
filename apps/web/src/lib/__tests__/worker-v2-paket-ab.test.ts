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
import { parseWorkerDoctorOutput } from "../plan-engine/worker-diagnostics.ts";
import {
  buildWorkerV2SupervisorScript,
  formatServerFailureDiagnostic,
  normalizeCommandKey,
  rewriteBehaviorPort,
  selectCommitFilesWithGuard,
  shouldRunFullHardGates,
  WORKER_V2_VERSION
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
  assert.equal(recommendedFullEvery(demo, "nextjs-fullstack", { v2Async: true }), 5);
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

test("paket B helpers: 2-tier hard gates, dynamic behavior port rewrite, and sticky ownership guard", () => {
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

  assert.notEqual(normalizeCommandKey('node case.cjs "A  B"'), normalizeCommandKey('node case.cjs "A B"'));
  assert.notEqual(normalizeCommandKey("node case.cjs FAIL"), normalizeCommandKey("node case.cjs fail"));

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

  // Equal hashes cannot distinguish a resumed edit from pre-existing human work.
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
  assert.equal(guarded.recoveredHollow, false);
  assert.deepEqual(guarded.ikut, []);
  for (const path of ["private.ppk", "client.p8", "config.kubeconfig", "auth.json", ".env.local"]) {
    assert.deepEqual(selectCommitFilesWithGuard({ [path]: "new" }, {}, [path]).ikut, []);
  }
  assert.deepEqual(guarded.ditinggal, Object.keys(kini));
  assert.deepEqual(selectCommitFilesWithGuard(kini, null).ikut, []);
  assert.deepEqual(selectCommitFilesWithGuard({ "src/db/client.ts": "mixed" }, stickyAwal, ["src/db/client.ts"]).ikut, []);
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
      // Check tools/list exposes verify_status, retry_blocked, and doctor (11 tools total)
      const toolsRes = (await rpc("tools/list")) as { result: { tools: Array<{ name: string }> } };
      assert.equal(toolsRes.result.tools.length, 11);
      assert.ok(toolsRes.result.tools.some((t) => t.name === "verify_status"));
      assert.ok(toolsRes.result.tools.some((t) => t.name === "retry_blocked"));
      assert.ok(toolsRes.result.tools.some((t) => t.name === "doctor"));

      // Check plan_status includes active version & PID diagnostics
      const statusRes = (await rpc("tools/call", { name: "plan_status", arguments: {} })) as {
        result: { content: Array<{ text: string }> };
      };
      assert.match(statusRes.result.content[0].text, new RegExp(`aktif=v${WORKER_V2_VERSION}`));
      assert.match(statusRes.result.content[0].text, /PID \d+/);

      // Call next_task -> creates sticky snapshot
      await rpc("tools/call", { name: "next_task", arguments: {} });
      assert.equal(fs.existsSync(path.join(tmpDir, ".planforge", "task-snapshots.json")), true);

      // Simulate agent writing code for T-001
      fs.mkdirSync(path.join(tmpDir, "src"), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, "src", "hello.js"), "export const hello = () => 'ok';\n", "utf8");

      // Call mark_done -> must hand off to async jobId at ~2s instead of blocking!
      const markRes = (await rpc("tools/call", {
        name: "mark_done",
        arguments: { id: "T-001", files: ["src/hello.js"], verification: "npm test -> ALL_TESTS_PASS (verified locally)" }
      })) as { result: { content: Array<{ text: string }> } };
      const firstText = markRes.result.content[0].text;
      const jobMatch = firstText.match(/jobId:\s*(vj_[a-f0-9]+)/i);
      assert.ok(jobMatch, `Expected async handoff with jobId, got: ${firstText}`);
      const jobId = jobMatch[1];

      // Poll verify_status until completed
      let finalText = "";
      let lastPollText = "";
      for (let attempt = 0; attempt < 80; attempt++) {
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

test("T-008 incident fixes: Astro/preview port rewrite, server failure diagnostics, retry_blocked, and doctor", () => {
  const astroRewritten = rewriteBehaviorPort(
    {
      url: "http://127.0.0.1:4321/",
      checks: [{ type: "url", status: 200 }],
      server: { cmd: "astro preview", ready: "http://127.0.0.1:4321/" }
    },
    53896
  );
  assert.equal(astroRewritten?.url, "http://127.0.0.1:53896/");
  assert.equal(astroRewritten?.server?.ready, "http://127.0.0.1:53896/");
  assert.equal(astroRewritten?.server?.cmd, "astro preview --port 53896");

  const npmPreviewRewritten = rewriteBehaviorPort(
    {
      url: "http://127.0.0.1:4321/",
      checks: [{ type: "url", status: 200 }],
      server: { cmd: "npm run preview", ready: "http://127.0.0.1:4321/" }
    },
    58089
  );
  assert.equal(npmPreviewRewritten?.server?.cmd, "npm run preview -- --port 58089");

  const eqPortRewritten = rewriteBehaviorPort(
    {
      url: "http://127.0.0.1:4321/",
      checks: [{ type: "url", status: 200 }],
      server: { cmd: "npx astro dev --port=4321", ready: "http://127.0.0.1:4321/" }
    },
    65232
  );
  assert.equal(eqPortRewritten?.server?.cmd, "npx astro dev --port=65232");

  const npmHostFlagRewritten = rewriteBehaviorPort(
    {
      url: "http://127.0.0.1:4321/",
      checks: [{ type: "url", status: 200 }],
      server: { cmd: "npm run dev --host", ready: "http://127.0.0.1:4321/" }
    },
    50194
  );
  assert.equal(npmHostFlagRewritten?.server?.cmd, "npm run dev --host -- --port 50194");

  const diag = formatServerFailureDiagnostic({
    cmd: "npm run preview -- --port 50194",
    readyUrl: "http://127.0.0.1:50194/",
    port: 50194,
    pid: 9912,
    exitCode: 1,
    signal: null,
    stdoutTail: "astro preview starting...",
    stderrTail: "EADDRINUSE: address already in use",
    localhostFallbackOk: true,
    detectedBoundUrl: "http://localhost:4321"
  });
  assert.match(diag, /port 50194/);
  assert.match(diag, /pid=9912/);
  assert.match(diag, /exit=1/);
  assert.match(diag, /EADDRINUSE/);
  assert.match(diag, /IPv4\/IPv6 mismatch/);
  assert.match(diag, /bind di http:\/\/localhost:4321/);

  const parsedDoc = parseWorkerDoctorOutput([
    "ok pid 4242 · proyek sesuai",
    "ok browser: msedge.exe",
    "[Worker v2 Doctor]",
    "1. Koneksi MCP & File Proyek: OK (Global MCP router aktif)",
    "2. Worker Aktif vs Disk: aktif=v2.2.0 (PID 4242), disk=v2.2.0 -> OK",
    "3. Server Dev & Port Dinamis: OK (port ephemeral 53896 siap)",
    "4. Browser Headless/CDP: OK (msedge.exe headless + CDP port 61111)",
    "5. Task Terkendala: T-008 -> gunakan retry_blocked"
  ].join("\n"));
  assert.equal(parsedDoc.state, "connected_fresh");
  assert.equal(parsedDoc.pid, 4242);
  assert.ok(parsedDoc.v2Checks?.mcp.includes("Global MCP"));
  assert.ok(parsedDoc.v2Checks?.workerVersion.includes("v2.2.0"));
  assert.ok(parsedDoc.v2Checks?.dynamicPort.includes("53896"));
  assert.ok(parsedDoc.v2Checks?.browserCdp.includes("CDP port 61111"));
  assert.ok(parsedDoc.v2Checks?.blockedTasks.includes("T-008"));

  const script = buildWorkerV2SupervisorScript();
  assert.match(script, /retry_blocked/);
  assert.match(script, /runDoctorV2/);
  assert.match(script, /probeHeadlessBrowserCdp/);
  assert.match(script, /detectBoundUrlFromLogs/);
  assert.match(script, /appendStatusDiagnostics/);
});
