"use client";

import {
  Check,
  Compass,
  FileText,
  GitBranch,
  KeyRound,
  ListChecks,
  Play,
  Search,
  Sparkles,
  X
} from "lucide-react";
import { formatModelName } from "@/lib/ai/providers";
import type { ActivePlanRecord, ByokConfig, StageKey } from "../types";
import type { StudioSurfaceTone } from "./WorkspaceHeader";

export interface CommandPaletteItem {
  label: string;
  tag: string;
  run: () => void;
}

const PIPELINE_STAGES: Array<{
  key: "clarify" | "prd" | "roadmap" | "tasks";
  label: string;
  icon: typeof Compass;
}> = [
  { key: "clarify", label: "Brief", icon: Compass },
  { key: "prd", label: "PRD", icon: FileText },
  { key: "roadmap", label: "Roadmap", icon: GitBranch },
  { key: "tasks", label: "Tasks", icon: ListChecks }
];

/**
 * [A3] Agent-Thinking Live Pipeline Card — inspired by uberdesigner agent-thinking.
 * Features a breathing milky-pearl orb surrounded by dual orbital rings, 4 tactile stage
 * pearl discs (Brief · PRD · Roadmap · Tasks), shimmering live step text, and elapsed telemetry.
 */
export function PipelineProgressCard({
  runningStage,
  runProgressMsg,
  runElapsedSec,
  byok,
  plan,
  surfaceTone = "night"
}: {
  runningStage: StageKey;
  runProgressMsg: string;
  runElapsedSec: number;
  byok: ByokConfig;
  plan: ActivePlanRecord;
  surfaceTone?: StudioSurfaceTone;
}) {
  const isDay = surfaceTone === "day";
  const isNight = surfaceTone === "night";

  const doneCount =
    (plan.brief ? 1 : 0) +
    (plan.prd ? 1 : 0) +
    (plan.roadmap ? 1 : 0) +
    (plan.tasks?.tasks.length ? 1 : 0);
  const activeIdx = PIPELINE_STAGES.findIndex((s) => s.key === runningStage);
  const progressPct = Math.max(
    14,
    Math.min(96, Math.round(((Math.max(doneCount, activeIdx >= 0 ? activeIdx : 0) + 0.45) / 4) * 100))
  );

  const cardCls = isDay
    ? "pf-kiln-card-day text-[#0f172a]"
    : isNight
      ? "pf-composer-aurora text-white"
      : "glass-panel border-[var(--accent-border)] bg-[#0f172c]/92 text-white";

  return (
    <section
      aria-label="Status pipeline AI berjalan"
      className={`relative mb-5 overflow-hidden rounded-[22px] px-5 py-4 transition-colors duration-500 ${cardCls}`}
    >
      {/* Subtle internal dot-matrix & top atmospheric wash (Agent-Thinking signature) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isDay
            ? "radial-gradient(ellipse 46% 85% at 14% 50%, rgba(59, 130, 246, 0.09), transparent 72%)"
            : "radial-gradient(ellipse 46% 85% at 14% 50%, rgba(255, 255, 255, 0.08), transparent 72%)"
        }}
      />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        {/* Left: Milky Pearl Thinking Orb + Dual Orbit Rings + Shimmering Step Status */}
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="relative grid h-12 w-12 shrink-0 place-items-center" aria-hidden="true">
            {/* Outer delicate orbital ring */}
            <span
              className={`pf-orbit-spin absolute inset-0 rounded-full border ${
                isDay ? "border-[#2563eb]/22" : "border-white/16"
              }`}
            >
              <span
                className={`absolute -top-0.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${
                  isDay
                    ? "bg-[#2563eb] shadow-[0_0_8px_rgba(37,99,235,0.65)]"
                    : "bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)]"
                }`}
              />
            </span>
            {/* Inner tilted reverse orbital ring */}
            <span
              className={`pf-orbit-spin-rev absolute inset-1.5 rounded-full border border-dashed ${
                isDay ? "border-sky-400/40" : "border-slate-300/25"
              }`}
            />
            {/* Milky Pearl Core Orb */}
            <span
              className={`relative h-7 w-7 rounded-full ${
                isDay ? "pf-pearl-orb-day" : "pf-pearl-orb-night"
              }`}
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <strong
                className={`truncate text-[13.5px] font-semibold tracking-tight ${
                  isDay ? "pf-text-shimmer-day" : "pf-text-shimmer-night"
                }`}
              >
                {runProgressMsg || "Sedang merancang arsitektur proyek..."}
              </strong>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  isDay
                    ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                    : "border-white/16 bg-white/10 text-white"
                }`}
              >
                {runningStage}
              </span>
            </div>

            <div
              className={`mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] ${
                isDay ? "text-[#64748b]" : "text-slate-400"
              }`}
            >
              <span>
                Model:{" "}
                <strong className={isDay ? "text-[#0f172a]" : "text-slate-200"}>
                  {byok.provider === "demo"
                    ? "DEMO ENGINE V2"
                    : formatModelName(byok.stageModels[runningStage] || "")}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {String(Math.floor(runElapsedSec / 60)).padStart(2, "0")}:
                {String(runElapsedSec % 60).padStart(2, "0")}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{doneCount}/4 tahap selesai</span>
            </div>
          </div>
        </div>

        {/* Right: 4 Tactile Pearl Stage Discs (Brief · PRD · Roadmap · Tasks) */}
        <div className="hidden items-center gap-1.5 sm:flex" aria-label="Tahapan pipeline">
          {PIPELINE_STAGES.map((st, idx) => {
            const Icon = st.icon;
            const isNow = runningStage === st.key;
            const isDone =
              (st.key === "clarify" && Boolean(plan.brief)) ||
              (st.key === "prd" && Boolean(plan.prd)) ||
              (st.key === "roadmap" && Boolean(plan.roadmap)) ||
              (st.key === "tasks" && Boolean(plan.tasks?.tasks.length));

            const discCls = isNow
              ? isDay
                ? "border-[#2563eb] bg-[#2563eb] text-white shadow-[0_6px_18px_rgba(37,99,235,0.34)]"
                : "border-white bg-white text-[#090b10] shadow-[0_0_20px_rgba(255,255,255,0.35)]"
              : isDone
                ? isDay
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                : isDay
                  ? "border-slate-200 bg-slate-50 text-slate-400"
                  : "border-white/10 bg-white/[0.04] text-slate-500";

            return (
              <div key={st.key} className="flex items-center gap-1.5">
                <div
                  className={`relative inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all duration-300 ${discCls}`}
                >
                  {isNow && (
                    <span
                      aria-hidden="true"
                      className={`pf-pulse-ring pointer-events-none absolute -inset-0.5 rounded-full border ${
                        isDay ? "border-[#2563eb]/55" : "border-white/50"
                      }`}
                    />
                  )}
                  {isDone && !isNow ? (
                    <Check className="h-3 w-3 shrink-0" />
                  ) : (
                    <Icon className="h-3 w-3 shrink-0" />
                  )}
                  <span>{st.label}</span>
                </div>
                {idx < PIPELINE_STAGES.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`h-px w-3 ${
                      isDone
                        ? isDay
                          ? "bg-emerald-300"
                          : "bg-emerald-400/40"
                        : isDay
                          ? "bg-slate-200"
                          : "bg-white/12"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Precision Shimmer Progress Rail */}
      <div
        className={`relative z-10 mt-3.5 h-1 w-full overflow-hidden rounded-full ${
          isDay ? "bg-slate-200/80" : "bg-white/[0.08]"
        }`}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${
            isDay
              ? "bg-gradient-to-r from-[#2563eb] via-[#38bdf8] to-[#2563eb]"
              : "bg-gradient-to-r from-slate-400 via-white to-slate-300"
          }`}
          style={{ width: `${progressPct}%` }}
        />
        <div className="pf-shimmer-bar absolute inset-y-0 left-0 w-1/3 rounded-full opacity-75" />
      </div>
    </section>
  );
}

export function CommandPaletteModal({
  open,
  query,
  items,
  onQueryChange,
  onClose
}: {
  open: boolean;
  query: string;
  items: CommandPaletteItem[];
  onQueryChange: (q: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="glass-strong w-full max-w-lg overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3 text-[#6e7285]">
          <Search className="h-4 w-4" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Cari sesi proyek, menu, atau aksi..."
            className="flex-1 border-0 bg-transparent text-sm text-white outline-none"
          />
          <kbd className="font-mono text-[10.5px]">ESC</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5">
          {items.map((it) => (
            <button
              key={`${it.tag}:${it.label}`}
              type="button"
              onClick={() => {
                onClose();
                it.run();
              }}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs text-[#a5a8b8] transition hover:bg-white/8 hover:text-white"
            >
              <span>{it.label}</span>
              <span className="font-mono text-[10.5px] text-[#6e7285]">{it.tag}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function GuideDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Panduan Cepat PlanForge v2"
        className="glass-strong flex h-full w-[min(380px,92vw)] flex-col gap-3 overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Alur Cepat PlanForge v2</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="rounded-lg p-1.5 text-[#a5a8b8] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs text-[#a5a8b8]">
          <span className="mb-1.5 inline-block rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--accent)]">
            1. Ide &amp; Jalur Model
          </span>
          <p>
            Tulis ide di New Plan, pilih Domain Pack &amp; Starter Blueprint (opsional), lalu pilih jalur{" "}
            <strong className="text-white">Web Chat Gratis</strong> atau{" "}
            <strong className="text-white">BYOK API Key</strong> (0 CORS lewat Backend Proxy).
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs text-[#a5a8b8]">
          <span className="mb-1.5 inline-block rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--accent)]">
            2. Discovery &amp; Plan Studio
          </span>
          <p>
            Jawab 5 pertanyaan singkat, lalu tinjau Brief, PRD + API Contract, Roadmap, Tasks, dan Smart Health v2.
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs text-[#a5a8b8]">
          <span className="mb-1.5 inline-block rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--accent)]">
            3. Connect MCP &amp; Multi-Session
          </span>
          <p>
            Setiap proyek terisolasi per akun atau sesi browser di database SQLite/LibSQL. Hubungkan ke IDE agent via
            Connect Hub dan pantau progres langsung di Execution Monitor.
          </p>
        </div>
      </div>
    </div>
  );
}

export function EmptyStageView({
  label,
  desc,
  surfaceTone = "night",
  onRun,
  onPickModel
}: {
  label: string;
  desc: string;
  surfaceTone?: StudioSurfaceTone;
  onRun: () => void;
  onPickModel: () => void;
}) {
  const isDay = surfaceTone === "day";
  const isNight = surfaceTone === "night";
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-12 text-center">
      <div
        className={`mb-3.5 grid h-12 w-12 place-items-center rounded-2xl border ${
          isDay
            ? "border-blue-200 bg-blue-50 text-[#2563eb]"
            : isNight
              ? "border-white/15 bg-white/[0.06] text-white"
              : "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
        }`}
      >
        <Sparkles className="h-5 w-5" />
      </div>
      <h2 className={`font-display text-base font-bold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
        {label}
      </h2>
      <p className={`mt-1.5 text-xs leading-relaxed ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
        {desc}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onRun}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
            isDay
              ? "bg-[#0f172a] text-white shadow-sm hover:bg-[#1e293b]"
              : "bg-white text-[#090b10] shadow-[0_6px_20px_rgba(255,255,255,0.14)] hover:bg-slate-100"
          }`}
        >
          <Play className="h-3.5 w-3.5" />
          <span>Mulai bangun rencana</span>
        </button>
        <button
          type="button"
          onClick={onPickModel}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition ${
            isDay
              ? "border-slate-200 bg-white text-[#334155] hover:bg-slate-50 hover:text-[#0f172a]"
              : "border-white/14 bg-white/[0.06] text-slate-200 hover:bg-white/12 hover:text-white"
          }`}
        >
          <KeyRound className="h-3.5 w-3.5" />
          <span>Atur model tahap ini</span>
        </button>
      </div>
    </div>
  );
}
