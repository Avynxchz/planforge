"use client";

import { memo } from "react";
import { ArrowRight, Check, Download, FileText, HelpCircle, Moon, PanelLeftOpen, Play, Square, Sun } from "lucide-react";
import type { BriefDoc, PlanStageKey } from "@/lib/plan-engine/schema";
import type { PlanForgeTheme } from "@/lib/theme-context";
import type { ActivePlanRecord, ByokConfig, NavSection, StageKey } from "../types";
import {
  getDiscoveryQuestionCount,
  getNextMissingStage,
  hasUnansweredDiscovery
} from "./workspace-helpers";

export const FloatingTopControls = memo(function FloatingTopControls({
  sideCollapsed = false,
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
    ? "border-[#0f172a]/[0.09] bg-white/92 text-[#0f172a] shadow-[0_4px_14px_rgba(18,56,128,0.10)] hover:bg-white"
    : isNight
      ? "border-white/14 bg-[#101219]/92 text-slate-200 shadow-[0_6px_18px_rgba(0,0,0,0.45)] hover:border-white/28 hover:bg-[#171a24] hover:text-white"
      : "border-white/14 bg-[#0f182e]/92 text-[#b8c7e0] hover:border-white/25 hover:text-white";

  return (
    <header className="pointer-events-none absolute inset-x-4 top-3.5 z-20 flex items-center justify-between">
      <button
        type="button"
        onClick={onOpenSidebar}
        aria-label="Buka sidebar"
        className={`pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
          sideCollapsed ? "" : "lg:hidden"
        } ${btnCls}`}
      >
        <PanelLeftOpen className="h-3.5 w-3.5" />
        <span>Menu</span>
      </button>

      <div className="pointer-events-auto ml-auto flex items-center gap-2">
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
});

export type StudioSurfaceTone = "day" | "night";

export const WorkspaceHeader = memo(function WorkspaceHeader({
  nav,
  plan,
  byok,
  surfaceTone = "night",
  runningStage,
  pendingDiscovery,
  onStop,
  onNavigate,
  onOpenConnect,
  onOpenDiscovery,
  onRunNextStage,
  onDownloadMd,
  onDownloadZip,
  downloadingZip = false
}: {
  nav: NavSection;
  plan: ActivePlanRecord;
  byok: ByokConfig;
  surfaceTone?: StudioSurfaceTone;
  runningStage: StageKey | null;
  pendingDiscovery: BriefDoc | null;
  onStop: () => void;
  onNavigate?: (dest: NavSection) => void;
  onOpenConnect: () => void;
  onOpenDiscovery: (brief: BriefDoc) => void;
  onRunNextStage: (nextStage: PlanStageKey) => void;
  onDownloadMd?: () => void;
  onDownloadZip?: () => void;
  downloadingZip?: boolean;
}) {
  const isDay = surfaceTone === "day";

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
    : "inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-[#090b10] shadow-[0_6px_22px_rgba(255,255,255,0.16)] transition hover:-translate-y-0.5 hover:bg-slate-100";

  const tasksTotal = plan.tasks?.tasks.length || 0;
  const tasksDone = (plan.tasks?.tasks || []).filter((t) => t.status === "selesai").length;
  const hasConnectedFolder = Boolean(plan.connectMeta?.projectDir);
  const flowSteps: Array<{ key: NavSection; num: string; label: string; done: boolean }> = [
    { key: "studio", num: "1", label: "Rencana", done: Boolean(plan.prd && tasksTotal > 0) },
    { key: "gates", num: "2", label: "Aturan & Kualitas", done: Boolean(plan.gates) && tasksTotal > 0 },
    { key: "connect", num: "3", label: "Pasang ke Folder", done: hasConnectedFolder },
    { key: "monitor", num: "4", label: "Pantau / Pindah Agen", done: tasksTotal > 0 && tasksDone === tasksTotal }
  ];

  return (
    <div className="mb-5 space-y-3">
      {onNavigate && nav !== "templates" && (
        <nav
          aria-label="Alur kerja PlanForge"
          className="flex flex-wrap items-center gap-1.5"
        >
          {flowSteps.map((step, idx) => {
            const active = nav === step.key;
            return (
              <div key={step.key} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigate(step.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? isDay
                        ? "border-[#0f172a] bg-[#0f172a] font-semibold text-white"
                        : "border-white bg-white font-semibold text-[#090b10]"
                      : step.done
                        ? isDay
                          ? "border-emerald-200 bg-white text-slate-800 hover:border-emerald-400"
                          : "border-emerald-400/35 bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]"
                        : isDay
                          ? "border-[#0f172a]/10 bg-white/80 text-[#475569] hover:border-[#0f172a]/25 hover:text-[#0f172a]"
                          : "border-white/12 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9.5px] font-bold ${
                      step.done && !active
                        ? "bg-[#16a34a] text-white"
                        : active
                          ? isDay
                            ? "bg-white/20 text-white"
                            : "bg-[#090b10]/12 text-[#090b10]"
                          : isDay
                            ? "bg-[#f1f5f9] text-[#334155]"
                            : "bg-white/10 text-slate-300"
                    }`}
                  >
                    {step.done && !active ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : step.num}
                  </span>
                  <span>{step.label}</span>
                </button>
                {idx < flowSteps.length - 1 && (
                  <ArrowRight
                    className={`h-3 w-3 shrink-0 ${
                      isDay ? "text-[#94a3b8]" : "text-slate-600"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </nav>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 flex-1">
        <p
          className={`font-mono text-[11px] font-medium uppercase tracking-[0.14em] ${
            isDay ? "text-slate-700" : "text-slate-400"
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
            isDay ? "text-[#475569]" : "text-slate-400"
          }`}
        >
          {plan.prd?.one_liner || plan.brief?.one_liner || plan.idea || "Belum ada ide aktif"}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!runningStage &&
          nav === "studio" &&
          Boolean(plan.brief || plan.prd || plan.roadmap || tasksTotal > 0) && (
            <>
              {onDownloadMd && (
                <button
                  type="button"
                  onClick={onDownloadMd}
                  title="Unduh seluruh planning yang sudah jadi ke 1 file Markdown (.md)"
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
                    isDay
                      ? "border-[#0f172a]/[0.12] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                      : "border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/12"
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Unduh .md</span>
                </button>
              )}
              {onDownloadZip && (
                <button
                  type="button"
                  disabled={downloadingZip}
                  onClick={onDownloadZip}
                  title="Unduh bundel portabel (.zip) berisi Markdown, .planforge/, worker.mjs, & config MCP proyek"
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition disabled:opacity-50 ${
                    isDay
                      ? "border-[#0f172a]/[0.12] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                      : "border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/12"
                  }`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{downloadingZip ? "Mengemas..." : "Unduh .zip"}</span>
                </button>
              )}
            </>
          )}
        {runningStage ? (
          <button
            type="button"
            onClick={onStop}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
              isDay
                ? "border-rose-300 bg-rose-50 text-slate-700 hover:bg-rose-100"
                : "border-rose-400/35 bg-rose-500/15 text-slate-300 hover:bg-rose-500/25"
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
                blueprint: "Lanjutkan ke Blueprint & SOP",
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
    </div>
  );
});
