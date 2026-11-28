import assert from "node:assert/strict";
import test from "node:test";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import {
  applyRepairPatchesV2,
  evaluatePlanHealthV2,
  sanitizeStrayCjkDeep,
  sanitizeStrayCjkText
} from "../plan-engine/health.ts";
import { applyRefinementWithCascade } from "../plan-engine/refine.ts";

test("playtest fix: sanitizeStrayCjkDeep strips leaked CJK tokens & full-width punctuation from Brief and PRD", () => {
  const demo = structuredClone(getDemoPlanV2("pos-fnb"));
  const cjkSample = "\u8bbe\u8ba1\u9700\u6c42";
  const fullwidthComma = "\uFF0C";
  demo.brief!.brief = `Aplikasi kasir cepat${fullwidthComma} bebas ${cjkSample} dan stabil.`;
  demo.brief!.questions[0]!.question = `Bagaimana alur ${cjkSample} di kasir?`;

  // Raw health detector MUST still detect the stray CJK blocker before cleanup
  const rawHealth = evaluatePlanHealthV2(demo);
  assert.ok(
    rawHealth.blockers.some((b) => b.code === "stray-cjk"),
    "Raw evaluator must catch stray-cjk blocker"
  );

  // Sanitizer strips CJK and resolves the blocker to 0
  const cleaned = sanitizeStrayCjkDeep(demo);
  assert.ok(cleaned.cleanedCount >= 2);
  assert.equal(cleaned.value.brief!.brief, "Aplikasi kasir cepat, bebas dan stabil.");
  assert.equal(cleaned.value.brief!.questions[0]!.question, "Bagaimana alur di kasir?");

  const cleanHealth = evaluatePlanHealthV2(cleaned.value);
  assert.equal(
    cleanHealth.blockers.filter((b) => b.code === "stray-cjk").length,
    0,
    "Stray CJK blocker must be 0 after sanitizeStrayCjkDeep"
  );

  // Direct text helper no-op on clean Latin string
  const noop = sanitizeStrayCjkText("Target respons API < 200ms");
  assert.equal(noop.changed, false);
  assert.equal(noop.text, "Target respons API < 200ms");
});

test("playtest fix: unmeasurable-nfr no longer false-positives on Indonesian measurable targets", () => {
  const demo = structuredClone(getDemoPlanV2("pos-fnb"));
  demo.prd!.non_functional = [
    {
      id: "N-001",
      category: "performance",
      title: "Lighthouse skor tinggi",
      target: "Performance minimal 85, Accessibility minimal 90, dan Best Practices minimal 90."
    },
    {
      id: "N-002",
      category: "accessibility",
      title: "Area sentuh mobile",
      target: "Semua tombol utama memiliki area sentuh minimal 44x44 piksel dan berfungsi di layar 320 piksel lebar."
    },
    {
      id: "N-003",
      category: "reliability",
      title: "Kestabilan runtime",
      target: "Tidak ada error JavaScript terdeteksi saat pengguna menyelesaikan transaksi."
    },
    {
      id: "N-004",
      category: "performance",
      title: "Kecepatan umum",
      target: "Aplikasi harus terasa cepat dan nyaman dipakai setiap hari."
    }
  ];

  const health = evaluatePlanHealthV2(demo);
  const nfrWarnings = health.suggestions.filter((s) => s.code === "unmeasurable-nfr");
  assert.deepEqual(
    nfrWarnings.map((w) => w.targetId),
    ["N-004"],
    "Only genuinely unmeasurable N-004 should be flagged; N-001..N-003 must pass"
  );
});

test("playtest fix: applyRepairPatchesV2 can surgically fix a targeted suggestion without adding blockers", () => {
  const demo = structuredClone(getDemoPlanV2("pos-fnb"));
  demo.prd!.non_functional = [
    {
      id: "N-009",
      category: "performance",
      title: "Respon halaman",
      target: "Halaman harus terasa cepat."
    }
  ];

  const before = evaluatePlanHealthV2(demo);
  const target = before.suggestions.find((s) => s.code === "unmeasurable-nfr" && s.targetId === "N-009");
  assert.ok(target, "Target N-009 suggestion must exist");

  const repaired = applyRepairPatchesV2(
    demo,
    {
      patches: [
        {
          document: "prd",
          collection: "non_functional",
          action: "update",
          target_id: "N-009",
          object: {
            id: "N-009",
            category: "performance",
            title: "Respon halaman",
            target: "Waktu muat awal LCP < 1.5 detik pada koneksi 4G."
          }
        }
      ]
    },
    "",
    { targetIssue: target }
  );

  assert.equal(repaired.applied, 1);
  assert.equal(repaired.health.blockers.length, 0);
  assert.equal(
    repaired.health.suggestions.some((s) => s.targetId === "N-009"),
    false,
    "Targeted N-009 suggestion must be resolved"
  );
  assert.ok(repaired.health.score >= before.score);
});

test("playtest fix: Chat & Revisi Safety Regression Guard prevents destructive AI patches from crashing Health score", () => {
  const demo = structuredClone(getDemoPlanV2("pos-fnb"));
  const before = evaluatePlanHealthV2(demo);
  assert.equal(before.blockers.length, 0);
  assert.ok(before.score >= 90);

  // Simulate a destructive MiniMax refinement response that wipes verification & requirements on tasks
  const destructiveAiResponse = {
    reply: "Saya sudah memperbarui task untuk Anda.",
    patches: [
      {
        document: "tasks" as const,
        collection: "tasks" as const,
        action: "update" as const,
        target_id: "T-001",
        object: {
          id: "T-001",
          verification: "",
          requirement_refs: [],
          acceptance_criteria: []
        }
      },
      {
        document: "tasks" as const,
        collection: "tasks" as const,
        action: "update" as const,
        target_id: "T-002",
        object: {
          id: "T-002",
          verification: "buka browser lalu cek manual tampilannya",
          requirement_refs: ["R-999"]
        }
      }
    ],
    sync_notes: ["Mencoba ubah task"]
  };

  const result = applyRefinementWithCascade(demo, destructiveAiResponse);
  assert.equal(result.health.blockers.length, 0, "Safety Guard must block destructive patches from adding blockers");
  assert.equal(result.afterScore, before.score, "Health score must never crash from destructive AI patches");
  assert.equal(result.appliedPatches, 0);
  assert.ok(result.skippedPatches.length >= 2);
  assert.match(result.reply, /Safety Guard/i);
});
