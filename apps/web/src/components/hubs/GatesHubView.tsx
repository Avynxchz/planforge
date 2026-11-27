"use client";

import { memo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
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

const WATCHLIST_PRESETS = [
  "Gunakan integer Rupiah (tanpa float) untuk seluruh perhitungan harga & subtotal",
  "Cegah double-submit dengan idempotency key & tombol loading terkunci",
  "Zero console error dan responsif mulus di layar HP 360px",
  "Validasi semua payload API dengan Zod sebelum menyentuh database",
  "Batasi devicePixelRatio <= 1.5 dan bersihkan resource Three.js/Canvas saat unmount"
];

export const GatesHubView = memo(function GatesHubView({
  gates,
  taskCount = 0,
  surfaceTone = "night",
  onSaveGates,
  onToast
}: {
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

  const [draft, setDraft] = useState<GatesConfigV2>(gates);
  const [newWatchItem, setNewWatchItem] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const budgetRec = recommendedCallBudget(taskCount, draft.fullEvery);
  const belowRecommended =
    taskCount > 0 &&
    (draft.limits.maxCallsPerRun < budgetRec.maxCallsPerRun ||
      draft.limits.maxCalls < budgetRec.maxCalls);

  function commit(next: GatesConfigV2, silent = false) {
    setDraft(next);
    onSaveGates(next);
    if (!silent) onToast("Pengaturan Gates & Watchlist tersimpan ke sesi");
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

  return (
    <div className="space-y-4">
      {/* 1. Watchlist-First Featured Card */}
      <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-[#2563eb]" : "text-emerald-300"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Watchlist-First · Prioritas Audit Agen</span>
            </span>
            <h2
              className={`font-display mt-1 text-[17px] font-bold tracking-[-0.02em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Aturan Wajib Proyek yang Tidak Boleh Terlewat
            </h2>
            <p className={`mt-1 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
              Setiap poin di Watchlist otomatis disuntikkan ke{" "}
              <code
                className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                  isDay ? "bg-[#f1f5f9] text-[#0f172a]" : "bg-white/10 text-slate-200"
                }`}
              >
                .planforge/gates.json
              </code>{" "}
              dan wajib diaudit oleh{" "}
              <code
                className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                  isDay ? "bg-[#f1f5f9] text-[#0f172a]" : "bg-white/10 text-slate-200"
                }`}
              >
                worker.mjs
              </code>{" "}
              di setiap giliran Full Gate.
            </p>
          </div>
          <span
            className={`rounded-full border px-3 py-1 font-mono text-[10.5px] font-medium ${
              isDay
                ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                : "border-white/10 bg-white/[0.05] text-slate-300"
            }`}
          >
            {draft.watchlist.length} aturan aktif
          </span>
        </div>

        {/* Add Watchlist Form */}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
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

        {/* Preset Chips */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {WATCHLIST_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => addWatchItem(preset)}
              className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                isDay
                  ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569] hover:border-[#2563eb] hover:bg-blue-50/60 hover:text-[#0f172a]"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-emerald-400/40 hover:text-white"
              }`}
            >
              + {preset.slice(0, 48)}
              {preset.length > 48 ? "..." : ""}
            </button>
          ))}
        </div>

        {/* Active Watchlist Items */}
        <div className="mt-4 space-y-2">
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
                className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                  isDay
                    ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                    : "border-white/[0.08] bg-white/[0.025]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`grid h-4 w-4 shrink-0 place-items-center rounded-full font-mono text-[10px] font-semibold ${
                      isDay ? "bg-[#0f172a] text-white" : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className={isDay ? "text-[#0f172a]" : "text-slate-100"}>{item}</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeWatchItem(idx)}
                  title="Hapus dari watchlist"
                  className={`rounded-lg p-1 transition ${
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

      {/* 2. Hard Checks (Terminal Verification Gates) */}
      <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`grid h-8 w-8 place-items-center rounded-xl border ${
                isDay
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-emerald-400/25 bg-emerald-500/10 text-emerald-300"
              }`}
            >
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <h3 className={`text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                Hard Checks (Gerbang Terminal)
              </h3>
              <p className={`text-xs ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                Dijalankan sungguhan oleh <code>worker.mjs</code> setiap kali agen memanggil{" "}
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

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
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
                  className={`inline-flex cursor-pointer items-center gap-2 text-xs font-semibold ${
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
                    className={`h-3.5 w-3.5 ${isDay ? "accent-[#2563eb]" : "accent-emerald-400"}`}
                  />
                  <span>{hc.label}</span>
                </label>

                <label
                  className={`inline-flex cursor-pointer items-center gap-1.5 font-mono text-[10.5px] ${
                    isDay ? "text-[#475569]" : "text-slate-400"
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

      {/* 3. Budget & Guardrail Limits */}
      <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`grid h-8 w-8 place-items-center rounded-xl border ${
                isDay
                  ? "border-blue-200 bg-blue-50 text-[#2563eb]"
                  : "border-sky-400/25 bg-sky-500/10 text-sky-300"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h3 className={`text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                Batas Budget &amp; Frekuensi Full Gate
              </h3>
              {taskCount > 0 && (
                <p className={`text-[11px] ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                  Auto-budget untuk {taskCount} task: minimal{" "}
                  <strong className={isDay ? "text-emerald-700" : "text-emerald-300"}>
                    {budgetRec.maxCallsPerRun} calls/run
                  </strong>{" "}
                  &amp;{" "}
                  <strong className={isDay ? "text-emerald-700" : "text-emerald-300"}>
                    {budgetRec.maxCalls} total
                  </strong>{" "}
                  (otomatis diterapkan saat Connect).
                </p>
              )}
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
                    maxCallsPerRun: Math.max(draft.limits.maxCallsPerRun, budgetRec.maxCallsPerRun),
                    maxCalls: Math.max(draft.limits.maxCalls, budgetRec.maxCalls)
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
              <span>Terapkan Auto-Budget ({budgetRec.maxCallsPerRun})</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: "Full Gate tiap N task",
              value: draft.fullEvery,
              min: 1,
              max: 15,
              step: 1,
              onChange: (v: number) => commit({ ...draft, fullEvery: Math.max(1, v || 2) }, true),
              note:
                draft.fullEvery > 3
                  ? "Nilai >3 berisiko melewati batas timeout 3 menit di MCP IDE pada banyak task UI."
                  : "Ideal 2 task (maks 3) agar verifikasi GILIRAN cepat & bebas timeout MCP."
            },
            {
              label: "Max Cost (USD)",
              value: draft.limits.maxCostUsd,
              min: 0,
              max: 500,
              step: 0.5,
              onChange: (v: number) =>
                commit({ ...draft, limits: { ...draft.limits, maxCostUsd: Math.max(0, v || 0) } }, true),
              note: "Batas estimasi biaya per proyek."
            },
            {
              label: "Max Calls / Run",
              value: draft.limits.maxCallsPerRun,
              min: 5,
              max: 500,
              step: 1,
              onChange: (v: number) =>
                commit(
                  { ...draft, limits: { ...draft.limits, maxCallsPerRun: Math.max(5, v || 120) } },
                  true
                ),
              note:
                taskCount > 0
                  ? `Rekomendasi ${taskCount} task: >= ${budgetRec.maxCallsPerRun}`
                  : "Default 120 agar proyek 20+ task selesai 1 sesi."
            },
            {
              label: "Max Calls Total",
              value: draft.limits.maxCalls,
              min: 10,
              max: 2000,
              step: 1,
              onChange: (v: number) =>
                commit(
                  { ...draft, limits: { ...draft.limits, maxCalls: Math.max(10, v || 240) } },
                  true
                ),
              note:
                taskCount > 0
                  ? `Rekomendasi total: >= ${budgetRec.maxCalls}`
                  : "Default 240 untuk beberapa iterasi."
            }
          ].map((field) => (
            <label
              key={field.label}
              className={`rounded-2xl border p-3.5 text-xs ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                  : "border-white/[0.08] bg-white/[0.025]"
              }`}
            >
              <span
                className={`block font-mono text-[10px] uppercase ${
                  isDay ? "text-[#64748b]" : "text-slate-400"
                }`}
              >
                {field.label}
              </span>
              <input
                type="number"
                min={field.min}
                max={field.max}
                step={field.step}
                value={field.value}
                onChange={(e) => field.onChange(Number(e.target.value))}
                className={`mt-1.5 h-8 w-full px-2.5 font-mono text-xs ${inputCls}`}
              />
              <span
                className={`mt-1.5 block text-[10px] leading-snug ${
                  isDay ? "text-[#64748b]" : "text-slate-500"
                }`}
              >
                {field.note}
              </span>
            </label>
          ))}
        </div>
      </section>

      {/* 4. Collapsible Advanced Prompts */}
      <section className={`${cardCls} overflow-hidden rounded-[22px]`}>
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className={`flex w-full items-center justify-between px-6 py-4 text-left text-xs font-semibold transition ${
            isDay ? "text-[#0f172a] hover:bg-[#f8fafc]" : "text-white hover:bg-white/[0.03]"
          }`}
        >
          <span>
            Pengaturan Lanjutan: Prompt Light Review &amp; Full Gates ({draft.fullGates.length})
          </span>
          {advancedOpen ? (
            <ChevronDown className="h-4 w-4 opacity-65" />
          ) : (
            <ChevronRight className="h-4 w-4 opacity-65" />
          )}
        </button>

        {advancedOpen && (
          <div
            className={`space-y-4 border-t p-6 ${
              isDay ? "border-[#0f172a]/[0.08]" : "border-white/[0.08]"
            }`}
          >
            <div>
              <label
                className={`mb-1.5 block font-mono text-[10.5px] uppercase ${
                  isDay ? "text-[#475569]" : "text-slate-400"
                }`}
              >
                Prompt Light Review (Setiap Selesai 1 Task)
              </label>
              <textarea
                rows={4}
                value={draft.lightReview}
                onChange={(e) => setDraft({ ...draft, lightReview: e.target.value })}
                onBlur={() => commit(draft, true)}
                className={`w-full p-3 font-mono text-[11px] ${inputCls}`}
              />
            </div>

            <div className="space-y-3">
              {draft.fullGates.map((fg, idx) => (
                <div
                  key={fg.id}
                  className={`rounded-2xl border p-3.5 ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                      : "border-white/[0.08] bg-white/[0.025]"
                  }`}
                >
                  <label
                    className={`mb-2 inline-flex cursor-pointer items-center gap-2 text-xs font-semibold ${
                      isDay ? "text-[#0f172a]" : "text-white"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={fg.enabled}
                      style={{ colorScheme: isDay ? "light" : "dark" }}
                      onChange={(e) => {
                        const nextGates = draft.fullGates.map((g, i) =>
                          i === idx ? { ...g, enabled: e.target.checked } : g
                        );
                        commit({ ...draft, fullGates: nextGates }, true);
                      }}
                      className={`h-3.5 w-3.5 ${isDay ? "accent-[#2563eb]" : "accent-emerald-400"}`}
                    />
                    <span>{fg.label}</span>
                  </label>
                  <textarea
                    rows={3}
                    value={fg.prompt}
                    onChange={(e) => {
                      const nextGates = draft.fullGates.map((g, i) =>
                        i === idx ? { ...g, prompt: e.target.value } : g
                      );
                      setDraft({ ...draft, fullGates: nextGates });
                    }}
                    onBlur={() => commit(draft, true)}
                    className={`w-full p-2.5 font-mono text-[11px] ${inputCls}`}
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => commit(defaultGatesConfig(draft.agent))}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
                  isDay
                    ? "border-[#0f172a]/[0.10] bg-white text-[#475569] hover:text-[#0f172a]"
                    : "border-white/12 bg-white/[0.05] text-slate-300 hover:text-white"
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset ke Default</span>
              </button>
              <button
                type="button"
                onClick={() => commit(draft)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${primaryBtnCls}`}
              >
                <Save className="h-3.5 w-3.5" />
                <span>Simpan Semua Gates</span>
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
});
