"use client";

import { memo, useEffect, useRef, useState } from "react";
import { ArrowUp, Globe, HelpCircle, ImagePlus, KeyRound, Layers, Plus, RotateCcw, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { DOMAIN_PACKS } from "@/lib/plan-engine/domains";
import { listStarterBlueprints } from "@/lib/plan-engine/starters";
import type { DomainSelection, StarterBlueprintId } from "@/lib/plan-engine/schema";
import { PROVIDERS } from "@/lib/ai/providers";
import type { PlanForgeTheme } from "@/lib/theme-context";
import type { ActivePlanRecord, ByokConfig } from "./types";

export type ComposerMode = "byok" | "webchat" | "demo";

const STARTERS_CATALOG = listStarterBlueprints();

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
  onGenerate: (ideaOverride?: string) => void;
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

const RotatingHeadline = memo(function RotatingHeadline({ isNight }: { isNight: boolean }) {
  const [hlIdx, setHlIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setHlIdx((i) => (i + 1) % HEADLINES.length);
    }, 6000);
    return () => clearInterval(id);
  }, []);

  const currentHeadline = HEADLINES[hlIdx];
  return (
    <h1
      className={`font-display m-0 text-balance text-center text-[clamp(28px,3.5vw,46px)] font-bold leading-[1.12] tracking-[-0.036em] transition-colors duration-300 ${
        isNight ? "text-white" : "text-[#0b1324]"
      }`}
    >
      <span>{currentHeadline.lead}</span>
      <span className={isNight ? "text-[#9ca3af]" : "text-[#0b1324]"}>{currentHeadline.accent}</span>
    </h1>
  );
});

export const HomeComposer = memo(function HomeComposer({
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
  const [briefModalOpen, setBriefModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  // Local buffered draft so typing never re-renders WorkspaceShell / Sidebar / modals on every keypress.
  const [ideaDraft, setIdeaDraft] = useState(plan.idea);
  const lastPushedIdeaRef = useRef(plan.idea);
  const ideaSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (plan.idea !== lastPushedIdeaRef.current) {
      lastPushedIdeaRef.current = plan.idea;
      setIdeaDraft(plan.idea);
    }
  }, [plan.id, plan.idea]);

  useEffect(() => {
    return () => {
      if (ideaSyncTimerRef.current) clearTimeout(ideaSyncTimerRef.current);
    };
  }, []);

  function flushIdeaDraft(nextVal = ideaDraft) {
    if (ideaSyncTimerRef.current) {
      clearTimeout(ideaSyncTimerRef.current);
      ideaSyncTimerRef.current = null;
    }
    if (nextVal !== lastPushedIdeaRef.current) {
      lastPushedIdeaRef.current = nextVal;
      onUpdatePlanField({ idea: nextVal });
    }
  }

  function handleIdeaChange(nextVal: string) {
    setIdeaDraft(nextVal);
    if (ideaSyncTimerRef.current) clearTimeout(ideaSyncTimerRef.current);
    ideaSyncTimerRef.current = setTimeout(() => {
      ideaSyncTimerRef.current = null;
      lastPushedIdeaRef.current = nextVal;
      onUpdatePlanField({ idea: nextVal });
    }, 180);
  }

  function handleTriggerGenerate() {
    flushIdeaDraft(ideaDraft);
    onGenerate(ideaDraft);
  }

  useEffect(() => {
    if (!briefModalOpen && !settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBriefModalOpen(false);
        setSettingsOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (settingsOpen && settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [briefModalOpen, settingsOpen]);

  const isEnglish = plan.language === "English";
  const hasExtraContext = Boolean(
    (plan.title && plan.title !== "Sesi baru") || plan.audience.trim() || plan.constraints.trim()
  );

  const starters = STARTERS_CATALOG;
  const activeDomainLabel =
    plan.domainPack === "auto" ? "Auto" : DOMAIN_PACKS[plan.domainPack]?.shortLabel || "Auto";
  const activeStarterLabel = plan.starterId
    ? starters.find((s) => s.id === plan.starterId)?.name.replace(/^Starter\s+/i, "") || "Auto"
    : "Auto";
  const customSettingsCount =
    (isEnglish ? 1 : 0) +
    (plan.domainPack !== "auto" ? 1 : 0) +
    (plan.starterId ? 1 : 0) +
    (!byok.interactiveClarify ? 1 : 0);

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
  const menuPanelCls = isNight
    ? "border-white/15 bg-[#10121a] text-slate-100 shadow-[0_20px_52px_rgba(0,0,0,0.72)]"
    : "border-slate-200/90 bg-white text-[#0f172a] shadow-[0_18px_44px_rgba(15,45,110,0.20)]";
  const popoverSelectCls = isNight
    ? "h-9 w-full rounded-xl border border-white/12 bg-[#161924] px-3 text-xs font-medium text-white outline-none transition focus:border-white/35"
    : "h-9 w-full rounded-xl border border-slate-200 bg-[#f8fafc] px-3 text-xs font-medium text-[#0f172a] outline-none transition focus:border-[#0f172a]";
  const modalInputCls = isNight
    ? "w-full rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-white/35 focus:bg-white/[0.08]"
    : "w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-[#0f172a] outline-none transition focus:border-[#2563eb] focus:bg-white";

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-x-hidden px-4 pb-[14vh] pt-14 sm:px-6 sm:pb-[16vh]">
      <div className="relative z-10 flex w-full max-w-[780px] flex-col items-center">
        {/* Cute Floating Cloud Emblem (Sunlit Day / Moonlit Silver Night) */}
        <PlanForgeCloudEmblem isNight={isNight} />

        {/* Isolated Rotating Headline (6s tick only re-renders <h1>, never the composer!) */}
        <RotatingHeadline isNight={isNight} />

        <p
          className={`mt-2.5 max-w-xl text-center text-[15px] font-medium leading-relaxed transition-colors duration-300 sm:text-[15.5px] ${
            isNight ? "text-slate-400/90" : "text-[#14284a]/80"
          }`}
        >
          Ceritakan idemu — PlanForge rancang PRD, roadmap &amp; task siap eksekusi agen AI.
        </p>

        {/* Elevated Prompt Composer (Pure White on Day / Zero-Blur Aurora Obsidian on Night) */}
        <section
          aria-label="Input ide proyek"
          className={`mt-7 w-full max-w-[780px] rounded-[24px] p-4 pb-3 transition duration-300 sm:p-5 sm:pb-3.5 ${
            isNight
              ? "pf-composer-aurora focus-within:ring-2 focus-within:ring-white/25"
              : "pf-composer-white focus-within:ring-4 focus-within:ring-white/45"
          }`}
        >
          <textarea
            rows={3}
            value={ideaDraft}
            onChange={(e) => handleIdeaChange(e.target.value)}
            onBlur={() => flushIdeaDraft()}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                handleTriggerGenerate();
              }
            }}
            placeholder="Minta PlanForge merancang aplikasimu — mis. Webapp booking lapangan padel, atau Kasir warung QR menu..."
            className={`max-h-48 min-h-[80px] w-full resize-none border-0 bg-transparent px-1 pb-2.5 text-[15.5px] leading-relaxed outline-none ${
              isNight ? "text-[#f8fafc] placeholder-[#7f8899]" : "text-[#0f172a] placeholder-[#7c8ca6]"
            }`}
          />

          <div
            className={`flex items-center gap-1.5 border-t pt-2.5 sm:gap-2 ${
              isNight ? "border-white/[0.09]" : "border-slate-100"
            }`}
          >
            {/* + Extra Context & Future Design Uploads Modal */}
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setBriefModalOpen(true);
              }}
              title="Konteks tambahan & referensi desain"
              aria-label="Konteks tambahan proyek"
              className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${iconBtnCls}`}
            >
              <Plus className="h-4 w-4" />
              {hasExtraContext && (
                <span
                  className={`absolute right-1 top-1 h-2 w-2 rounded-full border ${
                    isNight ? "border-[#12141c] bg-emerald-400" : "border-white bg-[#16a34a]"
                  }`}
                />
              )}
            </button>

            {/* Unified Plan Options Popover (Bahasa, Domain, Starter Stack, Tanya 5x) */}
            <div ref={settingsRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-expanded={settingsOpen}
                aria-label="Pengaturan rencana"
                title={`Pengaturan: ${isEnglish ? "EN" : "ID"} · ${activeDomainLabel} · ${activeStarterLabel} · Tanya 5x ${byok.interactiveClarify ? "ON" : "OFF"}`}
                className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
                  settingsOpen
                    ? isNight
                      ? "border-white bg-white text-[#090b10]"
                      : "border-[#0f172a] bg-[#0f172a] text-white"
                    : iconBtnCls
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {customSettingsCount > 0 && !settingsOpen && (
                  <span
                    className={`absolute right-1 top-1 h-2 w-2 rounded-full border ${
                      isNight ? "border-[#12141c] bg-white" : "border-white bg-[#0f172a]"
                    }`}
                  />
                )}
              </button>

              {settingsOpen && (
                <div
                  role="dialog"
                  aria-label="Pengaturan rencana proyek"
                  className={`absolute bottom-[calc(100%+10px)] left-0 z-40 w-[min(320px,calc(100vw-36px))] rounded-2xl border p-4 ${menuPanelCls}`}
                >
                  <div
                    className={`mb-3 flex items-center justify-between border-b pb-2.5 ${
                      isNight ? "border-white/10" : "border-slate-100"
                    }`}
                  >
                    <span className={`text-xs font-bold ${isNight ? "text-white" : "text-[#0f172a]"}`}>
                      Pengaturan Rencana
                    </span>
                    {customSettingsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdatePlanField({
                            language: "Bahasa Indonesia",
                            domainPack: "auto",
                            starterId: ""
                          });
                          onToggleInteractiveClarify(true);
                        }}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                          isNight
                            ? "text-slate-400 hover:bg-white/[0.08] hover:text-white"
                            : "text-slate-500 hover:bg-slate-100 hover:text-[#0f172a]"
                        }`}
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    {/* Bahasa Output */}
                    <div>
                      <span
                        className={`mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold ${
                          isNight ? "text-slate-300" : "text-slate-600"
                        }`}
                      >
                        <Globe className="h-3.5 w-3.5" />
                        <span>Bahasa Output</span>
                      </span>
                      <div
                        className={`grid grid-cols-2 rounded-xl border p-0.5 ${
                          isNight ? "border-white/12 bg-white/[0.04]" : "border-slate-200 bg-slate-100/80"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onUpdatePlanField({ language: "Bahasa Indonesia" })}
                          className={`h-7 rounded-[9px] text-[11.5px] font-semibold transition ${
                            !isEnglish
                              ? isNight
                                ? "bg-white text-[#090b10]"
                                : "bg-[#0f172a] text-white"
                              : isNight
                                ? "text-slate-400 hover:text-white"
                                : "text-slate-600 hover:text-[#0f172a]"
                          }`}
                        >
                          Indonesia (ID)
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdatePlanField({ language: "English" })}
                          className={`h-7 rounded-[9px] text-[11.5px] font-semibold transition ${
                            isEnglish
                              ? isNight
                                ? "bg-white text-[#090b10]"
                                : "bg-[#0f172a] text-white"
                              : isNight
                                ? "text-slate-400 hover:text-white"
                                : "text-slate-600 hover:text-[#0f172a]"
                          }`}
                        >
                          English (EN)
                        </button>
                      </div>
                    </div>

                    {/* Domain Pack */}
                    <label className="block">
                      <span
                        className={`mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold ${
                          isNight ? "text-slate-300" : "text-slate-600"
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>Domain Proyek</span>
                      </span>
                      <select
                        value={plan.domainPack}
                        onChange={(e) =>
                          onUpdatePlanField({ domainPack: e.target.value as DomainSelection })
                        }
                        className={popoverSelectCls}
                      >
                        <option value="auto">Auto domain (deteksi cerdas)</option>
                        {Object.values(DOMAIN_PACKS).map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.shortLabel}
                          </option>
                        ))}
                      </select>
                    </label>

                    {/* Starter Blueprint Stack */}
                    <label className="block">
                      <span
                        className={`mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold ${
                          isNight ? "text-slate-300" : "text-slate-600"
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Starter Stack</span>
                      </span>
                      <select
                        value={plan.starterId}
                        onChange={(e) =>
                          onUpdatePlanField({ starterId: e.target.value as StarterBlueprintId })
                        }
                        className={popoverSelectCls}
                      >
                        <option value="">Auto stack (usulan arsitek AI)</option>
                        {starters.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    {/* Interactive Discovery 5x Toggle */}
                    <div
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                        isNight ? "border-white/10 bg-white/[0.03]" : "border-slate-200 bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <span
                          className={`flex items-center gap-1.5 text-xs font-semibold ${
                            isNight ? "text-white" : "text-[#0f172a]"
                          }`}
                        >
                          <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>Discovery Interaktif</span>
                        </span>
                        <span className={`block text-[10.5px] ${isNight ? "text-slate-400" : "text-slate-500"}`}>
                          Klarifikasi produk &amp; arsitektur sebelum PRD
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={byok.interactiveClarify}
                        onClick={() => onToggleInteractiveClarify(!byok.interactiveClarify)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                          byok.interactiveClarify
                            ? "bg-[#16a34a]"
                            : isNight
                              ? "bg-white/15"
                              : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition ${
                            byok.interactiveClarify ? "translate-x-[22px]" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Compact Key-Icon BYOK button */}
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                onOpenByok();
              }}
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

            {/* Right Controls: Mode Switch + Generate Arrow */}
            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <div
                className={`inline-flex shrink-0 rounded-full border p-0.5 ${
                  isNight ? "border-white/[0.12] bg-white/[0.05]" : "border-slate-200/90 bg-slate-100/90"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectMode("byok")}
                  className={`rounded-full px-2 py-1 text-[11px] transition sm:px-2.5 sm:text-[11.5px] ${
                    composerMode === "byok"
                      ? isNight
                        ? "bg-white font-semibold text-[#090b10] shadow-sm"
                        : "bg-white font-semibold text-[#0f172a] shadow-sm"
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
                  className={`rounded-full px-2 py-1 text-[11px] transition sm:px-2.5 sm:text-[11.5px] ${
                    composerMode === "webchat"
                      ? "bg-[#16a34a] font-semibold text-white shadow-sm"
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
                  className={`rounded-full px-2 py-1 text-[11px] transition sm:px-2.5 sm:text-[11.5px] ${
                    composerMode === "demo"
                      ? isNight
                        ? "bg-white font-semibold text-[#090b10] shadow-sm"
                        : "bg-white font-semibold text-[#0f172a] shadow-sm"
                      : isNight
                        ? "text-slate-400 hover:text-white"
                        : "text-slate-600 hover:text-slate-950"
                  }`}
                >
                  Demo
                </button>
              </div>

              {/* Circular Generate Arrow Button */}
              <button
                type="button"
                onClick={handleTriggerGenerate}
                disabled={running}
                title={
                  composerMode === "webchat"
                    ? "Buka Mode Web Chat 1-Shot (Ctrl+Enter)"
                    : "Generate rencana (Ctrl+Enter)"
                }
                aria-label={composerMode === "webchat" ? "Buka Mode Web Chat" : "Generate rencana"}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-45 sm:h-9 sm:w-9 ${
                  ideaDraft.trim()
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
          </div>
        </section>

        {/* Floating Quick-Start Pill Chips (Pure White on Day / Liquid Obsidian Glass on Night) */}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {SAMPLES.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                if (ideaSyncTimerRef.current) {
                  clearTimeout(ideaSyncTimerRef.current);
                  ideaSyncTimerRef.current = null;
                }
                setIdeaDraft(sample.idea);
                lastPushedIdeaRef.current = sample.idea;
                onUpdatePlanField({
                  idea: sample.idea,
                  domainPack: sample.domain
                });
              }}
              className={`rounded-full px-3.5 py-2 text-[12.5px] font-medium transition hover:-translate-y-0.5 ${
                isNight
                  ? "bg-[#12151f]/90 text-slate-200 ring-1 ring-white/[0.14] shadow-[0_8px_24px_rgba(0,0,0,0.42)] hover:bg-[#1a1e2c] hover:text-white hover:ring-white/28"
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
                ? "bg-[#12151f]/90 text-slate-100 ring-1 ring-white/[0.18] shadow-[0_8px_24px_rgba(0,0,0,0.42)] hover:bg-[#1a1e2c] hover:ring-white/32"
                : "bg-white/88 text-[#1d4ed8] shadow-[0_8px_22px_rgba(18,56,128,0.14)] ring-1 ring-white hover:bg-white"
            }`}
          >
            Demo 3D
          </button>
        </div>
      </div>

      {/* Simplified Extra Context Modal (Dual-Theme, ready for future PlanForge Design uploads) */}
      {briefModalOpen && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
            isNight ? "bg-black/72" : "bg-[#0b152c]/40"
          }`}
          onClick={() => setBriefModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konteks tambahan proyek"
            className={`max-h-[88vh] w-full max-w-md overflow-y-auto rounded-[22px] border p-5 ${
              isNight
                ? "border-white/15 bg-[#0c0e14] text-slate-100 shadow-2xl"
                : "border-[#0f172a]/[0.10] bg-white text-[#0f172a] shadow-2xl"
            }`}
            style={{ contain: "layout style" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`mb-4 flex items-center justify-between border-b pb-3 ${
                isNight ? "border-white/10" : "border-slate-100"
              }`}
            >
              <div>
                <strong className={`font-display block text-[15px] font-bold ${isNight ? "text-white" : "text-[#0f172a]"}`}>
                  Konteks Tambahan
                </strong>
                <span className={`text-[11.5px] ${isNight ? "text-slate-400" : "text-slate-500"}`}>
                  Opsional — isi bila ingin mengunci detail awal proyek.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setBriefModalOpen(false)}
                aria-label="Tutup dialog"
                className={`rounded-full border p-1.5 transition ${
                  isNight
                    ? "border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
                    : "border-[#0f172a]/[0.09] bg-[#f8fafc] text-slate-500 hover:text-slate-900"
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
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
                  placeholder="Contoh: tanpa backend, offline-first, deploy di Vercel"
                  className={modalInputCls}
                />
              </label>

              {/* Future-ready placeholder slot for PlanForge Design reference uploads */}
              <div
                className={`flex items-center gap-2.5 rounded-xl border border-dashed px-3 py-2.5 text-[11px] ${
                  isNight
                    ? "border-white/12 bg-white/[0.02] text-slate-400"
                    : "border-[#0f172a]/[0.12] bg-[#f8fafc] text-[#64748b]"
                }`}
              >
                <ImagePlus className="h-4 w-4 shrink-0 opacity-70" />
                <span>Unggah referensi desain (gambar/URL) — segera hadir di PlanForge Design.</span>
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setBriefModalOpen(false)}
                className={`h-8 rounded-full px-4 text-xs font-semibold transition ${
                  isNight
                    ? "bg-white text-[#090b10] hover:bg-slate-100"
                    : "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                }`}
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
