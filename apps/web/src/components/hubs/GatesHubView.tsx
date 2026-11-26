"use client";

import { useState } from "react";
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

const WATCHLIST_PRESETS = [
  "Gunakan integer Rupiah (tanpa float) untuk seluruh perhitungan harga & subtotal",
  "Cegah double-submit dengan idempotency key & tombol loading terkunci",
  "Zero console error dan responsif mulus di layar HP 360px",
  "Validasi semua payload API dengan Zod sebelum menyentuh database",
  "Batasi devicePixelRatio <= 1.5 dan bersihkan resource Three.js/Canvas saat unmount"
];

export function GatesHubView({
  gates,
  taskCount = 0,
  onSaveGates,
  onToast
}: {
  gates: GatesConfigV2;
  taskCount?: number;
  onSaveGates: (next: GatesConfigV2) => void;
  onToast: (msg: string) => void;
}) {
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
    const next = {
      ...draft,
      watchlist: draft.watchlist.filter((_, i) => i !== idx)
    };
    commit(next);
  }

  return (
    <div className="space-y-5">
      {/* 1. Watchlist-First Featured Card */}
      <section className="glass-panel rounded-2xl border-[var(--accent-border)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              Watchlist-First · Prioritas Audit Agen
            </span>
            <h2 className="mt-1 text-base font-semibold text-white">
              Aturan Wajib Proyek yang Tidak Boleh Terlewat
            </h2>
            <p className="mt-1 text-xs text-[#a5a8b8]">
              Setiap poin di Watchlist otomatis disuntikkan ke{" "}
              <code className="rounded bg-white/10 px-1 py-0.5">.planforge/gates.json</code> dan wajib diaudit oleh{" "}
              <code className="rounded bg-white/10 px-1 py-0.5">worker.mjs</code> di setiap giliran Full Gate.
            </p>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 font-mono text-[11px] text-[#cfd4e6]">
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
            className="h-9 flex-1 rounded-xl border border-white/12 bg-black/35 px-3 text-xs text-white placeholder-[#6e7285] outline-none focus:border-[var(--accent-border)]"
          />
          <button
            type="button"
            onClick={() => addWatchItem(newWatchItem)}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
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
              className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-[#a5a8b8] transition hover:border-[var(--accent-border)] hover:text-white"
            >
              + {preset.slice(0, 48)}
              {preset.length > 48 ? "..." : ""}
            </button>
          ))}
        </div>

        {/* Active Watchlist Items */}
        <div className="mt-4 space-y-2">
          {draft.watchlist.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-[#6e7285]">
              Watchlist masih kosong — tambahkan aturan khusus proyekmu di atas.
            </p>
          ) : (
            draft.watchlist.map((item, idx) => (
              <div
                key={item}
                className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] font-mono text-[10px] font-semibold text-[var(--accent)]">
                    {idx + 1}
                  </span>
                  <span className="text-white">{item}</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeWatchItem(idx)}
                  title="Hapus dari watchlist"
                  className="rounded-lg p-1 text-[#6e7285] transition hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* 2. Hard Checks (Terminal Verification Gates) */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[var(--teal)]" />
            <div>
              <h3 className="text-sm font-semibold text-white">Hard Checks (Gerbang Terminal)</h3>
              <p className="text-xs text-[#8d92a6]">
                Dijalankan sungguhan oleh `worker.mjs` setiap kali agen memanggil `mark_done`.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => commit(draft)}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Simpan</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {draft.hardChecks.map((hc, idx) => (
            <div
              key={hc.id}
              className={`rounded-xl border p-3.5 transition ${
                hc.enabled
                  ? "border-white/15 bg-white/[0.035]"
                  : "border-white/8 bg-white/[0.015] opacity-70"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-white">
                  <input
                    type="checkbox"
                    checked={hc.enabled}
                    onChange={(e) => {
                      const nextChecks = draft.hardChecks.map((item, i) =>
                        i === idx ? { ...item, enabled: e.target.checked } : item
                      );
                      commit({ ...draft, hardChecks: nextChecks }, true);
                    }}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  <span>{hc.label}</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[10.5px] text-[#a5a8b8]">
                  <input
                    type="checkbox"
                    checked={hc.blocking}
                    onChange={(e) => {
                      const nextChecks = draft.hardChecks.map((item, i) =>
                        i === idx ? { ...item, blocking: e.target.checked } : item
                      );
                      commit({ ...draft, hardChecks: nextChecks }, true);
                    }}
                    className="h-3 w-3 accent-rose-400"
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
                className="mt-2.5 h-8 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 font-mono text-[11px] text-emerald-200 outline-none focus:border-[var(--accent-border)]"
              />
            </div>
          ))}
        </div>
      </section>

      {/* 3. Budget & Guardrail Limits */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h3 className="text-sm font-semibold text-white">Batas Budget &amp; Frekuensi Full Gate</h3>
              {taskCount > 0 && (
                <p className="text-[11px] text-[#8d92a6]">
                  Auto-budget untuk {taskCount} task: minimal{" "}
                  <strong className="text-emerald-300">{budgetRec.maxCallsPerRun} calls/run</strong> &amp;{" "}
                  <strong className="text-emerald-300">{budgetRec.maxCalls} total</strong> (otomatis diterapkan saat Connect).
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
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/12 px-3 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Terapkan Auto-Budget ({budgetRec.maxCallsPerRun})</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs">
            <span className="block font-mono text-[10px] uppercase text-[#8d92a6]">Full Gate tiap N task</span>
            <input
              type="number"
              min={1}
              max={15}
              value={draft.fullEvery}
              onChange={(e) =>
                commit({ ...draft, fullEvery: Math.max(1, Number(e.target.value) || 2) }, true)
              }
              className="mt-1.5 h-8 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 font-mono text-xs text-white outline-none"
            />
            <span className="mt-1 block text-[10px] text-[#8d92a6]">
              {draft.fullEvery > 3
                ? "Nilai >3 berisiko melewati batas timeout 3 menit di MCP IDE pada banyak task UI."
                : "Ideal 2 task (maks 3) agar verifikasi GILIRAN cepat & bebas timeout MCP."}
            </span>
          </label>
          <label className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs">
            <span className="block font-mono text-[10px] uppercase text-[#8d92a6]">Max Cost (USD)</span>
            <input
              type="number"
              min={0}
              step={0.5}
              value={draft.limits.maxCostUsd}
              onChange={(e) =>
                commit(
                  {
                    ...draft,
                    limits: { ...draft.limits, maxCostUsd: Math.max(0, Number(e.target.value) || 0) }
                  },
                  true
                )
              }
              className="mt-1.5 h-8 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 font-mono text-xs text-white outline-none"
            />
          </label>
          <label className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs">
            <span className="block font-mono text-[10px] uppercase text-[#8d92a6]">Max Calls / Run</span>
            <input
              type="number"
              min={5}
              max={500}
              value={draft.limits.maxCallsPerRun}
              onChange={(e) =>
                commit(
                  {
                    ...draft,
                    limits: {
                      ...draft.limits,
                      maxCallsPerRun: Math.max(5, Number(e.target.value) || 120)
                    }
                  },
                  true
                )
              }
              className="mt-1.5 h-8 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 font-mono text-xs text-white outline-none"
            />
            <span className="mt-1 block text-[10px] text-[#8d92a6]">
              {taskCount > 0
                ? `Rekomendasi ${taskCount} task: >= ${budgetRec.maxCallsPerRun}`
                : "Default 120 agar proyek 20+ task selesai 1 sesi."}
            </span>
          </label>
          <label className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs">
            <span className="block font-mono text-[10px] uppercase text-[#8d92a6]">Max Calls Total</span>
            <input
              type="number"
              min={10}
              max={2000}
              value={draft.limits.maxCalls}
              onChange={(e) =>
                commit(
                  {
                    ...draft,
                    limits: { ...draft.limits, maxCalls: Math.max(10, Number(e.target.value) || 240) }
                  },
                  true
                )
              }
              className="mt-1.5 h-8 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 font-mono text-xs text-white outline-none"
            />
            <span className="mt-1 block text-[10px] text-[#8d92a6]">
              {taskCount > 0
                ? `Rekomendasi total: >= ${budgetRec.maxCalls}`
                : "Default 240 untuk beberapa iterasi."}
            </span>
          </label>
        </div>
      </section>

      {/* 4. Collapsible Advanced Prompts */}
      <section className="glass-panel overflow-hidden rounded-2xl">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="flex w-full items-center justify-between px-6 py-4 text-left text-xs font-semibold text-white transition hover:bg-white/[0.03]"
        >
          <span>Pengaturan Lanjutan: Prompt Light Review &amp; Full Gates ({draft.fullGates.length})</span>
          {advancedOpen ? <ChevronDown className="h-4 w-4 text-[#8d92a6]" /> : <ChevronRight className="h-4 w-4 text-[#8d92a6]" />}
        </button>

        {advancedOpen && (
          <div className="space-y-4 border-t border-white/10 p-6">
            <div>
              <label className="mb-1.5 block font-mono text-[10.5px] uppercase text-[#8d92a6]">
                Prompt Light Review (Setiap Selesai 1 Task)
              </label>
              <textarea
                rows={4}
                value={draft.lightReview}
                onChange={(e) => setDraft({ ...draft, lightReview: e.target.value })}
                onBlur={() => commit(draft, true)}
                className="w-full rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-[11px] text-[#cfd4e6] outline-none focus:border-[var(--accent-border)]"
              />
            </div>

            <div className="space-y-3">
              {draft.fullGates.map((fg, idx) => (
                <div key={fg.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
                  <label className="mb-2 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-white">
                    <input
                      type="checkbox"
                      checked={fg.enabled}
                      onChange={(e) => {
                        const nextGates = draft.fullGates.map((g, i) =>
                          i === idx ? { ...g, enabled: e.target.checked } : g
                        );
                        commit({ ...draft, fullGates: nextGates }, true);
                      }}
                      className="h-3.5 w-3.5 accent-[var(--accent)]"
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
                    className="w-full rounded-lg border border-white/10 bg-black/40 p-2.5 font-mono text-[11px] text-[#cfd4e6] outline-none focus:border-[var(--accent-border)]"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => commit(defaultGatesConfig(draft.agent))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs text-[#a5a8b8] hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset ke Default</span>
              </button>
              <button
                type="button"
                onClick={() => commit(draft)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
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
}
