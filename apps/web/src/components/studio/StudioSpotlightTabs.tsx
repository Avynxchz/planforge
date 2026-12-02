"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Compass,
  FileText,
  GitBranch,
  KeyRound,
  Layers,
  ListChecks,
  MessageSquare,
  RefreshCw,
  ShieldCheck
} from "lucide-react";
import type { StageKey, StudioTab } from "../types";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

export interface SpotlightTabItem {
  id: StudioTab;
  label: string;
  done: boolean;
  warn?: boolean;
  stage: StageKey;
}

const TAB_ICON: Record<StudioTab, typeof Compass> = {
  brief: Compass,
  prd: FileText,
  blueprint: Layers,
  roadmap: GitBranch,
  tasks: ListChecks,
  health: ShieldCheck,
  chat: MessageSquare
};

interface StudioSpotlightTabsProps {
  tabs: SpotlightTabItem[];
  activeTab: StudioTab;
  runningStage: StageKey | null;
  surfaceTone?: StudioSurfaceTone;
  activeTabModelId: string;
  actionDisabled: boolean;
  actionLabel: string;
  onSelectTab: (tab: StudioTab) => void;
  onOpenModelPicker: () => void;
  onRunStageAction: () => void;
}

/**
 * [C0] Spotlight Tabs — inspired by uberdesigner spotlight-tabs (Original & Ferro).
 * Features a sliding volumetric spotlight beam descending from above onto the active pill,
 * a razor-thin specular top highlight, crisp icons, live status dots, and paired quick controls.
 */
export const StudioSpotlightTabs = memo(function StudioSpotlightTabs({
  tabs,
  activeTab,
  runningStage,
  surfaceTone = "night",
  activeTabModelId,
  actionDisabled,
  actionLabel,
  onSelectTab,
  onOpenModelPicker,
  onRunStageAction
}: StudioSpotlightTabsProps) {
  const isDay = surfaceTone === "day";
  const isNight = surfaceTone === "night";

  const railRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false
  });

  const measureActive = useCallback(() => {
    const rail = railRef.current;
    const btn = btnRefs.current[activeTab];
    if (!rail || !btn) return;
    const nextLeft = btn.offsetLeft;
    const nextWidth = btn.offsetWidth;
    setIndicator((prev) =>
      prev.ready && prev.left === nextLeft && prev.width === nextWidth
        ? prev
        : { left: nextLeft, width: nextWidth, ready: true }
    );
  }, [activeTab]);

  useLayoutEffect(() => {
    measureActive();
  }, [measureActive, tabs]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const ro = new ResizeObserver(() => measureActive());
    ro.observe(rail);
    window.addEventListener("resize", measureActive, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measureActive);
    };
  }, [measureActive]);

  const dockCls = isDay
    ? "border-[#0f172a]/[0.09] bg-white shadow-[0_8px_24px_rgba(15,45,110,0.07)]"
    : isNight
      ? "border-white/[0.11] bg-[#0b0d13] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_12px_32px_rgba(0,0,0,0.55)]"
      : "border-white/[0.12] bg-[#0f182e] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_32px_rgba(4,10,26,0.45)]";

  const activePillCls = isDay
    ? "bg-gradient-to-r from-[#2563eb] via-[#2e6ef5] to-[#3b82f6] shadow-[0_6px_20px_rgba(37,99,235,0.34)]"
    : isNight
      ? "bg-white shadow-[0_6px_24px_rgba(255,255,255,0.28),0_0_16px_rgba(255,255,255,0.16)]"
      : "bg-white/16 ring-1 ring-white/25 shadow-[0_6px_20px_rgba(96,165,250,0.22)]";

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 pt-2">
      {/* Spotlight Capsule Tab Bar */}
      <div className="relative max-w-full">
        {/* Volumetric Spotlight Cone descending from above onto the active tab */}
        {indicator.ready && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-7 bottom-1 left-0 z-0 transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              transform: `translate3d(${indicator.left}px, 0, 0)`,
              width: `${indicator.width}px`
            }}
          >
            <div
              className={`h-full w-full ${
                isDay ? "pf-spotlight-cone-day opacity-80" : "pf-spotlight-cone-night opacity-95"
              }`}
            />
          </div>
        )}

        <div
          ref={railRef}
          role="tablist"
          aria-label="Tahap Plan Studio"
          className={`relative z-10 inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-full border p-1.5 ${dockCls}`}
        >
          {/* Specular Top Rim Highlight right under the Spotlight Beam */}
          {indicator.ready && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-px left-0 h-[1.5px] transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform: `translate3d(${indicator.left}px, 0, 0)`,
                width: `${indicator.width}px`
              }}
            >
              <span
                className={`block h-full w-full ${
                  isDay
                    ? "bg-gradient-to-r from-transparent via-[#2563eb]/80 to-transparent"
                    : "bg-gradient-to-r from-transparent via-white/95 to-transparent"
                }`}
              />
            </span>
          )}

          {/* Sliding Active Pill Backdrop */}
          {indicator.ready && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-1.5 top-1.5 left-0 rounded-full transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${activePillCls}`}
              style={{
                transform: `translate3d(${indicator.left}px, 0, 0)`,
                width: `${indicator.width}px`
              }}
            />
          )}

          {tabs.map((t) => {
            const Icon = TAB_ICON[t.id];
            const active = activeTab === t.id;
            const isSpin = runningStage === t.stage;

            const labelCls = active
              ? isDay
                ? "font-semibold text-white"
                : isNight
                  ? "font-semibold text-[#090b10]"
                  : "font-semibold text-white"
              : isDay
                ? "text-[#475569] hover:text-[#0f172a]"
                : isNight
                  ? "text-slate-400 hover:text-white"
                  : "text-[#9db0d1] hover:text-white";

            const dotCls = isSpin
              ? active && isNight
                ? "animate-ping bg-[#090b10]"
                : active && isDay
                  ? "animate-ping bg-white"
                  : "animate-ping bg-[var(--accent)]"
              : t.warn
                ? "bg-amber-400"
                : t.done
                  ? active && isDay
                    ? "bg-emerald-200"
                    : "bg-emerald-500"
                  : active
                    ? isNight
                      ? "bg-slate-400/70"
                      : "bg-white/45"
                    : isDay
                      ? "bg-slate-300"
                      : "bg-white/20";

            return (
              <button
                key={t.id}
                ref={(el) => {
                  btnRefs.current[t.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(t.id)}
                className={`relative z-10 inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-xs transition-colors duration-200 ${labelCls}`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{t.label}</span>
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotCls}`} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Per-Stage Quick Controls: Switch Model + Regenerate */}
      <div className={`inline-flex items-center gap-1 rounded-full border p-1 ${dockCls}`}>
        <button
          type="button"
          onClick={onOpenModelPicker}
          title="Ganti model AI untuk tahap ini"
          className={`inline-flex h-7 max-w-[200px] items-center gap-1.5 rounded-full px-3 font-mono text-[11px] transition ${
            isDay
              ? "bg-slate-100/90 text-[#334155] hover:bg-slate-200/80 hover:text-[#0f172a]"
              : "bg-white/[0.05] text-slate-300 hover:bg-white/[0.11] hover:text-white"
          }`}
        >
          <KeyRound
            className={`h-3 w-3 shrink-0 ${
              isDay ? "text-[#2563eb]" : isNight ? "text-slate-300" : "text-[var(--accent)]"
            }`}
          />
          <span className="truncate">{activeTabModelId || "Pilih model"}</span>
        </button>

        <button
          type="button"
          disabled={actionDisabled}
          onClick={onRunStageAction}
          className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition disabled:opacity-45 ${
            isDay
              ? "text-[#475569] hover:bg-slate-100 hover:text-[#0f172a]"
              : "text-slate-300 hover:bg-white/[0.10] hover:text-white"
          }`}
        >
          <RefreshCw className="h-3 w-3" />
          <span>{actionLabel}</span>
        </button>
      </div>
    </div>
  );
});
