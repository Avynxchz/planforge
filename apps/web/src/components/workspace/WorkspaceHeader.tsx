"use client";

import { ArrowRight, HelpCircle, Moon, PanelLeftOpen, Play, Square, Sun } from "lucide-react";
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
  onToggleTheme,
  onOpenSidebar,
  onOpenGuide
}: {
  sideCollapsed?: boolean;
  isDaylight?: boolean;
  theme?: PlanForgeTheme;
  onToggleTheme?: () => void;
  onOpenSidebar: () => void;
  onOpenGuide: () => void;
}) {
  const isNight = theme === "night";
  const btnCls = isDaylight && !isNight
    ? "border-white/85 bg-white/75 text-[#0f172a] shadow-[0_6px_18px_rgba(18,56,128,0.14)] backdrop-blur-xl hover:bg-white"
    : isNight
      ? "border-white/14 bg-[#0f1117]/75 text-slate-200 shadow-[0_6px_20px_rgba(0,0,0,0.45)] backdrop-blur-xl hover:border-white/28 hover:bg-[#171a24] hover:text-white"
      : "border-white/12 bg-[#0f172a]/75 text-[#a5b4cf] backdrop-blur-xl hover:border-white/25 hover:text-white";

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

export function WorkspaceHeader({
  nav,
  plan,
  byok,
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
  runningStage: StageKey | null;
  pendingDiscovery: BriefDoc | null;
  onStop: () => void;
  onOpenConnect: () => void;
  onOpenDiscovery: (brief: BriefDoc) => void;
  onRunNextStage: (nextStage: PlanStageKey) => void;
}) {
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

  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent)]">
          {sectionLabel}
        </p>
        <h1 className="font-display mt-1 truncate text-2xl font-semibold tracking-tight text-white">
          {plan.title || "Proyek baru"}
        </h1>
        <p className="mt-1 max-w-2xl truncate text-xs text-[#a5a8b8]">
          {plan.prd?.one_liner || plan.brief?.one_liner || plan.idea || "Belum ada ide aktif"}
        </p>
      </div>

      <div className="flex items-center gap-2">
        {runningStage ? (
          <button
            type="button"
            onClick={onStop}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-red-400/30 bg-red-500/15 px-3 text-xs font-medium text-red-300 hover:bg-red-500/25"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop</span>
          </button>
        ) : nav === "studio" ? (
          plan.tasks?.tasks.length ? (
            <button
              type="button"
              onClick={onOpenConnect}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
            >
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
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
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
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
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
