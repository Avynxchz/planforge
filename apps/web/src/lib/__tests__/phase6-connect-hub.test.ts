import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import {
  buildKickoffPromptV2,
  buildMcpSnippetV2,
  buildPlanforgeBundleFiles,
  createZipBuffer,
  defaultGatesConfig,
  ensureWorkerReadyPlan,
  mcpServerNameV2,
  planFingerprintV2,
  toWorkerGatesJson
} from "../plan-engine/connect-bundle.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import { readGatesConfig } from "../plan-engine/gates-config.ts";
import { evaluatePlanHealthV2 } from "../plan-engine/health.ts";
import { parseWorkerAuditOutput, parseWorkerDoctorOutput } from "../plan-engine/worker-diagnostics.ts";
import type { PlanBundle } from "../plan-engine/schema.ts";

test("gates keep custom commands and policy across Worker, Studio and repeated exports", async () => {
  const { defaultGates } = await import(new URL("../../../../../src/worker/agents/defaults.mjs", import.meta.url).href);
  const legacy = defaultGates("codex");
  const studio = readGatesConfig(legacy);
  assert.ok(studio);
  assert.equal(studio.agent, "codex");
  assert.equal(studio.fullEvery, 6);
  assert.deepEqual(toWorkerGatesJson(studio).hard, legacy.hard);
  Object.assign(legacy.reviews.at(-1), { enabled: true, prompt: "Verify project-specific requirements" });
  legacy.reviews.splice(1, 0, { id: "qa", label: "QA", enabled: true, tier: "light", prompt: "Check scope" });
  const custom = readGatesConfig(legacy);
  assert.ok(custom);
  assert.deepEqual(toWorkerGatesJson(custom).reviews, legacy.reviews);
  for (const ceiling of [0, 5, null]) {
    Object.assign(legacy.limits, {
      maxCostUsd: ceiling, maxCallsPerRun: ceiling, maxTokens: 10000, maxCalls: 20,
      autoCommit: false, maxConsecutiveFails: 1, fixRounds: 1, twoTierHardGates: false, dedupeCommands: false
    });
    const imported = readGatesConfig(legacy);
    assert.ok(imported);
    assert.deepEqual(toWorkerGatesJson(imported, { taskCount: 40, twoTierHardGates: true }).limits, legacy.limits);
  }
  for (const enabled of [true, false]) for (const blocking of [true, false]) {
    const gates = defaultGatesConfig("codex");
    gates.hardChecks = [{ id: "custom", label: "Test policy", cmd: "npm run validate", enabled, blocking }];
    gates.fullGates[0].enabled = false;
    gates.limits.fullAtMilestoneEnd = false;
    gates.lightReviewEnabled = false;
    const disk = toWorkerGatesJson(gates);
    const restored = readGatesConfig({ ...disk, fullEvery: 1 });
    assert.ok(restored);
    assert.deepEqual(restored.hardChecks, gates.hardChecks);
    assert.deepEqual(restored.fullGates, gates.fullGates);
    assert.deepEqual(toWorkerGatesJson(restored), disk);
    assert.deepEqual(readGatesConfig(restored), restored);
  }
  assert.deepEqual(readGatesConfig({ hard: [] })?.hardChecks, []);
  assert.equal(readGatesConfig({ hard: [{ enabled: "true" }] }), null);
  assert.equal(readGatesConfig({ hard: [], hardChecks: [] }), null);
});

test("phase6 fingerprint: matches root src/shared/plan-identity.mjs byte-for-byte", async () => {
  const fnb = getDemoPlanV2("pos-fnb");
  const modUrl = pathToFileURL(path.resolve(process.cwd(), "../../src/shared/plan-identity.mjs")).href;
  const { planFingerprintPlan } = (await import(modUrl)) as { planFingerprintPlan: (p: unknown) => string };

  const fpV2 = planFingerprintV2(fnb);
  const fpV1 = planFingerprintPlan(fnb);
  assert.equal(fpV2.length, 8);
  assert.equal(fpV2, fpV1, "PlanForge v2 fingerprint must match worker.mjs exactly");

  // Changing task status must NOT alter plan fingerprint
  const withDoneTask = structuredClone(fnb);
  withDoneTask.tasks!.tasks[0].status = "selesai";
  assert.equal(planFingerprintV2(withDoneTask), fpV2);
});

test("phase6 mcp snippets & server naming: matches root worker connector format", async () => {
  const dir = "D:\\PROJECTS\\warung-kasir-pro";
  const modUrl = pathToFileURL(path.resolve(process.cwd(), "../../src/worker/connectors/config.mjs")).href;
  const { mcpServerName } = (await import(modUrl)) as { mcpServerName: (d: string) => string };

  assert.equal(mcpServerNameV2(dir), mcpServerName(dir));

  const agy = JSON.parse(buildMcpSnippetV2(dir, "agy"));
  assert.ok(agy.mcpServers[mcpServerNameV2(dir)]);

  const vscode = JSON.parse(buildMcpSnippetV2(dir, "vscode"));
  assert.ok(vscode.servers[mcpServerNameV2(dir)]);

  const opencode = JSON.parse(buildMcpSnippetV2(dir, "opencode"));
  assert.ok(opencode.mcp.servers[mcpServerNameV2(dir)]);

  const kickoff = buildKickoffPromptV2(dir, "agy");
  assert.ok(kickoff.includes("plan_status"));
  assert.ok(kickoff.includes(mcpServerNameV2(dir)));
});

test("phase6 bundle & PKZIP: builds .planforge files, injects Watchlist, and packs valid ZIP", () => {
  const fnb = getDemoPlanV2("pos-fnb");
  const gates = defaultGatesConfig("agy");
  gates.watchlist = ["Wajib pakai integer Rupiah", "Cek 360px mobile"];

  const workerGates = toWorkerGatesJson(gates) as {
    hard: Array<{ id: string }>;
    reviews: Array<{ id: string; enabled: boolean; prompt: string }>;
    limits: { fullEvery: number; autoCommit: boolean };
    agent?: unknown;
  };
  const watchGate = workerGates.reviews.find((g) => g.id === "watch");
  assert.ok(watchGate && watchGate.enabled);
  assert.ok(watchGate.prompt.includes("integer Rupiah"));
  assert.equal(workerGates.limits.fullEvery, 5, "limits.fullEvery must default to 5 for Worker v2 Async");
  assert.equal(workerGates.agent, undefined, "must not overwrite worker.mjs structured agent object with string");
  assert.ok(workerGates.hard.some((h) => h.id === "build"));
  assert.ok(workerGates.reviews.some((r) => r.id === "watch" && r.enabled));

  const files = buildPlanforgeBundleFiles({
    bundle: fnb,
    gates,
    starterId: "monorepo-fnb",
    domainPack: "pos-fnb",
    projectDir: "D:\\PROJECTS\\warung-kasir-pro",
    agentKey: "agy"
  });
  assert.ok(files.some((f) => f.path === ".planforge/plan.json"));
  assert.ok(files.some((f) => f.path === ".planforge/gates.json"));
  assert.ok(files.some((f) => f.path === ".planforge/DESIGN.md"));
  assert.ok(files.some((f) => f.path === ".planforge/PRD.md"));
  assert.ok(files.some((f) => f.path === ".planforge/ROADMAP.md"));
  assert.ok(files.some((f) => f.path === ".planforge/TASKS.md"));

  const zip = createZipBuffer(files.map((f) => ({ name: f.path, content: f.content })));
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // Local file header magic PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // End of central directory magic PK\x05\x06 at tail
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  // Entry count matches files.length
  assert.equal(view.getUint16(zip.length - 12, true), files.length);
});

test("worker audit_plan compatibility: auto-heals missing scaffold + UI behavior and passes real worker.mjs auditPlan with 0 errors", async () => {
  const auditUrl = pathToFileURL(path.resolve(process.cwd(), "../../src/worker/environment/audit.mjs")).href;
  const { auditPlan } = (await import(auditUrl)) as {
    auditPlan: (
      ctx: { root: string; plan: unknown; state: { tasks: Record<string, unknown> } },
      cwd: string
    ) => { error: Array<{ id: string; msg: string }>; warn: Array<{ id: string; msg: string }> };
  };

  // Replicate the exact legacy failure case: empty project folder, non-scaffold T-001 with npm run build, and UI tasks without behavior
  const legacyPortfolio: PlanBundle = {
    brief: {
      project_name: "Portfolio SMK",
      one_liner: "Website portfolio siswa SMK responsif",
      audience: "Recruiter & guru",
      first_win: "Halaman utama tampil di browser",
      brief: "Portfolio statis Vite React",
      primary_workflows: [],
      assumptions: [],
      defaults_chosen: [],
      cut_from_mvp: [],
      success_signals: [],
      questions: [],
      ai_questions: [],
      user_answers: []
    },
    prd: {
      version: "1.0",
      project_name: "Portfolio SMK",
      one_liner: "Portfolio SMK responsif",
      summary: "Website portfolio",
      first_win: "Halaman profil & proyek tampil rapi",
      storage_mode: "stateless",
      problem: { statement: "", who: "", current_alternatives: [] },
      personas: [],
      goals: [],
      non_goals: [],
      requirements: [
        { id: "R-001", title: "Halaman Utama", description: "", acceptance_criteria: [], priority: "must", scope: "mvp" }
      ],
      non_functional: [{ id: "N-001", category: "Performance", title: "Cepat", target: "< 1.5 detik" }],
      features: [
        { id: "F-001", name: "Beranda & Proyek", summary: "", goal: "", done_when: [], priority: "high", phase: "Fase 1", sub_features: [] }
      ],
      flows: [],
      architecture_summary: "Vite + React + TypeScript + Tailwind CSS",
      data_schema: [],
      local_storage_schema: [],
      api_contracts: [],
      folder_tree: [
        { path: "src/pages/index.tsx", purpose: "Halaman utama" },
        { path: "src/styles/global.css", purpose: "Style global" }
      ],
      tech_stack: [{ layer: "Frontend", decision: "Vite 6 + React 19 + TypeScript + Tailwind CSS", rationale: "Cepat", alternatives_rejected: [] }],
      starter_note: "tidak ada",
      risks: [],
      metrics: []
    },
    roadmap: {
      milestones: [
        { id: "M-001", order: 1, title: "MVP", outcome: "Halaman aktif", feature_refs: ["Beranda & Proyek"], requirement_refs: ["R-001"], exit_criteria: [], effort: "S" }
      ],
      sequencing_notes: [],
      release_plan: []
    },
    tasks: {
      tasks: [
        {
          id: "T-001",
          title: "Buat styling global dan layout halaman utama",
          feature: "Beranda & Proyek",
          milestone_ref: "M-001",
          requirement_refs: ["R-001"],
          status: "belum mulai",
          priority: "utama",
          layer: "ui",
          description: "Membuat tema CSS dan komponen halaman beranda.",
          files_or_areas: ["src/styles/global.css", "src/pages/index.tsx", "src/types/portfolio.ts"],
          acceptance_criteria: ["Halaman utama tampil responsif"],
          verification: "npm run build",
          agent_prompt: "Buat halaman utama",
          depends_on: [],
          size: "S",
          agent_hint: ""
        },
        {
          id: "T-002",
          title: "Buat kartu daftar proyek responsif",
          feature: "Beranda & Proyek",
          milestone_ref: "M-001",
          requirement_refs: ["R-001"],
          status: "belum mulai",
          priority: "penting",
          layer: "ui",
          description: "Menampilkan daftar proyek dengan filter kategori.",
          files_or_areas: ["src/components/ProjectCard.tsx"],
          acceptance_criteria: ["Daftar proyek tampil tanpa overflow horizontal"],
          verification: "npm run build",
          agent_prompt: "Buat kartu proyek",
          depends_on: ["T-001"],
          size: "S",
          agent_hint: ""
        }
      ]
    }
  };

  // 1) Smart Health v2 must flag both missing-scaffold and missing-ui-behavior BEFORE auto-patch
  const rawHealth = evaluatePlanHealthV2(legacyPortfolio);
  assert.equal(rawHealth.ready, false);
  assert.ok(rawHealth.blockers.some((b) => b.code === "missing-scaffold"));
  assert.ok(rawHealth.blockers.some((b) => b.code === "missing-ui-behavior"));

  // 2) Auto-patch via ensureWorkerReadyPlan & buildPlanforgeBundleFiles — EVEN WHEN starterId is set on an empty folder!
  const prepared = ensureWorkerReadyPlan(legacyPortfolio, { starterId: "static-3d-web", hasExistingProject: false });
  assert.equal(prepared.bundle.tasks?.tasks.length, 3, "T-001 scaffold must be prepended even when starterId is set on an empty folder");
  assert.equal(prepared.bundle.tasks?.tasks[0].layer, "scaffold");
  assert.deepEqual(prepared.bundle.tasks?.tasks[1].depends_on, ["T-001"]);
  assert.deepEqual(prepared.bundle.tasks?.tasks[2].depends_on, ["T-002"]);
  assert.ok(prepared.bundle.tasks?.tasks[1].behavior?.server?.cmd.includes("npm run dev"));

  // When base project files already exist on disk, do NOT inject a redundant scaffold task
  const existingPrepared = ensureWorkerReadyPlan(legacyPortfolio, { starterId: "", hasExistingProject: true });
  assert.equal(existingPrepared.bundle.tasks?.tasks.length, 2);

  const healedHealth = evaluatePlanHealthV2(prepared.bundle);
  assert.equal(healedHealth.blockers.length, 0, JSON.stringify(healedHealth.blockers));
  assert.equal(healedHealth.ready, true);

  // 3) Run the REAL worker.mjs auditPlan() against an EMPTY temp directory!
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-audit-compat-"));
  try {
    const files = buildPlanforgeBundleFiles({
      bundle: legacyPortfolio,
      starterId: "static-3d-web",
      domainPack: "landing-static",
      projectDir: emptyDir,
      agentKey: "agy",
      hasExistingProject: false
    });
    const planFile = files.find((f) => f.path === ".planforge/plan.json");
    const gatesFile = files.find((f) => f.path === ".planforge/gates.json");
    assert.ok(planFile);
    assert.ok(gatesFile);
    assert.ok(files.some((f) => f.path === ".planforge/SETUP.md"));
    const planJson = JSON.parse(planFile.content);

    // Also verify real worker.mjs loadCtx() parses our exported plan.json + gates.json cleanly
    fs.mkdirSync(path.join(emptyDir, ".planforge"), { recursive: true });
    fs.writeFileSync(path.join(emptyDir, ".planforge", "plan.json"), planFile.content, "utf8");
    fs.writeFileSync(path.join(emptyDir, ".planforge", "gates.json"), gatesFile.content, "utf8");
    const stateUrl = pathToFileURL(path.resolve(process.cwd(), "../../src/worker/ledger/state.mjs")).href;
    const { loadCtx } = (await import(stateUrl)) as {
      loadCtx: (root: string) => {
        gates: {
          agent: { name: string };
          limits: { fullEvery: number };
          hard: Array<{ id: string }>;
          reviews: Array<{ id: string }>;
        };
      };
    };
    const loaded = loadCtx(emptyDir);
    assert.equal(loaded.gates.limits.fullEvery, 5, "worker loadCtx must read limits.fullEvery = 5 for Worker v2 Async");
    assert.equal(typeof loaded.gates.agent, "object");
    assert.equal(loaded.gates.agent.name, "agy");
    assert.ok(loaded.gates.hard.some((h) => h.id === "build"));
    assert.ok(loaded.gates.reviews.some((r) => r.id === "watch"));

    const auditLegacy = auditPlan({ root: emptyDir, plan: planJson, state: { tasks: {} } }, emptyDir);
    assert.equal(auditLegacy.error.length, 0, `Real worker auditPlan errors: ${JSON.stringify(auditLegacy.error)}`);

    // Also verify both official demo plans pass real worker auditPlan with 0 errors in an empty directory
    for (const dom of ["pos-fnb", "game-3d"] as const) {
      const demoFiles = buildPlanforgeBundleFiles({
        bundle: getDemoPlanV2(dom),
        starterId: "",
        domainPack: dom,
        projectDir: emptyDir,
        agentKey: "agy",
        hasExistingProject: false
      });
      const demoPlanJson = JSON.parse(demoFiles.find((f) => f.path === ".planforge/plan.json")!.content);
      const demoAudit = auditPlan({ root: emptyDir, plan: demoPlanJson, state: { tasks: {} } }, emptyDir);
      assert.equal(demoAudit.error.length, 0, `Demo ${dom} auditPlan errors: ${JSON.stringify(demoAudit.error)}`);
    }
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});

test("worker diagnostics parsers: accurately parse audit and doctor outputs", () => {
  const okAudit = parseWorkerAuditOutput("AUDIT 23 task · 0 error · 0 warning\n", 0);
  assert.equal(okAudit.ok, true);
  assert.equal(okAudit.tasks, 23);
  assert.equal(okAudit.errors, 0);

  const errAudit = parseWorkerAuditOutput(
    "!! T-001 — folder proyek masih kosong tapi task pertama bukan scaffold\nAUDIT 22 task · 1 error · 0 warning",
    1
  );
  assert.equal(errAudit.ok, false);
  assert.equal(errAudit.errors, 1);
  assert.equal(errAudit.errorLines.length, 1);

  const freshDoc = parseWorkerDoctorOutput(
    "ok  browser: C:\\Program Files\\Edge\\msedge.exe\n19 task punya behavior · 0 task menyentuh UI tapi belum punya behavior\nok pid 4284 · proyek sesuai · umur 0 menit"
  );
  assert.equal(freshDoc.state, "connected_fresh");
  assert.equal(freshDoc.pid, 4284);
  assert.equal(freshDoc.browserDetected, true);
  assert.equal(freshDoc.behaviorTasks, 19);

  const staleDoc = parseWorkerDoctorOutput("!! pid 19036 · proyek sesuai — KODE LAMA: prosesnya mulai sebelum worker.mjs ditulis ulang");
  assert.equal(staleDoc.state, "stale");
  assert.equal(staleDoc.pid, 19036);

  const waitDoc = parseWorkerDoctorOutput("INFO: tidak ada proses `worker.mjs mcp` yang terbaca.");
  assert.equal(waitDoc.state, "waiting_ide");
});

test("missing npm scripts retain their names until the real Worker can verify the requested commands", async () => {
  const auditUrl = pathToFileURL(path.resolve(process.cwd(), "../../src/worker/environment/audit.mjs")).href;
  const { auditPlan } = (await import(auditUrl)) as {
    auditPlan: (
      ctx: { root: string; plan: unknown; state: { tasks: Record<string, unknown> } },
      cwd: string
    ) => { error: Array<{ id: string; msg: string }>; warn: Array<{ id: string; msg: string }> };
  };

  const base = getDemoPlanV2("game-3d");
  base.tasks!.tasks.push(
    {
      ...base.tasks!.tasks[1],
      id: "T-003",
      title: "Uji alur utama end-to-end",
      depends_on: ["T-002"],
      verification: "npm run test:e2e"
    },
    {
      ...base.tasks!.tasks[1],
      id: "T-004",
      title: "Audit performa Lighthouse halaman utama",
      depends_on: ["T-003"],
      verification: "npm run test:lighthouse && npm run typecheck"
    }
  );

  // 1) Smart Health v2 catches exotic undeclared scripts BEFORE Connect
  const preHealth = evaluatePlanHealthV2(base);
  assert.ok(preHealth.blockers.some((b) => b.code === "missing-npm-script" && b.targetId === "T-003"));
  assert.ok(preHealth.blockers.some((b) => b.code === "missing-npm-script" && b.targetId === "T-004"));

  // 2) Replicate real disk package.json containing only { dev, build, preview, test } (no test:e2e, test:lighthouse, or typecheck!)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-npm-contract-"));
  try {
    const diskPkg = {
      name: "portfolio-smk",
      scripts: { dev: "vite", build: "vite build", preview: "vite preview", test: "node --test" }
    };
    fs.writeFileSync(path.join(tmpDir, "package.json"), JSON.stringify(diskPkg, null, 2), "utf8");

    const files = buildPlanforgeBundleFiles({
      bundle: base,
      starterId: "",
      domainPack: "game-3d",
      projectDir: tmpDir,
      agentKey: "agy",
      hasExistingProject: true,
      packageScripts: diskPkg.scripts
    });

    const planJson = JSON.parse(files.find((f) => f.path === ".planforge/plan.json")!.content);
    const t3 = planJson.tasks.tasks.find((t: { id: string }) => t.id === "T-003");
    const t4 = planJson.tasks.tasks.find((t: { id: string }) => t.id === "T-004");
    assert.equal(t3.verification, "npm run test:e2e");
    assert.equal(t4.verification, "npm run test:lighthouse && npm run typecheck");

    // 3) Run the REAL worker.mjs auditPlan() against tmpDir with package.json on disk!
    const missing = auditPlan({ root: tmpDir, plan: planJson, state: { tasks: {} } }, tmpDir);
    assert.match(JSON.stringify(missing.error), /test:e2e/);
    assert.match(JSON.stringify(missing.error), /test:lighthouse/);
    Object.assign(diskPkg.scripts, { "test:e2e": "node e2e.js", "test:lighthouse": "lighthouse", typecheck: "tsc" });
    fs.writeFileSync(path.join(tmpDir, "package.json"), JSON.stringify(diskPkg));
    const auditRes = auditPlan({ root: tmpDir, plan: planJson, state: { tasks: {} } }, tmpDir);
    assert.equal(auditRes.error.length, 0, `Real worker auditPlan errors: ${JSON.stringify(auditRes.error)}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
