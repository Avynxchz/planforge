"use client";

import { useEffect, useState } from "react";
import { ArrowUp, ChevronDown, HelpCircle, KeyRound, Layers, Plus, Sparkles, X } from "lucide-react";
import { DOMAIN_PACKS } from "@/lib/plan-engine/domains";
import { listStarterBlueprints } from "@/lib/plan-engine/starters";
import type { DomainSelection, StarterBlueprintId } from "@/lib/plan-engine/schema";
import { PROVIDERS } from "@/lib/ai/providers";
import type { ActivePlanRecord, ByokConfig } from "./types";

export type ComposerMode = "byok" | "webchat" | "demo";

interface HomeComposerProps {
  plan: ActivePlanRecord;
  byok: ByokConfig;
  composerMode: ComposerMode;
  running: boolean;
  onUpdatePlanField: (patch: Partial<ActivePlanRecord>) => void;
  onSelectMode: (mode: ComposerMode) => void;
  onToggleInteractiveClarify: (val: boolean) => void;
  onOpenByok: () => void;
  onGenerate: () => void;
  onQuickDemo: (domain: "pos-fnb" | "game-3d") => void;
}

const HEADLINES = [
  <>
    Mau bangun <em className="not-italic text-[var(--accent)]">produk apa</em> hari ini?
  </>,
  <>
    Ubah ide jadi <em className="not-italic text-[var(--accent)]">PRD, API &amp; roadmap</em> terukur.
  </>,
  <>
    Susun <em className="not-italic text-[var(--accent)]">blueprint siap eksekusi</em> untuk agen.
  </>
];

const SAMPLES = [
  {
    cmd: "/kasir-warung",
    idea: "Aplikasi kasir warung FnB di HP dengan QR menu, snapshot harga transaksi, rekap omzet harian CSV, dan tetap lancar saat offline.",
    domain: "pos-fnb" as DomainSelection
  },
  {
    cmd: "/game-3d-antariksa",
    idea: "Game 3D eksplorasi antariksa di browser berbasis Three.js 60 FPS tanpa backend, lengkap dengan HUD radar planet dan simpan progres di localStorage.",
    domain: "game-3d" as DomainSelection
  },
  {
    cmd: "/booking-padel",
    idea: "Webapp booking lapangan padel dengan kalender slot real-time anti double-booking, pembayaran DP, dan dashboard admin kelola jadwal.",
    domain: "web-fullstack" as DomainSelection
  }
];

export function HomeComposer({
  plan,
  byok,
  composerMode,
  running,
  onUpdatePlanField,
  onSelectMode,
  onToggleInteractiveClarify,
  onOpenByok,
  onGenerate,
  onQuickDemo
}: HomeComposerProps) {
  const [hlIdx, setHlIdx] = useState(0);
  const [briefModalOpen, setBriefModalOpen] = useState(false);
  const [domainMenuOpen, setDomainMenuOpen] = useState(false);
  const [starterMenuOpen, setStarterMenuOpen] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setHlIdx((i) => (i + 1) % HEADLINES.length), 5500);
    return () => clearInterval(id);
  }, []);

  const starters = listStarterBlueprints();
  const activeDomainLabel =
    plan.domainPack === "auto" ? "Auto domain" : DOMAIN_PACKS[plan.domainPack]?.shortLabel || "Auto domain";
  const activeStarterLabel = plan.starterId
    ? starters.find((s) => s.id === plan.starterId)?.name.replace(/^Starter\s+/i, "") || "Auto stack"
    : "Auto stack";

  const prof = PROVIDERS[byok.provider];
  const hasKeyOrFree =
    byok.provider === "demo" ||
    !prof.needsKey ||
    Boolean(byok.apiKey.trim()) ||
    Boolean(byok.savedKeyHints[byok.provider]);
  const dotCls =
    byok.provider === "demo" || (hasKeyOrFree && byok.verified)
      ? "bg-emerald-400"
      : "bg-amber-400";

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-x-hidden px-4 pb-[12vh] pt-16 sm:px-5 sm:pb-[14vh]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[44%] h-[390px] w-[min(860px,92%)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(7,9,22,0.56),transparent)]"
      />

      <div className="relative z-10 flex w-full max-w-[688px] flex-col items-center">
        <h1 className="m-0 text-center text-[clamp(28px,3.5vw,42px)] font-medium leading-[1.16] tracking-[-0.036em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.45)]">
          {HEADLINES[hlIdx]}
        </h1>

        {/* Obsidian Liquid Glass Floating Composer */}
        <section
          aria-label="Input ide proyek"
          className="glass-panel mt-6 w-full rounded-[22px] p-4 pb-3 transition focus-within:border-white/30"
        >
          <textarea
            rows={3}
            value={plan.idea}
            onChange={(e) => onUpdatePlanField({ idea: e.target.value })}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                onGenerate();
              }
            }}
            placeholder="Ceritakan idemu dengan bahasa sehari-hari — mis. Sistem kasir warung QR menu offline-first, atau Game 3D Three.js antariksa..."
            className="max-h-48 min-h-[72px] w-full resize-none border-0 bg-transparent px-1 pb-2.5 text-[15.5px] leading-relaxed text-white placeholder-white/40 outline-none"
          />

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {/* + Brief & Pipeline Options */}
            <button
              type="button"
              onClick={() => {
                setDomainMenuOpen(false);
                setStarterMenuOpen(false);
                setBriefModalOpen(true);
              }}
              title="Detail brief & opsi pipeline"
              aria-label="Detail brief & opsi pipeline"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-[#a5a8b8] transition hover:border-white/25 hover:bg-white/12 hover:text-white"
            >
              <Plus className="h-4 w-4" />
            </button>

            {/* Compact Key-Icon BYOK button */}
            <button
              type="button"
              onClick={onOpenByok}
              title={`BYOK & Model (${prof.label})`}
              aria-label="Atur BYOK & Model"
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-[#a5a8b8] transition hover:border-white/25 hover:bg-white/12 hover:text-white"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className={`absolute right-1 top-1 h-2 w-2 rounded-full border border-[#12131c] ${dotCls}`} />
            </button>

            {/* Domain Pack Pill */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setStarterMenuOpen(false);
                  setDomainMenuOpen((v) => !v);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 text-xs text-[#a5a8b8] transition hover:border-white/25 hover:bg-white/12 hover:text-white"
              >
                <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>{activeDomainLabel}</span>
                <ChevronDown className="h-3 w-3" />
              </button>
              {domainMenuOpen && (
                <div className="glass-strong absolute bottom-[calc(100%+10px)] left-0 z-40 w-[min(264px,calc(100vw-40px))] rounded-2xl p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdatePlanField({ domainPack: "auto" });
                      setDomainMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      plan.domainPack === "auto" ? "bg-white/12 text-white" : "text-[#a5a8b8] hover:bg-white/8 hover:text-white"
                    }`}
                  >
                    <span>Auto domain (deteksi cerdas)</span>
                  </button>
                  {Object.values(DOMAIN_PACKS).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        onUpdatePlanField({ domainPack: d.id });
                        setDomainMenuOpen(false);
                      }}
                      className={`mt-0.5 flex w-full flex-col rounded-xl px-2.5 py-1.5 text-left transition ${
                        plan.domainPack === d.id ? "bg-white/12 text-white" : "text-[#a5a8b8] hover:bg-white/8 hover:text-white"
                      }`}
                    >
                      <span className="text-xs font-medium">{d.shortLabel}</span>
                      <span className="truncate text-[10.5px] text-[#6e7285]">{d.tagline}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Starter Blueprint Pill */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setDomainMenuOpen(false);
                  setStarterMenuOpen((v) => !v);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 text-xs text-[#a5a8b8] transition hover:border-white/25 hover:bg-white/12 hover:text-white"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>{activeStarterLabel}</span>
                <ChevronDown className="h-3 w-3" />
              </button>
              {starterMenuOpen && (
                <div className="glass-strong absolute bottom-[calc(100%+10px)] left-0 z-40 w-[min(288px,calc(100vw-40px))] rounded-2xl p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdatePlanField({ starterId: "" });
                      setStarterMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      !plan.starterId ? "bg-white/12 text-white" : "text-[#a5a8b8] hover:bg-white/8 hover:text-white"
                    }`}
                  >
                    <span>Auto stack (usulan arsitek AI)</span>
                  </button>
                  {starters.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        onUpdatePlanField({ starterId: s.id as StarterBlueprintId });
                        setStarterMenuOpen(false);
                      }}
                      className={`mt-0.5 flex w-full flex-col rounded-xl px-2.5 py-1.5 text-left transition ${
                        plan.starterId === s.id ? "bg-white/12 text-white" : "text-[#a5a8b8] hover:bg-white/8 hover:text-white"
                      }`}
                    >
                      <span className="text-xs font-medium">{s.name}</span>
                      <span className="truncate text-[10.5px] text-[#6e7285]">{s.badge}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Visible Interactive Discovery 5x Toggle Pill */}
            <button
              type="button"
              onClick={() => onToggleInteractiveClarify(!byok.interactiveClarify)}
              title="Tanyakan 5 klarifikasi singkat sebelum AI menyusun PRD lengkap"
              aria-pressed={byok.interactiveClarify}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs transition ${
                byok.interactiveClarify
                  ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] hover:brightness-110"
                  : "border-white/12 bg-white/[0.06] text-[#a5a8b8] hover:border-white/25 hover:bg-white/12 hover:text-white"
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Tanya 5x: {byok.interactiveClarify ? "ON" : "OFF"}</span>
            </button>

            {/* BYOK | Web Chat | Demo Switch */}
            <div className="inline-flex rounded-full border border-white/12 bg-white/[0.05] p-0.5">
              <button
                type="button"
                onClick={() => onSelectMode("byok")}
                className={`rounded-full px-2.5 py-1 text-[11.5px] transition ${
                  composerMode === "byok" ? "bg-white/16 font-medium text-white" : "text-[#a5a8b8] hover:text-white"
                }`}
              >
                BYOK
              </button>
              <button
                type="button"
                onClick={() => onSelectMode("webchat")}
                title="Gratis tanpa API key: salin Mega-Prompt ke Claude.ai / DeepSeek / Kimi / Qwen / ChatGPT"
                className={`rounded-full px-2.5 py-1 text-[11.5px] transition ${
                  composerMode === "webchat"
                    ? "bg-emerald-500/25 font-medium text-emerald-200"
                    : "text-[#a5a8b8] hover:text-white"
                }`}
              >
                Web Chat
              </button>
              <button
                type="button"
                onClick={() => onSelectMode("demo")}
                className={`rounded-full px-2.5 py-1 text-[11.5px] transition ${
                  composerMode === "demo" ? "bg-white/16 font-medium text-white" : "text-[#a5a8b8] hover:text-white"
                }`}
              >
                Demo
              </button>
            </div>

            <div className="min-w-[8px] flex-1" />

            {/* Circular Generate Button */}
            <button
              type="button"
              onClick={onGenerate}
              disabled={running}
              title={
                composerMode === "webchat"
                  ? "Buka Mode Web Chat 1-Shot (Ctrl+Enter)"
                  : "Generate rencana (Ctrl+Enter)"
              }
              aria-label={composerMode === "webchat" ? "Buka Mode Web Chat" : "Generate rencana"}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition active:scale-95 disabled:opacity-45 ${
                plan.idea.trim()
                  ? "border-transparent bg-white text-[#0e0f15] shadow-[0_4px_18px_rgba(255,255,255,0.25)] hover:bg-[#e8eaf4]"
                  : "border-white/12 bg-white/10 text-white/50"
              }`}
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* Quick-Start Chips */}
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {SAMPLES.map((sample) => (
            <button
              key={sample.cmd}
              type="button"
              onClick={() =>
                onUpdatePlanField({
                  idea: sample.idea,
                  domainPack: sample.domain
                })
              }
              className="rounded-xl border border-white/10 bg-[#0f1017]/60 px-3 py-1.5 font-mono text-[11.5px] text-[#a5a8b8] backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-white/20 hover:text-white"
            >
              {sample.cmd}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onQuickDemo("pos-fnb")}
            className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1.5 font-mono text-[11.5px] text-[var(--accent)] backdrop-blur-xl transition hover:-translate-y-0.5"
          >
            /coba-demo-fnb
          </button>
          <button
            type="button"
            onClick={() => onQuickDemo("game-3d")}
            className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 font-mono text-[11.5px] text-white backdrop-blur-xl transition hover:-translate-y-0.5"
          >
            /coba-demo-3d
          </button>
        </div>
      </div>

      {/* Brief & Pipeline Options Overlay Modal */}
      {briefModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
          onClick={() => setBriefModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Detail brief dan perilaku pipeline"
            className="glass-strong max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between border-b border-white/10 pb-3">
              <div>
                <strong className="block text-sm font-semibold text-white">Detail brief &amp; perilaku pipeline</strong>
                <span className="text-xs text-[#6e7285]">Konteks proyek &amp; preferensi generator Plan Engine v2.</span>
              </div>
              <button
                type="button"
                onClick={() => setBriefModalOpen(false)}
                className="rounded-lg p-1.5 text-[#a5a8b8] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-xs text-[#a5a8b8]">Nama proyek</span>
                  <input
                    type="text"
                    value={plan.title === "Sesi baru" ? "" : plan.title}
                    onChange={(e) => onUpdatePlanField({ title: e.target.value || "Sesi baru" })}
                    placeholder="Auto dari ide"
                    className="w-full rounded-xl border border-white/12 bg-[#0a0b11]/85 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs text-[#a5a8b8]">Bahasa hasil</span>
                  <select
                    value={plan.language}
                    onChange={(e) => onUpdatePlanField({ language: e.target.value })}
                    className="w-full rounded-xl border border-white/12 bg-[#0a0b11]/85 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
                  >
                    <option value="Bahasa Indonesia">Indonesia</option>
                    <option value="English">English</option>
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs text-[#a5a8b8]">Agen eksekutor</span>
                  <select
                    value={plan.targetAgent}
                    onChange={(e) => onUpdatePlanField({ targetAgent: e.target.value })}
                    className="w-full rounded-xl border border-white/12 bg-[#0a0b11]/85 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
                  >
                    <option>Antigravity</option>
                    <option>Claude Code</option>
                    <option>Cursor</option>
                    <option>Codex</option>
                    <option>WorkBuddy</option>
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs text-[#a5a8b8]">Pengguna utama</span>
                <input
                  type="text"
                  value={plan.audience}
                  onChange={(e) => onUpdatePlanField({ audience: e.target.value })}
                  placeholder="Contoh: pemilik warung makan & kasir"
                  className="w-full rounded-xl border border-white/12 bg-[#0a0b11]/85 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs text-[#a5a8b8]">Batasan &amp; preferensi teknologi</span>
                <textarea
                  rows={2}
                  value={plan.constraints}
                  onChange={(e) => onUpdatePlanField({ constraints: e.target.value })}
                  placeholder="Contoh: tanpa backend, offline-first, gratis deploy di Vercel"
                  className="w-full rounded-xl border border-white/12 bg-[#0a0b11]/85 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
                <div>
                  <span className="block text-xs font-medium text-white">Discovery 5 pertanyaan interaktif</span>
                  <span className="text-[11px] text-[#6e7285]">
                    Jawab 5 klarifikasi singkat sebelum AI menyusun PRD lengkap.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={byok.interactiveClarify}
                  onChange={(e) => onToggleInteractiveClarify(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
