"use client";

import { useEffect, useState } from "react";
import { ArrowUp, ChevronDown, HelpCircle, KeyRound, Layers, Plus, Sparkles, X } from "lucide-react";
import { DOMAIN_PACKS } from "@/lib/plan-engine/domains";
import { listStarterBlueprints } from "@/lib/plan-engine/starters";
import type { DomainSelection, StarterBlueprintId } from "@/lib/plan-engine/schema";
import { PROVIDERS } from "@/lib/ai/providers";
import type { PlanForgeTheme } from "@/lib/theme-context";
import type { ActivePlanRecord, ByokConfig } from "./types";

export type ComposerMode = "byok" | "webchat" | "demo";

interface HomeComposerProps {
  plan: ActivePlanRecord;
  byok: ByokConfig;
  theme?: PlanForgeTheme;
  composerMode: ComposerMode;
  running: boolean;
  onUpdatePlanField: (patch: Partial<ActivePlanRecord>) => void;
  onSelectMode: (mode: ComposerMode) => void;
  onToggleInteractiveClarify: (val: boolean) => void;
  onOpenByok: () => void;
  onGenerate: () => void;
  onQuickDemo: (domain: "pos-fnb" | "game-3d") => void;
}

const HEADLINES: Array<{ lead: string; accent: string }> = [
  { lead: "Bangun produk ", accent: "dari ide jadi nyata." },
  { lead: "Ubah ide jadi ", accent: "PRD & roadmap." },
  { lead: "Rancang blueprint ", accent: "siap eksekusi." }
];

const SAMPLES = [
  {
    label: "Kasir Warung FnB",
    idea: "Aplikasi kasir warung FnB di HP dengan QR menu, snapshot harga transaksi, rekap omzet harian CSV, dan tetap lancar saat offline.",
    domain: "pos-fnb" as DomainSelection
  },
  {
    label: "Game 3D Antariksa",
    idea: "Game 3D eksplorasi antariksa di browser berbasis Three.js 60 FPS tanpa backend, lengkap dengan HUD radar planet dan simpan progres di localStorage.",
    domain: "game-3d" as DomainSelection
  },
  {
    label: "Booking Padel",
    idea: "Webapp booking lapangan padel dengan kalender slot real-time anti double-booking, pembayaran DP, dan dashboard admin kelola jadwal.",
    domain: "web-fullstack" as DomainSelection
  }
];

function PlanForgeCloudEmblem({ isNight }: { isNight: boolean }) {
  const gradId = isNight ? "pfCloudGradNight" : "pfCloudGradDay";
  return (
    <div className="pf-cloud-float relative mb-5 select-none" aria-hidden="true">
      <svg
        width="68"
        height="52"
        viewBox="0 0 68 52"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={
          isNight
            ? "drop-shadow-[0_0_26px_rgba(226,232,240,0.42)]"
            : "drop-shadow-[0_12px_24px_rgba(24,68,148,0.22)]"
        }
      >
        <defs>
          {isNight ? (
            <radialGradient id={gradId} cx="45%" cy="20%" r="78%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="58%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#94A3B8" />
            </radialGradient>
          ) : (
            <radialGradient id={gradId} cx="42%" cy="24%" r="72%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="68%" stopColor="#F5F9FF" />
              <stop offset="100%" stopColor="#DCEAFF" />
            </radialGradient>
          )}
        </defs>
        <path
          d="M19.5 43H49.5C56.4036 43 62 37.6274 62 31C62 24.85 57.18 19.78 51.05 19.08C49.54 11.63 42.95 6 35 6C26.72 6 19.86 12.1 18.74 20.06C12.66 20.66 8 25.66 8 31.75C8 38 13.15 43 19.5 43Z"
          fill={`url(#${gradId})`}
        />
        {/* Friendly minimal eyes & gentle smile */}
        <path
          d="M27.2 27.6C27.9 25.9 30.1 25.9 30.8 27.6"
          stroke={isNight ? "#0F172A" : "#1E3A5F"}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M38.2 27.6C38.9 25.9 41.1 25.9 41.8 27.6"
          stroke={isNight ? "#0F172A" : "#1E3A5F"}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M31.6 31.2C32.8 32.8 36.2 32.8 37.4 31.2"
          stroke={isNight ? "#1E293B" : "#2563EB"}
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Subtle blueprint spark accent */}
        <path
          d="M55.5 7L56.9 10.6L60.5 12L56.9 13.4L55.5 17L54.1 13.4L50.5 12L54.1 10.6L55.5 7Z"
          fill="#FFFFFF"
          fillOpacity={isNight ? "0.96" : "0.92"}
        />
      </svg>
    </div>
  );
}

export function HomeComposer({
  plan,
  byok,
  theme = "day",
  composerMode,
  running,
  onUpdatePlanField,
  onSelectMode,
  onToggleInteractiveClarify,
  onOpenByok,
  onGenerate,
  onQuickDemo
}: HomeComposerProps) {
  const isNight = theme === "night";
  const [hlIdx, setHlIdx] = useState(0);
  const [briefModalOpen, setBriefModalOpen] = useState(false);
  const [domainMenuOpen, setDomainMenuOpen] = useState(false);
  const [starterMenuOpen, setStarterMenuOpen] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setHlIdx((i) => (i + 1) % HEADLINES.length), 6000);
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
      ? "bg-emerald-500"
      : "bg-amber-400";

  const iconBtnCls = isNight
    ? "border-white/[0.13] bg-white/[0.06] text-slate-300 hover:border-white/28 hover:bg-white/[0.12] hover:text-white"
    : "border-slate-200/90 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900";
  const pillBtnCls = isNight
    ? "border-white/[0.13] bg-white/[0.06] text-slate-200 hover:border-white/28 hover:bg-white/[0.11] hover:text-white"
    : "border-slate-200/90 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-950";
  const menuPanelCls = isNight
    ? "border-white/15 bg-[#10121a]/96 text-slate-100 shadow-[0_24px_60px_rgba(0,0,0,0.75)] backdrop-blur-2xl"
    : "border-slate-200/90 bg-white/98 text-[#0f172a] shadow-[0_20px_50px_rgba(15,45,110,0.22)] backdrop-blur-xl";
  const menuActiveCls = isNight ? "bg-white/14 font-semibold text-white" : "bg-blue-50 font-semibold text-[#1d4ed8]";
  const menuIdleCls = isNight ? "text-slate-300 hover:bg-white/[0.07] hover:text-white" : "text-slate-700 hover:bg-slate-100";
  const modalInputCls = isNight
    ? "w-full rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-white/35 focus:bg-white/[0.08]"
    : "w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-[#0f172a] outline-none transition focus:border-[#2563eb] focus:bg-white";

  const currentHeadline = HEADLINES[hlIdx];

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-x-hidden px-4 pb-[14vh] pt-14 sm:px-6 sm:pb-[16vh]">
      <div className="relative z-10 flex w-full max-w-[780px] flex-col items-center">
        {/* Cute Floating Cloud Emblem (Sunlit Day / Moonlit Silver Night) */}
        <PlanForgeCloudEmblem isNight={isNight} />

        {/* Dual-Theme Headline (Dark Ink on Sunlit Sky / Aurora Two-Tone White & Silver on Night) */}
        <h1
          className={`font-display m-0 text-balance text-center text-[clamp(28px,3.5vw,46px)] font-bold leading-[1.12] tracking-[-0.036em] transition-colors duration-500 ${
            isNight ? "text-white" : "text-[#0b1324]"
          }`}
        >
          <span>{currentHeadline.lead}</span>
          <span className={isNight ? "text-[#9ca3af]" : "text-[#0b1324]"}>{currentHeadline.accent}</span>
        </h1>

        <p
          className={`mt-2.5 max-w-xl text-center text-[15px] font-medium leading-relaxed transition-colors duration-500 sm:text-[15.5px] ${
            isNight ? "text-slate-400/90" : "text-[#14284a]/80"
          }`}
        >
          Ceritakan idemu — PlanForge rancang PRD, roadmap &amp; task siap eksekusi agen AI.
        </p>

        {/* Elevated Prompt Composer (Pure White on Day / Aurora Liquid-Glass on Night) */}
        <section
          aria-label="Input ide proyek"
          className={`mt-7 w-full max-w-[780px] rounded-[24px] p-5 pb-3.5 transition duration-500 ${
            isNight
              ? "pf-composer-aurora focus-within:ring-2 focus-within:ring-white/25"
              : "pf-composer-white focus-within:ring-4 focus-within:ring-white/45"
          }`}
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
            placeholder="Minta PlanForge merancang aplikasimu — mis. Webapp booking lapangan padel, atau Kasir warung QR menu..."
            className={`max-h-48 min-h-[80px] w-full resize-none border-0 bg-transparent px-1 pb-2.5 text-[15.5px] leading-relaxed outline-none ${
              isNight ? "text-[#f8fafc] placeholder-[#7f8899]" : "text-[#0f172a] placeholder-[#7c8ca6]"
            }`}
          />

          <div
            className={`flex flex-wrap items-center gap-1.5 border-t pt-2.5 sm:flex-nowrap ${
              isNight ? "border-white/[0.09]" : "border-slate-100"
            }`}
          >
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
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${iconBtnCls}`}
            >
              <Plus className="h-4 w-4" />
            </button>

            {/* Compact Key-Icon BYOK button */}
            <button
              type="button"
              onClick={onOpenByok}
              title={`BYOK & Model (${prof.label})`}
              aria-label="Atur BYOK & Model"
              className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${iconBtnCls}`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span
                className={`absolute right-1 top-1 h-2 w-2 rounded-full border ${
                  isNight ? "border-[#12141c]" : "border-white"
                } ${dotCls}`}
              />
            </button>

            {/* Domain Pack Pill */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setStarterMenuOpen(false);
                  setDomainMenuOpen((v) => !v);
                }}
                className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition ${pillBtnCls}`}
              >
                <Layers className={`h-3.5 w-3.5 ${isNight ? "text-slate-300" : "text-[#2563eb]"}`} />
                <span>{activeDomainLabel}</span>
                <ChevronDown className="h-3 w-3 text-slate-400" />
              </button>
              {domainMenuOpen && (
                <div
                  className={`absolute bottom-[calc(100%+10px)] left-0 z-40 w-[min(272px,calc(100vw-40px))] rounded-2xl border p-1.5 ${menuPanelCls}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onUpdatePlanField({ domainPack: "auto" });
                      setDomainMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      plan.domainPack === "auto" ? menuActiveCls : menuIdleCls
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
                        plan.domainPack === d.id ? menuActiveCls : menuIdleCls
                      }`}
                    >
                      <span className="text-xs font-semibold">{d.shortLabel}</span>
                      <span className={`truncate text-[10.5px] ${isNight ? "text-slate-400" : "text-slate-500"}`}>
                        {d.tagline}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Starter Blueprint Pill */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDomainMenuOpen(false);
                  setStarterMenuOpen((v) => !v);
                }}
                className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition ${pillBtnCls}`}
              >
                <Sparkles className={`h-3.5 w-3.5 ${isNight ? "text-slate-300" : "text-[#2563eb]"}`} />
                <span>{activeStarterLabel}</span>
                <ChevronDown className="h-3 w-3 text-slate-400" />
              </button>
              {starterMenuOpen && (
                <div
                  className={`absolute bottom-[calc(100%+10px)] left-0 z-40 w-[min(294px,calc(100vw-40px))] rounded-2xl border p-1.5 ${menuPanelCls}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onUpdatePlanField({ starterId: "" });
                      setStarterMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      !plan.starterId ? menuActiveCls : menuIdleCls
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
                        plan.starterId === s.id ? menuActiveCls : menuIdleCls
                      }`}
                    >
                      <span className="text-xs font-semibold">{s.name}</span>
                      <span className={`truncate text-[10.5px] ${isNight ? "text-slate-400" : "text-slate-500"}`}>
                        {s.badge}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Visible Interactive Discovery 5x Toggle Pill (Aurora Inverted White Pill when ON in Night!) */}
            <button
              type="button"
              onClick={() => onToggleInteractiveClarify(!byok.interactiveClarify)}
              title="Tanyakan 5 klarifikasi singkat sebelum AI menyusun PRD lengkap"
              aria-pressed={byok.interactiveClarify}
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition ${
                byok.interactiveClarify
                  ? isNight
                    ? "border-white bg-white font-semibold text-[#090b10] shadow-[0_4px_16px_rgba(255,255,255,0.18)] hover:bg-slate-100"
                    : "border-blue-200 bg-blue-50 text-[#1d4ed8] hover:bg-blue-100/80"
                  : isNight
                    ? "border-white/[0.13] bg-white/[0.06] text-slate-300 hover:border-white/25 hover:bg-white/[0.11] hover:text-white"
                    : "border-slate-200/90 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Tanya 5x: {byok.interactiveClarify ? "ON" : "OFF"}</span>
            </button>

            {/* BYOK | Web Chat | Demo Switch */}
            <div
              className={`inline-flex shrink-0 rounded-full border p-0.5 ${
                isNight ? "border-white/[0.12] bg-white/[0.05]" : "border-slate-200/90 bg-slate-100/90"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectMode("byok")}
                className={`rounded-full px-2.5 py-1 text-[11.5px] transition ${
                  composerMode === "byok"
                    ? "bg-white font-semibold text-[#090b10] shadow-sm"
                    : isNight
                      ? "text-slate-400 hover:text-white"
                      : "text-slate-600 hover:text-slate-950"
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
                    ? isNight
                      ? "bg-emerald-400 font-semibold text-[#04140d] shadow-sm"
                      : "bg-emerald-600 font-semibold text-white shadow-sm"
                    : isNight
                      ? "text-slate-400 hover:text-white"
                      : "text-slate-600 hover:text-slate-950"
                }`}
              >
                Web Chat
              </button>
              <button
                type="button"
                onClick={() => onSelectMode("demo")}
                className={`rounded-full px-2.5 py-1 text-[11.5px] transition ${
                  composerMode === "demo"
                    ? "bg-white font-semibold text-[#090b10] shadow-sm"
                    : isNight
                      ? "text-slate-400 hover:text-white"
                      : "text-slate-600 hover:text-slate-950"
                }`}
              >
                Demo
              </button>
            </div>

            {/* Circular Generate Arrow Button (Ref 1 Signature) */}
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
              className={`ml-auto inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-45 ${
                plan.idea.trim()
                  ? isNight
                    ? "bg-white text-[#090b10] shadow-[0_0_24px_rgba(255,255,255,0.34)] hover:bg-slate-100"
                    : "bg-[#0f172a] text-white shadow-[0_8px_20px_rgba(15,23,42,0.28)] hover:bg-[#1e293b]"
                  : isNight
                    ? "border border-white/15 bg-white/[0.10] text-slate-300 hover:border-white/28 hover:bg-white/[0.16] hover:text-white"
                    : "bg-slate-200/90 text-slate-500 hover:bg-slate-300/90"
              }`}
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* Floating Quick-Start Pill Chips (Pure White on Day / Liquid Obsidian Glass on Night) */}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {SAMPLES.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() =>
                onUpdatePlanField({
                  idea: sample.idea,
                  domainPack: sample.domain
                })
              }
              className={`rounded-full px-3.5 py-2 text-[12.5px] font-medium transition hover:-translate-y-0.5 ${
                isNight
                  ? "bg-white/[0.06] text-slate-200 backdrop-blur-xl ring-1 ring-white/[0.14] shadow-[0_10px_28px_rgba(0,0,0,0.45)] hover:bg-white/[0.12] hover:text-white hover:ring-white/28"
                  : "bg-white/95 text-[#0f172a] shadow-[0_8px_22px_rgba(18,56,128,0.14)] ring-1 ring-white hover:bg-white hover:shadow-[0_12px_28px_rgba(18,56,128,0.2)]"
              }`}
            >
              {sample.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onQuickDemo("pos-fnb")}
            className={`rounded-full px-3.5 py-2 text-[12.5px] font-medium transition hover:-translate-y-0.5 ${
              isNight
                ? "bg-white font-semibold text-[#090b10] shadow-[0_10px_28px_rgba(255,255,255,0.14)] ring-1 ring-white hover:bg-slate-100"
                : "bg-[#0f172a]/90 text-white shadow-[0_8px_22px_rgba(15,23,42,0.22)] ring-1 ring-white/20 hover:bg-[#0f172a]"
            }`}
          >
            Demo FnB
          </button>
          <button
            type="button"
            onClick={() => onQuickDemo("game-3d")}
            className={`rounded-full px-3.5 py-2 text-[12.5px] font-medium transition hover:-translate-y-0.5 ${
              isNight
                ? "bg-white/[0.06] text-slate-100 backdrop-blur-xl ring-1 ring-white/[0.18] shadow-[0_10px_28px_rgba(0,0,0,0.45)] hover:bg-white/[0.13] hover:ring-white/32"
                : "bg-white/88 text-[#1d4ed8] shadow-[0_8px_22px_rgba(18,56,128,0.14)] ring-1 ring-white hover:bg-white"
            }`}
          >
            Demo 3D
          </button>
        </div>
      </div>

      {/* Brief & Pipeline Options Overlay Modal (Dual-Theme Harmonized) */}
      {briefModalOpen && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md ${
            isNight ? "bg-black/65" : "bg-[#0b152c]/45"
          }`}
          onClick={() => setBriefModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Detail brief dan perilaku pipeline"
            className={`max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-3xl border p-6 backdrop-blur-2xl ${
              isNight
                ? "border-white/15 bg-[#10121a]/96 text-slate-100 shadow-[0_28px_72px_rgba(0,0,0,0.75)]"
                : "border-white/90 bg-white/96 text-[#0f172a] shadow-[0_28px_72px_rgba(15,45,110,0.28)]"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`mb-4 flex items-start justify-between border-b pb-3.5 ${
                isNight ? "border-white/10" : "border-slate-100"
              }`}
            >
              <div>
                <strong className={`font-display block text-base font-bold ${isNight ? "text-white" : "text-[#0f172a]"}`}>
                  Detail brief &amp; perilaku pipeline
                </strong>
                <span className={`text-xs ${isNight ? "text-slate-400" : "text-slate-500"}`}>
                  Konteks proyek &amp; preferensi generator Plan Engine v2.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setBriefModalOpen(false)}
                aria-label="Tutup dialog"
                className={`rounded-full p-1.5 transition ${
                  isNight ? "text-slate-400 hover:bg-white/10 hover:text-white" : "text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className={`mb-1 block text-xs font-medium ${isNight ? "text-slate-300" : "text-slate-600"}`}>
                    Nama proyek
                  </span>
                  <input
                    type="text"
                    value={plan.title === "Sesi baru" ? "" : plan.title}
                    onChange={(e) => onUpdatePlanField({ title: e.target.value || "Sesi baru" })}
                    placeholder="Auto dari ide"
                    className={modalInputCls}
                  />
                </label>

                <label className="block">
                  <span className={`mb-1 block text-xs font-medium ${isNight ? "text-slate-300" : "text-slate-600"}`}>
                    Bahasa hasil
                  </span>
                  <select
                    value={plan.language}
                    onChange={(e) => onUpdatePlanField({ language: e.target.value })}
                    className={modalInputCls}
                  >
                    <option value="Bahasa Indonesia" className={isNight ? "bg-[#10121a] text-white" : ""}>
                      Indonesia
                    </option>
                    <option value="English" className={isNight ? "bg-[#10121a] text-white" : ""}>
                      English
                    </option>
                  </select>
                </label>

                <label className="block">
                  <span className={`mb-1 block text-xs font-medium ${isNight ? "text-slate-300" : "text-slate-600"}`}>
                    Agen eksekutor
                  </span>
                  <select
                    value={plan.targetAgent}
                    onChange={(e) => onUpdatePlanField({ targetAgent: e.target.value })}
                    className={modalInputCls}
                  >
                    <option className={isNight ? "bg-[#10121a] text-white" : ""}>Antigravity</option>
                    <option className={isNight ? "bg-[#10121a] text-white" : ""}>Claude Code</option>
                    <option className={isNight ? "bg-[#10121a] text-white" : ""}>Cursor</option>
                    <option className={isNight ? "bg-[#10121a] text-white" : ""}>Codex</option>
                    <option className={isNight ? "bg-[#10121a] text-white" : ""}>WorkBuddy</option>
                  </select>
                </label>
              </div>

              <label className="block">
                <span className={`mb-1 block text-xs font-medium ${isNight ? "text-slate-300" : "text-slate-600"}`}>
                  Pengguna utama
                </span>
                <input
                  type="text"
                  value={plan.audience}
                  onChange={(e) => onUpdatePlanField({ audience: e.target.value })}
                  placeholder="Contoh: pemilik warung makan & kasir"
                  className={modalInputCls}
                />
              </label>

              <label className="block">
                <span className={`mb-1 block text-xs font-medium ${isNight ? "text-slate-300" : "text-slate-600"}`}>
                  Batasan &amp; preferensi teknologi
                </span>
                <textarea
                  rows={2}
                  value={plan.constraints}
                  onChange={(e) => onUpdatePlanField({ constraints: e.target.value })}
                  placeholder="Contoh: tanpa backend, offline-first, gratis deploy di Vercel"
                  className={modalInputCls}
                />
              </label>

              <label
                className={`flex cursor-pointer items-center justify-between gap-4 rounded-2xl border px-4 py-3 ${
                  isNight ? "border-white/12 bg-white/[0.04]" : "border-slate-200 bg-slate-50/80"
                }`}
              >
                <div>
                  <span className={`block text-xs font-semibold ${isNight ? "text-white" : "text-[#0f172a]"}`}>
                    Discovery 5 pertanyaan interaktif
                  </span>
                  <span className={`text-[11px] ${isNight ? "text-slate-400" : "text-slate-500"}`}>
                    Jawab 5 klarifikasi singkat sebelum AI menyusun PRD lengkap.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={byok.interactiveClarify}
                  onChange={(e) => onToggleInteractiveClarify(e.target.checked)}
                  className={`h-4 w-4 ${isNight ? "accent-white" : "accent-[#2563eb]"}`}
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
