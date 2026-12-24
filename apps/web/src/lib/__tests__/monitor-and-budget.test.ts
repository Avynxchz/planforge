import assert from "node:assert/strict";
import test from "node:test";
import {
  buildResumePromptV2,
  defaultGatesConfig,
  recommendedCallBudget,
  recommendedFullEvery,
  toWorkerGatesJson
} from "../plan-engine/connect-bundle.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import { evaluatePlanHealthV2 } from "../plan-engine/health.ts";
import {
  buildMonitorActivityLog,
  extractGateSummary,
  mergeDiskStatusesIntoTasks,
  resolveTaskAttempts,
  resolveWorkerCallMetrics,
  type WorkerStateDisk
} from "../plan-engine/monitor-helpers.ts";
import type { BriefDoc, TasksDoc } from "../plan-engine/schema.ts";
import { ensureWorkerReadyPlan, isHeavySsrProject } from "../plan-engine/worker-contract.ts";

test("resolveWorkerCallMetrics surfaces mcpCalls and giliranKe even when CLI calls is 0", () => {
  const state: WorkerStateDisk = {
    calls: 0,
    mcpCalls: 69,
    giliranKe: 10,
    doneTasks: 23,
    lastTask: "T-023"
  };
  const m = resolveWorkerCallMetrics(state);
  assert.equal(m.totalCalls, 69);
  assert.equal(m.mcpCalls, 69);
  assert.equal(m.giliranCount, 10);
  assert.equal(m.mode, "mcp");
});

test("resolveTaskAttempts displays 1x for first-pass MCP completions and preserves retry counts", () => {
  assert.equal(resolveTaskAttempts("selesai", 0), 1);
  assert.equal(resolveTaskAttempts("selesai", 3), 3);
  assert.equal(resolveTaskAttempts("gagal", 0), 1);
  assert.equal(resolveTaskAttempts("belum mulai", 0), 0);
});

test("buildMonitorActivityLog parses real GILIRAN history, task gates, and RUN_LOG commit SHAs without blank EVENT rows", () => {
  const state: WorkerStateDisk = {
    calls: 0,
    mcpCalls: 69,
    giliranKe: 10,
    tasks: {
      "T-023": {
        status: "selesai",
        tries: 0,
        finishedAt: "2026-11-24T16:57:28.988Z",
        gate: {
          hard: [
            { id: "build", pass: true, blocking: true },
            { id: "test", pass: true, blocking: true }
          ],
          verify: { pass: true, dilewati: false },
          behavior: { pass: true, dilewati: false, wajib: true }
        },
        note: "bukti: npm run build && npm run test -> exit 0"
      }
    },
    history: [
      {
        at: "2026-11-24T17:12:28.844Z",
        gate: "GILIRAN-10",
        from: "T-022",
        to: "T-023",
        cek: ["T-022=OK", "T-023=OK"],
        out: 'fixbug: {"fixed":["restore @lhci/cli","spawn error handler"]}\nperf: {"measured":"RUN2_MS=22753; LHCI mobile performance=0.99"}'
      }
    ]
  };
  const runLog = [
    "- [16:57:29]   commit T-023: [master 8c85733] T-023: Tambahkan gate Lighthouse mobile",
    "- [17:12:29]   commit GILIRAN-10: [master b27015a] GILIRAN-10: audit/fix/refactor/performa T-022..T-023"
  ].join("\n");

  const gateSummary = extractGateSummary(state.tasks!["T-023"]);
  assert.equal(gateSummary.hardPassed, 2);
  assert.equal(gateSummary.hardTotal, 2);
  assert.equal(gateSummary.verifyPass, true);
  assert.equal(gateSummary.behaviorPass, true);

  const feed = buildMonitorActivityLog(state, { "T-023": "Tambahkan gate Lighthouse mobile" }, runLog);
  assert.equal(feed.length, 2);
  assert.equal(feed[0].title, "GILIRAN-10");
  assert.equal(feed[0].commit, "b27015a");
  assert.ok(feed[0].badge.includes("T-022..T-023"));
  assert.ok(feed[0].detail.includes("2 perbaikan"));
  assert.equal(feed[1].title, "T-023");
  assert.equal(feed[1].commit, "8c85733");
  assert.ok(feed[1].detail.includes("Tambahkan gate Lighthouse mobile"));
  assert.ok(feed.every((ev) => ev.title !== "EVENT" && ev.detail.trim().length > 0));
});

test("mergeDiskStatusesIntoTasks updates Studio task statuses while keeping rich task fields intact", () => {
  const studioDoc: TasksDoc = {
    tasks: [
      {
        id: "T-001",
        title: "Inisialisasi proyek",
        feature: "Scaffold",
        milestone_ref: "M-001",
        requirement_refs: ["R-001"],
        layer: "scaffold",
        priority: "utama",
        size: "S",
        status: "belum mulai",
        depends_on: [],
        files_or_areas: ["package.json"],
        description: "Inisialisasi Vite",
        acceptance_criteria: ["Build sukses"],
        verification: "npm run build",
        agent_hint: "",
        agent_prompt: ""
      },
      {
        id: "T-002",
        title: "Bangun Hero",
        feature: "Hero",
        milestone_ref: "M-001",
        requirement_refs: ["R-001"],
        layer: "ui",
        priority: "utama",
        size: "S",
        status: "belum mulai",
        depends_on: ["T-001"],
        files_or_areas: ["src/components/Hero.tsx"],
        description: "Hero responsif",
        acceptance_criteria: ["Tampil di 360px"],
        verification: "npm run build",
        agent_hint: "",
        agent_prompt: ""
      }
    ]
  };

  const { updated, changedCount } = mergeDiskStatusesIntoTasks(studioDoc, [
    { id: "T-001", status: "selesai" },
    { id: "T-002", status: "dikerjakan" }
  ]);
  assert.equal(changedCount, 2);
  assert.equal(updated.tasks[0].status, "selesai");
  assert.equal(updated.tasks[0].description, "Inisialisasi Vite");
  assert.equal(updated.tasks[1].status, "dikerjakan");
  assert.deepEqual(updated.tasks[1].files_or_areas, ["src/components/Hero.tsx"]);

  const secondPass = mergeDiskStatusesIntoTasks(updated, [
    { id: "T-001", status: "selesai" },
    { id: "T-002", status: "dikerjakan" }
  ]);
  assert.equal(secondPass.changedCount, 0);
});

test("recommendedCallBudget and toWorkerGatesJson auto-scale limits for 23-task plans", () => {
  const rec = recommendedCallBudget(23, 2);
  assert.ok(rec.maxCallsPerRun >= 120, `expected >= 120, got ${rec.maxCallsPerRun}`);
  assert.ok(rec.maxCalls >= rec.maxCallsPerRun * 2);

  const legacyGates = defaultGatesConfig("agy");
  legacyGates.fullEvery = 2;
  legacyGates.limits.maxCallsPerRun = 40;
  legacyGates.limits.maxCalls = 120;

  const emitted = toWorkerGatesJson(legacyGates, { taskCount: 23 }) as {
    limits: { maxCallsPerRun: number; maxCalls: number };
  };
  assert.equal(emitted.limits.maxCallsPerRun, rec.maxCallsPerRun);
  assert.equal(emitted.limits.maxCalls, rec.maxCalls);
});

test("evaluatePlanHealthV2 detects stray non-Latin CJK tokens leaked in Brief", () => {
  const badBrief: BriefDoc = {
    project_name: "Portofolio SMK",
    one_liner: `Portofolio cepat \u4e2d\u6587`,
    domain_pack: "landing-static",
    audience: "Recruiter",
    first_win: "Tampil dalam 1 detik",
    brief: "Ringkasan singkat",
    primary_workflows: [],
    assumptions: [],
    defaults_chosen: [],
    cut_from_mvp: [],
    success_signals: [],
    questions: [],
    ai_questions: [],
    user_answers: []
  };
  const report = evaluatePlanHealthV2({ brief: badBrief });
  assert.ok(
    report.blockers.some((b) => b.code === "stray-cjk"),
    "expected stray-cjk blocker when brief contains stray CJK characters"
  );
});

test("anti-timeout optimizer detects Next.js SSR, recommends fullEvery=1, preserves explicit UI npm run build, and builds resume prompt", () => {
  const nextDemo = getDemoPlanV2("pos-fnb");
  assert.equal(isHeavySsrProject(nextDemo.prd, nextDemo.tasks?.tasks), true);
  assert.equal(recommendedFullEvery(nextDemo), 1);

  const viteDemo = getDemoPlanV2("game-3d");
  assert.equal(isHeavySsrProject(viteDemo.prd, viteDemo.tasks?.tasks), false);
  assert.equal(recommendedFullEvery(viteDemo), 2);

  // Simulate UI tasks repeating `npm run build` alongside browser behavior
  nextDemo.tasks!.tasks.forEach((t, idx) => {
    if (idx > 0) {
      t.verification = "npm run build";
      t.behavior = {
        url: "http://127.0.0.1:3000/",
        viewport: { width: 390, height: 844 },
        server: { cmd: "npm run dev -- -H 127.0.0.1 -p 3000", ready: "http://127.0.0.1:3000/", timeoutSec: 90 },
        checks: [{ type: "visible", selector: "body" }]
      };
    }
  });
  const prepared = ensureWorkerReadyPlan(nextDemo, {
    hasExistingProject: true,
    packageScripts: ["dev", "build", "start", "test"]
  });
  assert.equal(prepared.bundle.tasks!.tasks[1].verification, "npm run build");
  assert.ok(!prepared.autoFixes.some((f) => /npm test/i.test(f)));

  const gatesOut = toWorkerGatesJson(defaultGatesConfig("agy"), {
    taskCount: 22,
    maxSafeFullEvery: 1
  }) as { limits: { fullEvery: number; maxCallsPerRun: number } };
  assert.equal(gatesOut.limits.fullEvery, 1);
  assert.ok(gatesOut.limits.maxCallsPerRun >= 140);

  const resume = buildResumePromptV2({
    projectDir: "D:/PROJECTS/testing-planforge/chatwebclaude",
    agentKey: "agy",
    doneTasks: 6,
    totalTasks: 22,
    lastTask: "T-006",
    nextTaskId: "T-007",
    nextTaskTitle: "Bangun halaman Booking Saya",
    giliranCount: 3
  });
  assert.match(resume, /6\/22 task selesai/);
  assert.match(resume, /T-007/);
  assert.match(resume, /planforge-chatwebclaude-/);
  assert.match(resume, /JANGAN mengulang task yang sudah selesai/);
});
