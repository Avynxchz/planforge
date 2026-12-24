"use client";

import { memo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  PencilLine,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2
} from "lucide-react";
import {
  defaultGatesConfig,
  recommendedCallBudget,
  type GatesConfigV2
} from "@/lib/plan-engine/connect-bundle";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

const WATCHLIST_PRESETS: Array<{ label: string; rule: string }> = [
  {
    label: "Anti-Slop & Visual Craft",
    rule: "Hero maks 2 tombol CTA, filter/tab muat 1 baris di desktop tanpa orphan wrap, dan kontras logo/SVG >= 4.5:1 di mode Terang & Gelap"
  },
  {
    label: "Ponytail (0 Unused Deps)",
    rule: "Utamakan HTML/CSS/Browser API native dan hapus dependensi menganggur di package.json yang tidak di-import di src/"
  },
  {
    label: "Integer Rupiah (tanpa koma)",
    rule: "Gunakan integer Rupiah (tanpa float) untuk seluruh perhitungan harga & subtotal"
  },
  {
    label: "Cegah double-submit",
    rule: "Cegah double-submit dengan idempotency key & tombol loading terkunci"
  },
  {
    label: "Validasi Zod",
    rule: "Validasi semua payload API dengan Zod sebelum menyentuh database"
  },
  {
    label: "Limit DPR Canvas",
    rule: "Batasi devicePixelRatio <= 1.5 dan bersihkan resource Three.js/Canvas saat unmount"
  }
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export const GatesHubView = memo(function GatesHubView({
  projectTitle = "Proyek baru",
  projectSubtitle = "Atur aturan wajib proyek, gerbang terminal, budget, dan prompt review agen.",
  hideHeader = false,
  gates,
  taskCount = 0,
  surfaceTone = "night",
  onSaveGates,
  onToast
}: {
  projectTitle?: string;
  projectSubtitle?: string;
  hideHeader?: boolean;
  gates: GatesConfigV2;
  taskCount?: number;
  surfaceTone?: StudioSurfaceTone;
  onSaveGates: (next: GatesConfigV2) => void;
  onToast: (msg: string) => void;
}) {
  const isDay = surfaceTone === "day";
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const inputCls = isDay
    ? "rounded-xl border border-[#0f172a]/[0.11] bg-[#f8fafc] text-[#0f172a] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] focus:bg-white"
    : "rounded-xl border border-white/12 bg-[#080a0f] text-white placeholder-slate-500 outline-none focus:border-white/28";
  const primaryBtnCls = isDay
    ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
    : "bg-white text-[#090b10] hover:bg-slate-100";
  const secondaryBtnCls = isDay
    ? "border-[#0f172a]/[0.11] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
    : "border-white/14 bg-white/[0.05] text-slate-200 hover:bg-white/10 hover:text-white";

  const [draft, setDraft] = useState<GatesConfigV2>(gates);
  const [newWatchItem, setNewWatchItem] = useState("");
  const [expandedGateIds, setExpandedGateIds] = useState<Record<string, boolean>>({});
  const [lightPromptExpanded, setLightPromptExpanded] = useState(true);

  const budgetRec = recommendedCallBudget(taskCount, draft.fullEvery);
  const belowRecommended =
    taskCount > 0 &&
    ((draft.limits.maxCallsPerRun ?? Infinity) < budgetRec.maxCallsPerRun ||
      (draft.limits.maxCalls ?? Infinity) < budgetRec.maxCalls);
  const enabledFullGateCount = draft.fullGates.filter((g) => g.enabled).length;

  function commit(next: GatesConfigV2, silent = false) {
    setDraft(next);
    onSaveGates(next);
    if (!silent) onToast("Pengaturan Gates & Watchlist diperbarui di editor");
  }

  function addWatchItem(text: string) {
    const clean = text.trim();
    if (!clean) return;
    if (draft.watchlist.includes(clean)) {
      onToast("Aturan tersebut sudah ada di Watchlist.");
      return;
    }
    const next = { ...draft, watchlist: [...draft.watchlist, clean] };
    setNewWatchItem("");
    commit(next);
  }

  function removeWatchItem(idx: number) {
    commit({ ...draft, watchlist: draft.watchlist.filter((_, i) => i !== idx) });
  }

  function toggleGateEditor(id: string) {
    setExpandedGateIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-5">
      {/* Unified Header Row (Image 2 layout, PlanForge v2 Day/Night typography) */}
      {!hideHeader && (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p
              className={`font-mono text-[11px] font-medium uppercase tracking-[0.14em] ${
                isDay ? "text-[#2563eb]" : "text-slate-400"
              }`}
            >
              Gates &amp; Prompts · {projectTitle}
            </p>
            <div className="mt-1 flex items-center gap-2.5">
              <h1
                className={`font-display truncate text-[26px] font-bold leading-tight tracking-[-0.025em] ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
              >
                {projectTitle}
              </h1>
              <span
                title="Gates aktif"
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500"
              />
            </div>
            <p
              className={`mt-1 max-w-2xl truncate text-[13px] ${
                isDay ? "text-[#475569]" : "text-slate-400"
              }`}
            >
              {projectSubtitle}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                commit(defaultGatesConfig(draft.agent), true);
                onToast("Gates & prompt dikembalikan ke default");
              }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${secondaryBtnCls}`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset ke Default</span>
            </button>
            <button
              type="button"
              onClick={() => commit(draft)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-sm transition ${primaryBtnCls}`}
            >
              <Save className="h-3.5 w-3.5" />
              <span>Simpan Semua Gates</span>
            </button>
          </div>
        </div>
      )}

      {/* Asymmetric 2-Column Workspace Grid (~58% Left Controls / ~42% Right Always-Visible Prompts) */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.36fr)_minmax(0,1fr)]">
        {/* LEFT COLUMN: Watchlist + Hard Checks 2x2 + Budget 4-Col */}
        <div className="space-y-4">
          {/* 1. Watchlist-First Card */}
          <section className={`${cardCls} rounded-[22px] p-5`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span
                  className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                    isDay ? "text-[#2563eb]" : "text-emerald-300"
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Watchlist-First · Prioritas Audit Agen</span>
                </span>
                <h2
                  className={`font-display mt-1 text-[16px] font-bold tracking-[-0.02em] ${
                    isDay ? "text-[#0f172a]" : "text-white"
                  }`}
                >
                  Aturan Wajib Proyek yang Tidak Boleh Terlewat
                </h2>
                <p className={`mt-1 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                  Otomatis disuntikkan ke{" "}
                  <code
                    className={`rounded px-1.5 py-0.5 font-mono text-[10.5px] ${
                      isDay ? "bg-[#f1f5f9] text-[#0f172a]" : "bg-white/10 text-slate-200"
                    }`}
                  >
                    .planforge/gates.json
                  </code>{" "}
                  dan diaudit{" "}
                  <code
                    className={`rounded px-1.5 py-0.5 font-mono text-[10.5px] ${
                      isDay ? "bg-[#f1f5f9] text-[#0f172a]" : "bg-white/10 text-slate-200"
                    }`}
                  >
                    worker.mjs
                  </code>{" "}
                  di tiap Full Gate.
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[10.5px] font-semibold ${
                  isDay
                    ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                    : "border-emerald-400/25 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                {draft.watchlist.length} aturan aktif
              </span>
            </div>

            {/* Add Watchlist Form */}
            <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newWatchItem}
                onChange={(e) => setNewWatchItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addWatchItem(newWatchItem);
                  }
                }}
                placeholder="Tambah aturan wajib baru (mis. Jangan simpan password plaintext)..."
                className={`h-9 flex-1 px-3 text-xs ${inputCls}`}
              />
              <button
                type="button"
                onClick={() => addWatchItem(newWatchItem)}
                className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${primaryBtnCls}`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Watchlist</span>
              </button>
            </div>

            {/* Clean Concise Preset Chips */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {WATCHLIST_PRESETS.map((preset) => {
                const added = draft.watchlist.includes(preset.rule);
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => addWatchItem(preset.rule)}
                    title={preset.rule}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      added
                        ? isDay
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                        : isDay
                          ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569] hover:border-[#2563eb] hover:bg-blue-50/60 hover:text-[#0f172a]"
                          : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {added ? <Check className="h-3 w-3" /> : <span>+</span>}
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Watchlist Items */}
            <div className="mt-3.5 space-y-2">
              {draft.watchlist.length === 0 ? (
                <p
                  className={`rounded-xl border border-dashed p-4 text-center text-xs ${
                    isDay ? "border-[#cbd5e1] text-[#64748b]" : "border-white/10 text-slate-500"
                  }`}
                >
                  Watchlist masih kosong — tambahkan aturan khusus proyekmu di atas.
                </p>
              ) : (
                draft.watchlist.map((item, idx) => (
                  <div
                    key={item}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                      isDay
                        ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                        : "border-white/[0.08] bg-white/[0.025]"
                    }`}
                  >
                    <div className="flex min-w-0 items-baseline gap-2.5">
                      <span
                        className={`shrink-0 font-mono text-[11px] font-bold ${
                          isDay ? "text-[#2563eb]" : "text-emerald-300"
                        }`}
                      >
                        {pad2(idx + 1)}.
                      </span>
                      <span
                        className={`leading-relaxed ${isDay ? "text-[#0f172a]" : "text-slate-100"}`}
                      >
                        {item}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeWatchItem(idx)}
                      title="Hapus dari watchlist"
                      aria-label={`Hapus aturan ${idx + 1}`}
                      className={`shrink-0 rounded-lg p-1 transition ${
                        isDay
                          ? "text-[#94a3b8] hover:bg-rose-50 hover:text-rose-600"
                          : "text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* 2. Hard Checks (Terminal Verification Gates — 2x2 Grid) */}
          <section className={`${cardCls} rounded-[22px] p-5`}>
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl border ${
                    isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-emerald-400/25 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  <Terminal className="h-4 w-4" />
                </div>
                <div>
                  <h3 className={`text-sm font-bold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                    Hard Checks (Gerbang Terminal)
                  </h3>
                  <p className={`text-xs ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                    Dijalankan oleh <code>worker.mjs</code> setiap kali agen memanggil{" "}
                    <code>mark_done</code>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => commit(draft)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition ${primaryBtnCls}`}
              >
                <Save className="h-3.5 w-3.5" />
                <span>Simpan</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {draft.hardChecks.map((hc, idx) => (
                <div
                  key={hc.id}
                  className={`rounded-2xl border p-3.5 transition ${
                    hc.enabled
                      ? isDay
                        ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                        : "border-white/12 bg-white/[0.03]"
                      : isDay
                        ? "border-[#0f172a]/[0.06] bg-[#f8fafc]/50 opacity-65"
                        : "border-white/[0.06] bg-white/[0.015] opacity-65"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      className={`inline-flex min-w-0 cursor-pointer items-center gap-2 text-xs font-semibold ${
                        isDay ? "text-[#0f172a]" : "text-white"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={hc.enabled}
                        style={{ colorScheme: isDay ? "light" : "dark" }}
                        onChange={(e) => {
                          const nextChecks = draft.hardChecks.map((item, i) =>
                            i === idx ? { ...item, enabled: e.target.checked } : item
                          );
                          commit({ ...draft, hardChecks: nextChecks }, true);
                        }}
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isDay ? "accent-[#2563eb]" : "accent-emerald-400"
                        }`}
                      />
                      <span className="truncate">{hc.label}</span>
                    </label>

                    <label
                      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                        hc.blocking
                          ? isDay
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-rose-400/30 bg-rose-500/12 text-rose-300"
                          : isDay
                            ? "border-[#0f172a]/[0.08] bg-white text-[#64748b]"
                            : "border-white/10 bg-white/[0.03] text-slate-400"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={hc.blocking}
                        style={{ colorScheme: isDay ? "light" : "dark" }}
                        onChange={(e) => {
                          const nextChecks = draft.hardChecks.map((item, i) =>
                            i === idx ? { ...item, blocking: e.target.checked } : item
                          );
                          commit({ ...draft, hardChecks: nextChecks }, true);
                        }}
                        className="h-3 w-3 accent-rose-500"
                      />
                      <span>Blocking</span>
                    </label>
                  </div>

                  <input
                    type="text"
                    value={hc.cmd}
                    onChange={(e) => {
                      const nextChecks = draft.hardChecks.map((item, i) =>
                        i === idx ? { ...item, cmd: e.target.value } : item
                      );
                      setDraft({ ...draft, hardChecks: nextChecks });
                    }}
                    onBlur={() => commit(draft, true)}
                    className={`mt-2.5 h-8 w-full rounded-lg border px-2.5 font-mono text-[11px] outline-none ${
                      isDay
                        ? "border-[#0f172a]/[0.09] bg-white text-emerald-700 focus:border-[#2563eb]"
                        : "border-white/10 bg-[#05060a] text-emerald-200 focus:border-white/25"
                    }`}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* 3. Budget & Full Gate Frequency (4-Column Horizontal Row) */}
          <section className={`${cardCls} rounded-[22px] p-5`}>
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl border ${
                    isDay
                      ? "border-blue-200 bg-blue-50 text-[#2563eb]"
                      : "border-sky-400/25 bg-sky-500/10 text-sky-300"
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h3 className={`text-sm font-bold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                    Batas Budget &amp; Frekuensi Full Gate
                  </h3>
                  <p className={`text-[11.5px] ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                    {taskCount > 0 ? (
                      <>
                        Auto-budget untuk {taskCount} task:{" "}
                        <strong className={isDay ? "text-emerald-700" : "text-emerald-300"}>
                          {budgetRec.maxCallsPerRun} calls/run
                        </strong>{" "}
                        &amp;{" "}
                        <strong className={isDay ? "text-emerald-700" : "text-emerald-300"}>
                          {budgetRec.maxCalls} total
                        </strong>
                        .
                      </>
                    ) : (
                      "Worker v2 Async aktif: ritme ideal tiap 5 atau 10 task tanpa risiko timeout MCP."
                    )}
                  </p>
                </div>
              </div>
              {belowRecommended && (
                <button
                  type="button"
                  onClick={() =>
                    commit({
                      ...draft,
                      limits: {
                        ...draft.limits,
                        maxCallsPerRun: draft.limits.maxCallsPerRun === null ? null : Math.max(
                          draft.limits.maxCallsPerRun,
                          budgetRec.maxCallsPerRun
                        ),
                        maxCalls: draft.limits.maxCalls === null ? null : Math.max(draft.limits.maxCalls, budgetRec.maxCalls)
                      }
                    })
                  }
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
                    isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Auto-Budget ({budgetRec.maxCallsPerRun})</span>
                </button>
              )}
            </div>

            {/* Quick Worker v2 Full Gate Cadence Presets (5 / 8 / 10 tasks) */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`font-mono text-[10px] uppercase tracking-wider ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                  Ritme GILIRAN cepat:
                </span>
                {[
                  { n: 5, label: "Tiap 5 task (Ideal)" },
                  { n: 8, label: "Tiap 8 task" },
                  { n: 10, label: "Tiap 10 task (Super Hemat)" }
                ].map((preset) => {
                  const isActive = draft.fullEvery === preset.n;
                  return (
                    <button
                      key={preset.n}
                      type="button"
                      onClick={() => commit({ ...draft, fullEvery: preset.n }, true)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        isActive
                          ? isDay
                            ? "border-[#0f172a] bg-[#0f172a] text-white"
                            : "border-white bg-white text-[#090b10]"
                          : isDay
                            ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#334155] hover:border-[#0f172a]/25"
                            : "border-white/12 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={Boolean(draft.limits.fullAtMilestoneEnd)}
                  onChange={(e) =>
                    commit(
                      {
                        ...draft,
                        limits: { ...draft.limits, fullAtMilestoneEnd: e.target.checked }
                      },
                      true
                    )
                  }
                  className="h-3.5 w-3.5 rounded accent-[#16a34a]"
                />
                <span className={isDay ? "text-[#475569]" : "text-slate-300"}>
                  Picu juga tiap akhir milestone
                </span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                {
                  label: "Full Gate (tiap N)",
                  value: draft.fullEvery,
                  min: 1,
                  max: 20,
                  step: 1,
                  onChange: (v: number) =>
                    commit({ ...draft, fullEvery: Math.max(1, Math.min(20, v || 5)) }, true),
                  note: draft.fullEvery >= 5 ? "Worker v2 Async aman" : "Sering (hemat kredit di 5-10)"
                },
                {
                  label: "Max Cost (USD)",
                  value: draft.limits.maxCostUsd,
                  min: 0,
                  max: 500,
                  step: 0.5,
                  onChange: (v: number) =>
                    commit(
                      { ...draft, limits: { ...draft.limits, maxCostUsd: Math.max(0, v || 0) } },
                      true
                    ),
                  note: "Biaya proyek"
                },
                {
                  label: "Max Calls / Run",
                  value: draft.limits.maxCallsPerRun,
                  min: 5,
                  max: 500,
                  step: 1,
                  onChange: (v: number) =>
                    commit(
                      {
                        ...draft,
                        limits: { ...draft.limits, maxCallsPerRun: Math.max(5, v || 120) }
                      },
                      true
                    ),
                  note: taskCount > 0 ? `Min. ${budgetRec.maxCallsPerRun}` : "Batas per sesi"
                },
                {
                  label: "Max Calls Total",
                  value: draft.limits.maxCalls,
                  min: 10,
                  max: 2000,
                  step: 1,
                  onChange: (v: number) =>
                    commit(
                      {
                        ...draft,
                        limits: { ...draft.limits, maxCalls: Math.max(10, v || 240) }
                      },
                      true
                    ),
                  note: taskCount > 0 ? `Min. ${budgetRec.maxCalls}` : "Total iterasi"
                }
              ].map((field) => (
                <label
                  key={field.label}
                  className={`rounded-2xl border p-3 text-xs ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                      : "border-white/[0.08] bg-white/[0.025]"
                  }`}
                >
                  <span
                    className={`block truncate font-mono text-[10px] font-semibold uppercase ${
                      isDay ? "text-[#475569]" : "text-slate-400"
                    }`}
                  >
                    {field.label}
                  </span>
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={field.value ?? ""}
                    placeholder={field.value === null ? "Tanpa batas" : undefined}
                    onChange={(e) => field.onChange(Number(e.target.value))}
                    className={`mt-1.5 h-8 w-full px-2.5 font-mono text-xs font-semibold ${inputCls}`}
                  />
                  <span
                    className={`mt-1.5 block truncate text-[10.5px] ${
                      isDay ? "text-[#64748b]" : "text-slate-500"
                    }`}
                  >
                    {field.note}
                  </span>
                </label>
              ))}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (~42%): ALWAYS-VISIBLE Light Review Prompt + 4 Full Gates */}
        <aside className={`${cardCls} rounded-[22px] p-5 xl:sticky xl:top-14`}>
          <div className="flex items-start justify-between gap-2 border-b pb-3.5 mb-4 border-current/0" style={{ borderColor: isDay ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.08)" }}>
            <div>
              <span
                className={`block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                  isDay ? "text-[#64748b]" : "text-slate-400"
                }`}
              >
                Pengaturan Lanjutan
              </span>
              <h2
                className={`font-display mt-0.5 text-[16px] font-bold tracking-[-0.02em] ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
              >
                Prompt Light Review &amp; Full Gates
              </h2>
            </div>
            <span
              className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                isDay
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
              }`}
            >
              {enabledFullGateCount}/{draft.fullGates.length} aktif
            </span>
          </div>

          {/* Block A: Light Review Prompt (After Every 1 Task) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="pf-light-review-prompt"
                className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] ${
                  isDay ? "text-[#475569]" : "text-slate-300"
                }`}
              >
                Prompt Light Review (Setiap Selesai 1 Task)
              </label>
              <button
                type="button"
                onClick={() => setLightPromptExpanded((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] transition ${
                  isDay
                    ? "text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a]"
                    : "text-slate-400 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                {lightPromptExpanded ? (
                  <>
                    <span>Ringkas</span>
                    <ChevronUp className="h-3 w-3" />
                  </>
                ) : (
                  <>
                    <span>Buka</span>
                    <ChevronDown className="h-3 w-3" />
                  </>
                )}
              </button>
            </div>

            {lightPromptExpanded ? (
              <textarea
                id="pf-light-review-prompt"
                rows={5}
                value={draft.lightReview}
                onChange={(e) => setDraft({ ...draft, lightReview: e.target.value })}
                onBlur={() => commit(draft, true)}
                className={`w-full resize-y p-3 font-mono text-[11px] leading-relaxed ${inputCls}`}
              />
            ) : (
              <button
                type="button"
                onClick={() => setLightPromptExpanded(true)}
                className={`w-full rounded-xl border p-3 text-left font-mono text-[11px] leading-relaxed transition ${
                  isDay
                    ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#475569] hover:border-[#2563eb]"
                    : "border-white/10 bg-[#080a0f] text-slate-400 hover:border-white/25"
                }`}
              >
                <span className="line-clamp-2">{draft.lightReview}</span>
              </button>
            )}
          </div>

          {/* Block B: 4 Full Gates (Audit -> Fix -> Refactor -> Performance) */}
          <div className="mt-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] ${
                  isDay ? "text-[#475569]" : "text-slate-300"
                }`}
              >
                Full Gates (Tiap {draft.fullEvery} Task)
              </span>
              <span className={`font-mono text-[10px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
                Klik kartu untuk edit prompt
              </span>
            </div>

            <div className="space-y-2.5">
              {draft.fullGates.map((fg, idx) => {
                const isExpanded = Boolean(expandedGateIds[fg.id]);
                return (
                  <div
                    key={fg.id}
                    className={`rounded-2xl border p-3.5 transition ${
                      fg.enabled
                        ? isDay
                          ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                          : "border-white/12 bg-white/[0.03]"
                        : isDay
                          ? "border-[#0f172a]/[0.06] bg-[#f8fafc]/45 opacity-65"
                          : "border-white/[0.06] bg-white/[0.015] opacity-65"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleGateEditor(fg.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span
                          className={`grid h-5 w-5 shrink-0 place-items-center rounded-md font-mono text-[10px] font-bold ${
                            fg.enabled
                              ? isDay
                                ? "bg-blue-50 text-[#1d4ed8]"
                                : "bg-emerald-500/15 text-emerald-300"
                              : isDay
                                ? "bg-[#e2e8f0] text-[#64748b]"
                                : "bg-white/[0.06] text-slate-400"
                          }`}
                        >
                          {pad2(idx + 1)}
                        </span>
                        <span
                          className={`truncate text-xs font-bold ${
                            isDay ? "text-[#0f172a]" : "text-white"
                          }`}
                        >
                          {fg.label}
                        </span>
                        <PencilLine
                          className={`h-3 w-3 shrink-0 opacity-50 transition ${
                            isExpanded ? "opacity-100" : ""
                          } ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`}
                        />
                      </button>

                      {/* Crisp Pill Toggle Switch */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={fg.enabled}
                        aria-label={`Aktifkan ${fg.label}`}
                        onClick={() => {
                          const nextGates = draft.fullGates.map((g, i) =>
                            i === idx ? { ...g, enabled: !g.enabled } : g
                          );
                          commit({ ...draft, fullGates: nextGates }, true);
                        }}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                          fg.enabled
                            ? isDay
                              ? "bg-[#0f172a]"
                              : "bg-emerald-500"
                            : isDay
                              ? "bg-[#cbd5e1]"
                              : "bg-white/15"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                            fg.enabled ? "translate-x-[18px]" : "translate-x-[3px]"
                          }`}
                        />
                      </button>
                    </div>

                    {isExpanded ? (
                      <div className="mt-2.5 space-y-1.5">
                        <textarea
                          rows={4}
                          value={fg.prompt}
                          onChange={(e) => {
                            const nextGates = draft.fullGates.map((g, i) =>
                              i === idx ? { ...g, prompt: e.target.value } : g
                            );
                            setDraft({ ...draft, fullGates: nextGates });
                          }}
                          onBlur={() => commit(draft, true)}
                          className={`w-full resize-y p-2.5 font-mono text-[11px] leading-relaxed ${inputCls}`}
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              commit(draft, true);
                              toggleGateEditor(fg.id);
                            }}
                            className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium transition ${
                              isDay
                                ? "bg-blue-50 text-[#1d4ed8] hover:bg-blue-100"
                                : "bg-white/10 text-slate-200 hover:bg-white/15"
                            }`}
                          >
                            Selesai edit
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleGateEditor(fg.id)}
                        className={`mt-2 block w-full text-left font-mono text-[11px] leading-relaxed transition ${
                          isDay
                            ? "text-[#475569] hover:text-[#0f172a]"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <span className="line-clamp-2">{fg.prompt}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
});
