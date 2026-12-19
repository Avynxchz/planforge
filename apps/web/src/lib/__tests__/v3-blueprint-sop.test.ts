import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import {
  buildLeanMcpRulesMarkdown,
  buildPlanforgeBundleFiles,
  defaultGatesConfig,
  planFingerprintV2
} from "../plan-engine/connect-bundle.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import { buildProjectDesignMarkdown } from "../plan-engine/design-system.ts";
import { detectDomainPack, DOMAIN_PACKS } from "../plan-engine/domains.ts";
import { evaluatePlanHealthV2 } from "../plan-engine/health.ts";
import { mergeBlueprintIntoPrd, parsePrdDoc } from "../plan-engine/normalize.ts";
import {
  buildMasterSystemPrompt,
  buildStagePrompt,
  estimateScopeProfile
} from "../plan-engine/prompts.ts";
import { applyRefinementWithCascade, buildDemoRefinement } from "../plan-engine/refine.ts";
import { STARTER_IDS, type DomainPackId, type PlanBundle } from "../plan-engine/schema.ts";
import { buildCopyableTaskPrompt, exportPrdToMarkdown, exportSopToMarkdown } from "../plan-engine/studio-helpers.ts";
import {
  buildWebChatStep1SpecPrompt,
  buildWebChatStep2TasksPrompt,
  mergeWebChatContinuation,
  parseWebChatBundleText,
  WEBCHAT_END_MARKER,
  WEBCHAT_START_MARKER
} from "../plan-engine/webchat-bridge.ts";
import { buildWorkerV2SupervisorScript } from "../plan-engine/worker-v2.ts";

test("blueprint replacement retains every palette token before and after a design heading", () => {
  const prd = getDemoPlanV2("pos-fnb").prd!;
  for (const heading of ["Design Direction", "Arah desain", "Mood visual"]) {
    const base = { ...prd, architecture_summary: `Old backend. #AA00CC / #Fed012. ${heading}: Warm #00BBff.` };
    for (const architecture_summary of ["New backend.", "New backend. #aa00cc", "New backend. Design Direction: #aa00ccff #00bbff"]) {
      const merged = mergeBlueprintIntoPrd(base, { architecture_summary });
      assert.ok(merged.architecture_summary.startsWith(architecture_summary));
      assert.doesNotMatch(merged.architecture_summary, /Old backend/);
      const colors = new Set(merged.architecture_summary.toLowerCase().match(/#[a-f0-9]{6}\b/g));
      for (const color of ["#aa00cc", "#fed012", "#00bbff"]) assert.ok(colors.has(color));
      assert.equal(mergeBlueprintIntoPrd(merged, { architecture_summary }).architecture_summary, merged.architecture_summary);
    }
  }
});

test("V3 domain & scope: camera rental app detects as web-fullstack (deep), never mobile-app; master prompt stays < 3600 chars for all domain+starter combos", () => {
  const rentalIdea =
    "aplikasi rental kamera dengan sistem booking tanggal, denda keterlambatan, dan admin stok";
  const detected = detectDomainPack(rentalIdea);
  assert.equal(detected, "web-fullstack", `Expected web-fullstack, got ${detected}`);

  const scope = estimateScopeProfile(detected, { idea: rentalIdea });
  assert.equal(scope.tier, "deep");
  assert.equal(scope.milestonesRange, "3-5");

  // Standalone "kamera" in rental store must NOT trigger mobile-app; mobile device phrase still triggers mobile-app
  assert.equal(detectDomainPack("toko sewa kamera dan lensa studio online"), "web-fullstack");
  assert.equal(
    detectDomainPack("aplikasi Android absensi karyawan dengan kamera selfie dan GPS"),
    "mobile-app"
  );

  // Check every Domain x Starter combination keeps buildMasterSystemPrompt strictly < 3600 chars
  for (const dom of Object.keys(DOMAIN_PACKS) as DomainPackId[]) {
    for (const starterId of STARTER_IDS) {
      const sys = buildMasterSystemPrompt({
        idea: rentalIdea,
        domainPack: dom,
        starterId,
        language: "Bahasa Indonesia",
        targetAgent: "Antigravity"
      });
      assert.ok(
        sys.length < 3600,
        `Master system prompt exceeded 3600 chars for ${dom} + ${starterId || "none"}: ${sys.length}`
      );
      assert.match(sys, /PRINSIP 4-KUADRAN/i);
      assert.match(sys, /Challenger/i);
      assert.match(sys, /JANGAN mikromanajemen/i);
      assert.match(sys, /Ponytail/i);
      assert.match(sys, /orphan wrap/i);
      assert.ok(sys.includes(dom));
    }
  }
});

test("V3 blueprint stage & mergeBlueprintIntoPrd: builds stage prompt, merges 7-pillar SOP without losing PRD product fields or hex palette, strips stray CJK, and cascades on refine", () => {
  const baseDemo = getDemoPlanV2("pos-fnb");
  const basePrd = structuredClone(baseDemo.prd!);
  delete basePrd.blueprint_sop;
  basePrd.architecture_summary =
    "Arsitektur awal modular. Design direction: warm tactile craft #0B1021, #FF5A1F, #FFFFFF dengan kontras tinggi.";

  const bpMsgs = buildStagePrompt(
    "blueprint",
    {
      idea: "aplikasi rental kamera dengan sistem booking tanggal, denda keterlambatan, dan admin stok",
      domainPack: "web-fullstack",
      language: "Bahasa Indonesia"
    },
    { brief: baseDemo.brief, prd: basePrd }
  );
  assert.equal(bpMsgs.length, 2);
  assert.match(bpMsgs[1].content, /STAGE 3: PRO-BUILDER TECHNICAL BLUEPRINT & 7-PILLAR SOP/i);
  assert.match(bpMsgs[1].content, /database_locks_md/);
  assert.match(bpMsgs[1].content, /conflict_matrix_md/);
  assert.match(bpMsgs[1].content, /NEVER use Markdown pipe tables/i);

  const strayCjk = "\u8bbe\u8ba1";
  const merged = mergeBlueprintIntoPrd(basePrd, {
    storage_mode: "database",
    architecture_summary: `Arsitektur diperdalam memakai transaksi atomik PostgreSQL ${strayCjk} untuk booking kamera.`,
    blueprint_sop: {
      stack_rationale_md: "### Stack Rationale\n- **Next.js 15 + PostgreSQL**: konsistensi transaksi penuh.",
      database_locks_md: "### Database Locks\n- **Anti Double-Booking**: EXCLUDE/UNIQUE + transaksi atomik.",
      state_machine_md: "### State Machine\n- `DRAFT` -> `MENUNGGU_BAYAR` -> `DISEWA` -> `DIKEMBALIKAN` / `TERLAMBAT`.",
      ui_states_contract_md: "### 5 Kondisi Layar\n- **Loading**, **Empty**, **Populated**, **Error**, **Double-Submit Guard**.",
      pro_builder_sop_md: "### 5 Hukum Wajib\n- Single Source of Truth, Validasi Ketat, Transaksi Atomik, Zero Silent Catch, Ponytail.",
      conflict_matrix_md: `### Matriks Konflik\n- **2 User Booking Kamera Sama** -> Double booking ${strayCjk} -> Transaksi SERIALIZABLE + row lock.`,
      rollback_plan_md: "### Rollback Plan\n- Migrasi terversi dengan script reset dev terisolasi."
    },
    risks: [
      {
        risk: "Overlap tanggal booking kamera",
        impact: "high",
        mitigation: "Row lock FOR UPDATE dalam transaksi atomik"
      }
    ]
  });

  // Product fields from Stage 2 PRD MUST remain intact!
  assert.equal(merged.project_name, basePrd.project_name);
  assert.deepEqual(merged.features, basePrd.features);
  assert.deepEqual(merged.requirements, basePrd.requirements);
  assert.deepEqual(merged.flows, basePrd.flows);
  assert.deepEqual(merged.personas, basePrd.personas);
  assert.deepEqual(merged.metrics, basePrd.metrics);

  // Existing hex palette / Design Direction MUST be preserved alongside updated architecture_summary
  assert.match(merged.architecture_summary, /#0B1021/i);
  assert.match(merged.architecture_summary, /#FF5A1F/i);
  assert.match(merged.architecture_summary, /transaksi atomik PostgreSQL/i);

  // All 7 blueprint_sop pillars populated and cleaned of stray CJK
  assert.ok(merged.blueprint_sop);
  assert.ok(merged.blueprint_sop.stack_rationale_md.includes("Next.js 15"));
  assert.ok(merged.blueprint_sop.database_locks_md.includes("Anti Double-Booking"));
  assert.ok(merged.blueprint_sop.state_machine_md.includes("MENUNGGU_BAYAR"));
  assert.ok(merged.blueprint_sop.ui_states_contract_md.includes("Double-Submit Guard"));
  assert.ok(merged.blueprint_sop.pro_builder_sop_md.includes("Zero Silent Catch"));
  assert.ok(merged.blueprint_sop.conflict_matrix_md.includes("SERIALIZABLE"));
  assert.ok(merged.blueprint_sop.rollback_plan_md.includes("Migrasi terversi"));
  assert.equal(merged.architecture_summary.includes(strayCjk), false);
  assert.equal(merged.blueprint_sop.conflict_matrix_md.includes(strayCjk), false);

  // Refine patch updates blueprint_sop per-field AND switching to local_storage synchronizes database_locks_md
  const bundleWithMerged: PlanBundle = { ...baseDemo, prd: merged };
  const sopRefined = applyRefinementWithCascade(bundleWithMerged, {
    reply: "State machine diperbarui dengan status DIBATALKAN.",
    prd_meta_updates: {
      blueprint_sop: {
        state_machine_md: "### State Machine\n- `DRAFT` -> `MENUNGGU_BAYAR` -> `DISEWA` -> `DIKEMBALIKAN` / `DIBATALKAN`."
      }
    },
    patches: [],
    sync_notes: ["Update state_machine_md"]
  });
  assert.match(sopRefined.bundle.prd?.blueprint_sop?.state_machine_md || "", /DIBATALKAN/);
  assert.match(sopRefined.bundle.prd?.blueprint_sop?.conflict_matrix_md || "", /SERIALIZABLE/);

  const switchedLocal = applyRefinementWithCascade(
    sopRefined.bundle,
    buildDemoRefinement("Ubah jadi client-side saja pakai localStorage tanpa backend", sopRefined.bundle)
  );
  assert.equal(switchedLocal.bundle.prd?.storage_mode, "local_storage");
  assert.match(
    switchedLocal.bundle.prd?.blueprint_sop?.database_locks_md || "",
    /Sinkronisasi Client-Only/i
  );

  // Hybrid database_locks_md mentioning BOTH IndexedDB and PostgreSQL MUST still sync on switch to local_storage
  const hybridMixed = structuredClone(bundleWithMerged);
  hybridMixed.prd!.blueprint_sop!.database_locks_md =
    "### Locks\n- Gunakan IndexedDB antrean lokal + PostgreSQL UNIQUE(client_tx_id) di database server.";
  const switchedHybrid = applyRefinementWithCascade(
    hybridMixed,
    buildDemoRefinement("Ubah jadi client-side saja pakai localStorage tanpa backend", hybridMixed)
  );
  assert.match(
    switchedHybrid.bundle.prd?.blueprint_sop?.database_locks_md || "",
    /Sinkronisasi Client-Only/i
  );
  assert.doesNotMatch(
    switchedHybrid.bundle.prd?.blueprint_sop?.database_locks_md || "",
    /PostgreSQL/i
  );

  // Existing pure client-only database_locks_md (Zero Server DB) must remain preserved
  const gameDemo = getDemoPlanV2("game-3d");
  const gameSynced = applyRefinementWithCascade(gameDemo, {
    reply: "No-op sync",
    patches: [],
    sync_notes: []
  });
  assert.match(
    gameSynced.bundle.prd?.blueprint_sop?.database_locks_md || "",
    /Zero Server DB/i
  );

  // Zero Desync Law: mergeBlueprintIntoPrd switching storage_mode to local_storage while omitting data_schema clears SQL/API
  const clearedLocal = mergeBlueprintIntoPrd(merged, {
    storage_mode: "local_storage",
    local_storage_schema: [{ key: "rental_state_v1", description: "State lokal", sample_json: "{\"v\":1}" }]
  });
  assert.equal(clearedLocal.storage_mode, "local_storage");
  assert.equal(clearedLocal.data_schema.length, 0);
  assert.equal(clearedLocal.api_contracts.length, 0);

  // Stray CJK inside task.agent_prompt MUST be detected by evaluatePlanHealthV2
  const cjkTaskBundle: PlanBundle = {
    ...baseDemo,
    tasks: {
      tasks: baseDemo.tasks!.tasks.map((t, i) =>
        i === 0 ? { ...t, agent_prompt: `Bangun layar kasir ${strayCjk} dengan 5 kondisi UI.` } : t
      )
    }
  };
  const cjkTaskHealth = evaluatePlanHealthV2(cjkTaskBundle);
  assert.ok(
    cjkTaskHealth.blockers.some((b) => b.code === "stray-cjk" && b.targetId === "T-001"),
    "evaluatePlanHealthV2 must catch stray CJK inside task.agent_prompt"
  );

  // Advisory Health checks flag missing blueprint_sop on deep plans & shallow agent_prompt (<40 chars) without blocking
  const missingSopPrd = parsePrdDoc({ ...basePrd, storage_mode: "database" });
  const shallowBundle: PlanBundle = {
    ...baseDemo,
    prd: missingSopPrd,
    tasks: {
      tasks: baseDemo.tasks!.tasks.map((t, i) => (i === 0 ? { ...t, agent_prompt: "Buat UI cepat." } : t))
    }
  };
  const advHealth = evaluatePlanHealthV2(shallowBundle);
  assert.equal(advHealth.ready, true, "V3 advisory hints must NOT create false blockers");
  assert.ok(advHealth.suggestions.some((s) => s.code === "missing-blueprint-sop"));
  assert.ok(advHealth.suggestions.some((s) => s.code === "shallow-agent-prompt" && s.targetId === "T-001"));
});

test("V3 export & fingerprint: bundles .planforge/SOP.md, enriches AGENTS.md/DESIGN.md/PRD.md, and matches root plan-identity.mjs byte-for-byte", async () => {
  const demo = getDemoPlanV2("pos-fnb");
  const modUrl = pathToFileURL(path.resolve(process.cwd(), "../../src/shared/plan-identity.mjs")).href;
  const { planFingerprintPlan } = (await import(modUrl)) as { planFingerprintPlan: (p: unknown) => string };

  // Fingerprint parity with blueprint_sop present
  const fpV2 = planFingerprintV2(demo);
  const fpV1 = planFingerprintPlan(demo);
  assert.equal(fpV2.length, 8);
  assert.equal(fpV2, fpV1, "planFingerprintV2 with blueprint_sop must match root plan-identity.mjs byte-for-byte");

  const files = buildPlanforgeBundleFiles({
    bundle: demo,
    gates: defaultGatesConfig("agy"),
    domainPack: "pos-fnb",
    projectDir: "D:\\PROJECTS\\warung-kasir-v3",
    agentKey: "agy"
  });

  const sopFile = files.find((f) => f.path === ".planforge/SOP.md");
  assert.ok(sopFile, "buildPlanforgeBundleFiles must emit .planforge/SOP.md");
  assert.match(sopFile.content, /SOP & Blueprint Teknis/);
  assert.match(sopFile.content, /5 Hukum Wajib SOP Pro-Builder/);
  assert.match(sopFile.content, /Gembok Database & Integritas Data/);
  assert.match(sopFile.content, /Aturan Siklus Status/);
  assert.match(sopFile.content, /Kontrak 5 Kondisi Layar/);
  assert.match(sopFile.content, /Matriks Konflik/);
  assert.match(sopFile.content, /Rencana Rollback/);

  const designMd = buildProjectDesignMarkdown({ bundle: demo, domainPack: "pos-fnb" });
  assert.match(designMd, /Kontrak 5 Kondisi Layar Spesifik Proyek/);

  const prdMd = exportPrdToMarkdown(demo.prd!);
  assert.match(prdMd, /Blueprint Arsitektur & Pro-Builder SOP/);

  const taskCopy = buildCopyableTaskPrompt(demo.tasks!.tasks[2], demo.prd, "Antigravity");
  assert.match(taskCopy, /Prinsip Eksekusi PlanForge/i);
  assert.match(taskCopy, /pendekatan Y/i);
  assert.match(taskCopy, /Kontrak Data & API Terkait/);
  assert.match(taskCopy, /Konteks Blueprint & SOP/);

  for (const mode of ["global-mcp", "cli-only", "project-mcp"] as const) {
    const agentsMd = buildLeanMcpRulesMarkdown({
      projectDir: "D:\\PROJECTS\\warung-kasir-v3",
      agentKey: "agy",
      projectName: "WarungKasir Pro",
      connectMode: mode
    });
    assert.match(agentsMd, /\.planforge\/SOP\.md/, `AGENTS.md (${mode}) must reference .planforge/SOP.md`);
    assert.match(agentsMd, /\.planforge\/DESIGN\.md/);
  }

  // Fallback exportSopToMarkdown on legacy plan without blueprint_sop
  const legacyPrd = structuredClone(demo.prd!);
  delete legacyPrd.blueprint_sop;
  const fallbackSop = exportSopToMarkdown(legacyPrd, "Legacy App");
  assert.match(fallbackSop, /5 Hukum Wajib Pro-Builder/);
});

test("V3 WebChat 2-Step Anti-Fatigue: builds Step 1 + Step 2 prompts, recognizes Step 1 softly, and merges Part 1 + Part 2 into a ready PlanBundle", () => {
  const demo = getDemoPlanV2("pos-fnb");
  const cfg = {
    idea: "Aplikasi kasir warung FnB dengan QR menu, snapshot harga, dan rekap harian",
    domainPack: "pos-fnb" as const,
    language: "Bahasa Indonesia"
  };

  const step1Prompt = buildWebChatStep1SpecPrompt(cfg, { includeDiscoveryInChat: false });
  assert.match(step1Prompt, /BAGIAN 1/i);
  assert.match(step1Prompt, /blueprint_sop/);
  assert.match(step1Prompt, /"axes_profile":/);
  assert.ok(step1Prompt.includes(WEBCHAT_START_MARKER));
  assert.ok(step1Prompt.includes(WEBCHAT_END_MARKER));

  const step1Reply = [
    "Berikut Bagian 1 spesifikasi lengkap tanpa tasks:",
    WEBCHAT_START_MARKER,
    "```json",
    JSON.stringify({ brief: demo.brief, prd: demo.prd, roadmap: demo.roadmap }),
    "```",
    WEBCHAT_END_MARKER
  ].join("\n");

  const step1Check = parseWebChatBundleText(step1Reply, cfg);
  assert.equal(step1Check.ok, true);
  assert.equal(step1Check.isStep1Only, true);
  assert.match(step1Check.step1Notice || "", /Bagian 1.*berhasil terbaca.*Prompt Langkah 2/i);

  const step2Prompt = buildWebChatStep2TasksPrompt(cfg, step1Check.bundle);
  assert.match(step2Prompt, /BAGIAN 2/i);
  assert.match(step2Prompt, /M-001/);
  assert.match(step2Prompt, /Layar Kasir Cepat/);
  assert.match(step2Prompt, /R-001/);
  assert.match(step2Prompt, /4-8 kalimat/i);

  const step2Reply = [
    "Berikut daftar tasks mendalam untuk seluruh milestone:",
    WEBCHAT_START_MARKER,
    "```json",
    JSON.stringify({ tasks: demo.tasks }),
    "```",
    WEBCHAT_END_MARKER
  ].join("\n");

  const mergedText = mergeWebChatContinuation(step1Reply, step2Reply);
  const finalParsed = parseWebChatBundleText(mergedText, cfg);
  assert.equal(finalParsed.ok, true, `Merged 2-step parse failed: ${finalParsed.error}`);
  assert.equal(finalParsed.isStep1Only, undefined);
  assert.equal(finalParsed.health?.ready, true, `Blockers: ${JSON.stringify(finalParsed.health?.blockers)}`);
  assert.equal(finalParsed.health?.blockers.length, 0);
  assert.ok((finalParsed.bundle?.tasks?.tasks.length || 0) >= 4);
  assert.ok(finalParsed.bundle?.prd?.blueprint_sop?.conflict_matrix_md);

  // Truncated Part 2 must NEVER be silently dropped into a 0-task Step-1-only success
  const truncatedStep2 = `${WEBCHAT_START_MARKER}\n\`\`\`json\n{"tasks":{"tasks":[{"id":"T-001","title":"Cut off`;
  const mergedTrunc = mergeWebChatContinuation(step1Reply, truncatedStep2);
  const parsedTrunc = parseWebChatBundleText(mergedTrunc, cfg);
  assert.equal(parsedTrunc.ok, false);
  assert.equal(parsedTrunc.isTruncated, true);
  assert.ok(parsedTrunc.continuePrompt && parsedTrunc.continuePrompt.length > 20);

  // Duplicate Step 1 pasted into Box 2 must return a clear Part 2 error (never ok: true with 0 tasks)
  const mergedDup = mergeWebChatContinuation(step1Reply, step1Reply);
  const parsedDup = parseWebChatBundleText(mergedDup, cfg);
  assert.equal(parsedDup.ok, false);
  assert.match(parsedDup.error || "", /Bagian 2 belum memuat daftar tasks/i);
});

test("V3 Worker v2 surgical context: MCP and CLI next_task/get_task inject agent_prompt, data/API contracts, .planforge/SOP.md, and fix [object Object] sub_features", async () => {
  const rootWorker = path.resolve(process.cwd(), "../../worker.mjs");
  assert.ok(fs.existsSync(rootWorker), "Root worker.mjs must exist");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-worker-v3-ctx-"));
  try {
    const demo = structuredClone(getDemoPlanV2("pos-fnb"));
    // Verify demo features actually have object-shaped sub_features that previously caused "[object Object]"
    assert.equal(typeof demo.prd!.features[0].sub_features[0], "object");
    demo.prd!.features[0].sub_features[1] = {
      name: "Panel Bayar $100",
      description: "Nominal $& tanpa korupsi regex"
    };
    demo.tasks!.tasks[0].agent_prompt =
      "RESEP_BEDAH_T001: Bangun layar kasir 360px memakai INTEGER Rupiah, 5 kondisi UI lengkap, dan unit test subtotal.";
    demo.tasks!.tasks[2].agent_prompt =
      "RESEP_BEDAH_T003: Kunci POST /api/transactions secara atomik dengan UNIQUE(client_tx_id) dan unit test double-submit.";

    const files = buildPlanforgeBundleFiles({
      bundle: demo,
      gates: defaultGatesConfig("agy"),
      domainPack: "pos-fnb",
      projectDir: tmpDir,
      agentKey: "agy",
      hasExistingProject: true,
      packageScripts: ["dev", "build", "test", "typecheck"]
    });
    for (const f of files) {
      const abs = path.join(tmpDir, f.path);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, f.content, "utf8");
    }

    fs.copyFileSync(rootWorker, path.join(tmpDir, ".planforge", "worker-core.mjs"));
    const v2Path = path.join(tmpDir, "worker.mjs");
    fs.writeFileSync(v2Path, buildWorkerV2SupervisorScript(), "utf8");

    // 1. Test CLI `next` & `get T-003`
    const cliNext = spawnSync(process.execPath, [v2Path, "cli", "next", "--dir", tmpDir], {
      cwd: tmpDir,
      encoding: "utf8",
      windowsHide: true
    });
    assert.equal(cliNext.status, 0, cliNext.stderr);
    assert.match(cliNext.stdout, /=== RESEP EKSEKUSI AGEN \(agent_prompt\) ===/);
    assert.match(cliNext.stdout, /RESEP_BEDAH_T001/);
    assert.match(cliNext.stdout, /\.planforge\/SOP\.md/);
    assert.match(cliNext.stdout, /Grid Menu Ketuk Cepat/);
    assert.match(cliNext.stdout, /Panel Bayar \$100: Nominal \$& tanpa korupsi regex/);
    assert.equal(cliNext.stdout.includes("[object Object]"), false, `CLI next leaked [object Object]: ${cliNext.stdout}`);

    // Unknown task ID in CLI get must NOT fall back to next_task or leak T-001 recipe
    const cliUnknown = spawnSync(process.execPath, [v2Path, "cli", "get", "T-999", "--dir", tmpDir], {
      cwd: tmpDir,
      encoding: "utf8",
      windowsHide: true
    });
    assert.equal(cliUnknown.status, 0, cliUnknown.stderr);
    assert.match(cliUnknown.stdout, /tidak ada/i);
    assert.equal(
      cliUnknown.stdout.includes("RESEP EKSEKUSI AGEN"),
      false,
      `CLI get T-999 must not leak T-001 context: ${cliUnknown.stdout}`
    );

    const cliGet = spawnSync(process.execPath, [v2Path, "cli", "get", "T-003", "--dir", tmpDir], {
      cwd: tmpDir,
      encoding: "utf8",
      windowsHide: true
    });
    assert.equal(cliGet.status, 0, cliGet.stderr);
    assert.match(cliGet.stdout, /RESEP_BEDAH_T003/);
    assert.match(cliGet.stdout, /=== KONTRAK DATA & API TERKAIT ===/);
    assert.match(cliGet.stdout, /\/api\/transactions/);
    assert.match(cliGet.stdout, /\.planforge\/SOP\.md/);
    assert.equal(cliGet.stdout.includes("[object Object]"), false, `CLI get leaked [object Object]: ${cliGet.stdout}`);

    // 2. Test MCP stdio `next_task` & `get_task`
    const proc = spawn(process.execPath, [v2Path, "mcp", "--dir", tmpDir], {
      cwd: tmpDir,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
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
        const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 15000);
        pending.set(id, (res) => {
          clearTimeout(timer);
          resolve(res);
        });
        proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });

    try {
      const nextRes = (await rpc("tools/call", { name: "next_task", arguments: {} })) as {
        result: { content: Array<{ text: string }> };
      };
      const nextText = nextRes.result.content[0].text;
      assert.match(nextText, /=== RESEP EKSEKUSI AGEN \(agent_prompt\) ===/);
      assert.match(nextText, /RESEP_BEDAH_T001/);
      assert.match(nextText, /\.planforge\/SOP\.md/);
      assert.match(nextText, /Grid Menu Ketuk Cepat/);
      assert.equal(nextText.includes("[object Object]"), false, `MCP next_task leaked [object Object]: ${nextText}`);

      const getRes = (await rpc("tools/call", { name: "get_task", arguments: { id: "T-003" } })) as {
        result: { content: Array<{ text: string }> };
      };
      const getText = getRes.result.content[0].text;
      assert.match(getText, /RESEP_BEDAH_T003/);
      assert.match(getText, /=== KONTRAK DATA & API TERKAIT ===/);
      assert.match(getText, /\/api\/transactions/);
      assert.match(getText, /=== HUKUM WAJIB PROYEK \(\.planforge\/SOP\.md & DESIGN\.md\) ===/);
      assert.equal(getText.includes("[object Object]"), false, `MCP get_task leaked [object Object]: ${getText}`);

      // Unknown task ID in MCP get_task must NOT fall back to next_task or leak T-001 recipe
      const badGetRes = (await rpc("tools/call", { name: "get_task", arguments: { id: "T-999" } })) as {
        result: { content: Array<{ text: string }> };
      };
      const badGetText = badGetRes.result.content[0].text;
      assert.match(badGetText, /tidak ada/i);
      assert.equal(
        badGetText.includes("RESEP EKSEKUSI AGEN"),
        false,
        `MCP get_task T-999 must not leak T-001 context: ${badGetText}`
      );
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
