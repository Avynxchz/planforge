"use client";

import { ArrowRight, HelpCircle, KeyRound, Moon, PanelLeftOpen, Play, Square, Sun } from "lucide-react";
import { PROVIDERS } from "@/lib/ai/providers";
import type { BriefDoc, PlanStageKey } from "@/lib/plan-engine/schema";
import type { PlanForgeTheme } from "@/lib/theme-context";
import type { ActivePlanRecord, ByokConfig, NavSection, StageKey } from "../types";
import {
  getDiscoveryQuestionCount,
  getNextMissingStage,
  hasUnansweredDiscovery
} from "./workspace-helpers";

export function FloatingTopControls({
  isDaylight = false,
  theme = "day",
  byok,
  onToggleTheme,
  onOpenByok,
  onOpenSidebar,
  onOpenGuide
}: {
  sideCollapsed?: boolean;
  isDaylight?: boolean;
  theme?: PlanForgeTheme;
  byok?: ByokConfig;
  onToggleTheme?: () => void;
  onOpenByok?: () => void;
  onOpenSidebar: () => void;
  onOpenGuide: () => void;
}) {
  const isNight = theme === "night";
  const btnCls = isDaylight && !isNight
    ? "border-[#0f172a]/[0.09] bg-white/92 text-[#0f172a] shadow-[0_4px_14px_rgba(18,56,128,0.10)] hover:bg-white"
    : isNight
      ? "border-white/14 bg-[#101219]/92 text-slate-200 shadow-[0_6px_18px_rgba(0,0,0,0.45)] hover:border-white/28 hover:bg-[#171a24] hover:text-white"
      : "border-white/14 bg-[#0f182e]/92 text-[#b8c7e0] hover:border-white/25 hover:text-white";

  const prof = byok ? PROVIDERS[byok.provider] : null;
  const hasKeyOrFree =
    !byok ||
    byok.provider === "demo" ||
    !prof?.needsKey ||
    Boolean(byok.apiKey.trim()) ||
    Boolean(byok.savedKeyHints[byok.provider]);
  const byokDotColor =
    !byok || byok.provider === "demo" || (hasKeyOrFree && byok.verified)
      ? "bg-emerald-500"
      : "bg-amber-400";

  return (
    <header className="pointer-events-none absolute inset-x-4 top-3.5 z-20 flex items-center justify-between">
      <button
        type="button"
        onClick={onOpenSidebar}
        aria-label="Buka sidebar"
        className={`pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition lg:pointer-events-none lg:opacity-0 ${btnCls}`}
      >
        <PanelLeftOpen className="h-3.5 w-3.5" />
        <span>Menu</span>
      </button>

      <div className="pointer-events-auto flex items-center gap-2">
        {onOpenByok && (
          <button
            type="button"
            onClick={onOpenByok}
            title={prof ? `BYOK & Model (${prof.label})` : "BYOK & Model"}
            aria-label="BYOK & Model"
            className={`relative inline-flex h-8 w-8 items-center justify-center rounded-full border transition ${btnCls}`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span
              className={`absolute right-1 top-1 h-2 w-2 rounded-full border ${
                isDaylight && !isNight ? "border-white" : "border-[#101219]"
              } ${byokDotColor}`}
            />
          </button>
        )}

        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            title={isNight ? "Ganti ke Mode Siang (Langit Cerah)" : "Ganti ke Mode Malam (Aurora)"}
            aria-label={isNight ? "Ganti ke Mode Siang" : "Ganti ke Mode Malam"}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${btnCls}`}
          >
            {isNight ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-300" />
                <span>Siang</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#1d4ed8]" />
                <span>Malam</span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenGuide}
          title="Panduan Cepat"
          aria-label="Panduan Cepat"
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition ${btnCls}`}
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}

export type StudioSurfaceTone = "day" | "night" | "twilight";

export function WorkspaceHeader({
  nav,
  plan,
  byok,
  surfaceTone = "night",
  runningStage,
  pendingDiscovery,
  onStop,
  onOpenConnect,
  onOpenDiscovery,
  onRunNextStage
}: {
  nav: NavSection;
  plan: ActivePlanRecord;
  byok: ByokConfig;
  surfaceTone?: StudioSurfaceTone;
  runningStage: StageKey | null;
  pendingDiscovery: BriefDoc | null;
  onStop: () => void;
  onOpenConnect: () => void;
  onOpenDiscovery: (brief: BriefDoc) => void;
  onRunNextStage: (nextStage: PlanStageKey) => void;
}) {
  const isDay = surfaceTone === "day";
  const isNight = surfaceTone === "night";

  const sectionLabel =
    nav === "studio"
      ? "Plan Studio"
      : nav === "connect"
        ? "Connect Hub"
        : nav === "monitor"
          ? "Execution Monitor"
          : nav === "gates"
            ? "Gates & Prompts"
            : "Starter Templates";

  const ctaCls = isDay
    ? "inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0f172a] px-4 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(15,23,42,0.18)] transition hover:-translate-y-0.5 hover:bg-[#1e293b]"
    : isNight
      ? "inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-[#090b10] shadow-[0_6px_22px_rgba(255,255,255,0.16)] transition hover:-translate-y-0.5 hover:bg-slate-100"
      : "inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-[#0e0f15] transition hover:bg-[#e3e6f2]";

  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 flex-1">
        <p
          className={`font-mono text-[11px] font-medium uppercase tracking-[0.14em] ${
            isDay ? "text-[#2563eb]" : isNight ? "text-slate-400" : "text-[var(--accent)]"
          }`}
        >
          {sectionLabel}
        </p>
        <h1
          className={`font-display mt-1 truncate text-[26px] font-bold leading-tight tracking-[-0.025em] ${
            isDay ? "text-[#0f172a]" : "text-white"
          }`}
        >
          {plan.title || "Proyek baru"}
        </h1>
        <p
          className={`mt-1 max-w-2xl truncate text-[13px] ${
            isDay ? "text-[#475569]" : isNight ? "text-slate-400" : "text-[#a5a8b8]"
          }`}
        >
          {plan.prd?.one_liner || plan.brief?.one_liner || plan.idea || "Belum ada ide aktif"}
        </p>
      </div>

      <div className="flex items-center gap-2">
        {runningStage ? (
          <button
            type="button"
            onClick={onStop}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
              isDay
                ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                : "border-rose-400/35 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
            }`}
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop</span>
          </button>
        ) : nav === "studio" ? (
          plan.tasks?.tasks.length ? (
            <button type="button" onClick={onOpenConnect} className={ctaCls}>
              <span>Connect ke IDE</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            (() => {
              if (
                byok.interactiveClarify &&
                !pendingDiscovery &&
                hasUnansweredDiscovery(plan.brief, plan.prd) &&
                plan.brief
              ) {
                return (
                  <button
                    type="button"
                    onClick={() => onOpenDiscovery(plan.brief!)}
                    className={ctaCls}
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>Jawab Discovery ({getDiscoveryQuestionCount(plan.brief)})</span>
                  </button>
                );
              }
              const nextStage = getNextMissingStage(plan);
              const nextLabel: Record<PlanStageKey, string> = {
                clarify: "Jalankan",
                prd: "Lanjutkan ke PRD",
                roadmap: "Lanjutkan ke Roadmap",
                tasks: "Lanjutkan ke Tasks"
              };
              return (
                <button
                  type="button"
                  onClick={() => onRunNextStage(nextStage)}
                  className={ctaCls}
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{nextLabel[nextStage]}</span>
                </button>
              );
            })()
          )
        ) : null}
      </div>
    </div>
  );
}
