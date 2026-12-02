"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Compass,
  FileText,
  GitBranch,
  Layers,
  ListChecks,
  ShieldCheck,
  Sparkles,
  Wrench
} from "lucide-react";
import { formatModelName } from "@/lib/ai/providers";
import type { ActivePlanRecord, ByokConfig, StageKey } from "../types";
import { hasBlueprintSop } from "./workspace-helpers";
import type { StudioSurfaceTone } from "./WorkspaceHeader";

/**
 * 5x7 Dot-Matrix LED glyph bitmap (0-9) inspired by uberdesigner/agent-thinking.
 * Pure static SVG circles — zero webfont cost, crisp at any DPI.
 */
const DOT_DIGITS: Record<string, readonly string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["01110", "10001", "00001", "00110", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"]
};

const DotMatrixNumber = memo(function DotMatrixNumber({
  value,
  isDay
}: {
  value: number;
  isDay: boolean;
}) {
  const digits = String(Math.min(999, Math.max(0, Math.floor(value))))
    .padStart(2, "0")
    .split("");
  const cell = 5;
  const digitW = 5 * cell;
  const gap = 6;
  const totalW = digits.length * digitW + (digits.length - 1) * gap;
  const totalH = 7 * cell;

  return (
    <svg
      width={totalW}
      height={totalH}
      viewBox={`0 0 ${totalW} ${totalH}`}
      aria-hidden="true"
      className="block shrink-0"
    >
      {digits.map((ch, dIdx) => {
        const rows = DOT_DIGITS[ch] || DOT_DIGITS["0"];
        const ox = dIdx * (digitW + gap);
        return rows.map((row, rIdx) =>
          row.split("").map((bit, cIdx) => (
            <circle
              key={`${dIdx}-${rIdx}-${cIdx}`}
              cx={ox + cIdx * cell + cell / 2}
              cy={rIdx * cell + cell / 2}
              r={bit === "1" ? 1.75 : 1.05}
              fill={
                bit === "1"
                  ? isDay
                    ? "#0f172a"
                    : "#f8fafc"
                  : isDay
                    ? "rgba(15,23,42,0.09)"
                    : "rgba(255,255,255,0.08)"
              }
            />
          ))
        );
      })}
    </svg>
  );
});

interface PipelineTimelineStep {
  key: "clarify" | "prd" | "blueprint" | "roadmap" | "tasks";
  title: string;
  activeSubtitle: string;
  icon: typeof Compass;
}

const PIPELINE_STEPS: readonly PipelineTimelineStep[] = [
  {
    key: "clarify",
    title: "Membaca Ide & Brief",
    activeSubtitle: "Evaluasi 5 poros, tujuan, & discovery",
    icon: Compass
  },
  {
    key: "prd",
    title: "Merancang PRD & Design Direction",
    activeSubtitle: "Menyusun fitur, alur, & acceptance criteria",
    icon: FileText
  },
  {
    key: "blueprint",
    title: "Blueprint Teknis & 7 Pilar SOP",
    activeSubtitle: "Mengunci gembok data, state machine & matriks konflik",
    icon: Layers
  },
  {
    key: "roadmap",
    title: "Memetakan Roadmap",
    activeSubtitle: "Menyusun urutan Contract-First Vertical Slice",
    icon: GitBranch
  },
  {
    key: "tasks",
    title: "Menyusun Resep Task Eksekusi",
    activeSubtitle: "Membuat resep bedah 4-8 kalimat & gerbang mutu",
    icon: ListChecks
  }
];

const ORBIT_DISCS = [
  { key: "clarify" as const, label: "Brief", icon: Compass },
  { key: "prd" as const, label: "PRD", icon: FileText },
  { key: "blueprint" as const, label: "Blueprint", icon: Layers },
  { key: "roadmap" as const, label: "Roadmap", icon: GitBranch },
  { key: "tasks" as const, label: "Tasks", icon: ListChecks }
] as const;

const RADIAL_PARTICLES = [
  { cx: 92, cy: 36, r: 1.2, o: 0.45 },
  { cx: 148, cy: 26, r: 1.0, o: 0.35 },
  { cx: 194, cy: 48, r: 1.4, o: 0.5 },
  { cx: 214, cy: 96, r: 1.1, o: 0.4 },
  { cx: 186, cy: 132, r: 1.3, o: 0.45 },
  { cx: 122, cy: 144, r: 1.0, o: 0.35 },
  { cx: 64, cy: 128, r: 1.2, o: 0.42 },
  { cx: 48, cy: 78, r: 1.4, o: 0.48 },
  { cx: 74, cy: 48, r: 0.9, o: 0.3 },
  { cx: 168, cy: 38, r: 0.9, o: 0.32 },
  { cx: 204, cy: 72, r: 1.0, o: 0.38 },
  { cx: 56, cy: 104, r: 1.0, o: 0.34 }
] as const;

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function formatDurationShort(ms: number): string {
  const sec = Math.max(0.1, ms / 1000);
  return `${sec < 10 ? sec.toFixed(1) : Math.round(sec)}s`;
}

/**
 * Combined 60 FPS Agent Thinking Stage fusing:
 * - Left column (uberdesigner/carrowin/ferro): 1px vertical rail timeline with active spinner,
 *   solid monochrome completion checkmarks, per-stage elapsed durations, and real artifact chips.
 * - Right column (uberdesigner/agent-thinking + ferro Agent Core): brushed monochrome core bay
 *   with SVG dot-matrix counter, glowing Milky Pearl 3D orb, 4 GPU-composited elliptical orbiting
 *   pearl icon discs (0 React re-renders per frame via direct rAF transform refs), shimmering
 *   live status label, and 3-column real telemetry strip.
 *
 * Self-contained timer: ticking elapsed seconds NEVER re-renders WorkspaceShell!
 * Unmounts cleanly with 0 timers / 0 rAF loops when runningStage is null.
 */
export const AgentThinkingStage = memo(function AgentThinkingStage({
  runningStage,
  runProgressMsg,
  byok,
  plan,
  surfaceTone = "night"
}: {
  runningStage: StageKey;
  runProgressMsg: string;
  byok: ByokConfig;
  plan: ActivePlanRecord;
  surfaceTone?: StudioSurfaceTone;
}) {
  const isDay = surfaceTone === "day";
  const isAudit = runningStage === "audit";

  // Self-contained elapsed timer so WorkspaceShell never re-renders every second.
  const runStartRef = useRef<number>(Date.now());
  const stageStartRef = useRef<{ stage: StageKey; at: number }>({
    stage: runningStage,
    at: Date.now()
  });
  const [elapsedSec, setElapsedSec] = useState(0);
  const [stageElapsedMs, setStageElapsedMs] = useState(0);
  const [stageDurations, setStageDurations] = useState<Partial<Record<StageKey, number>>>({});

  // Record finished duration whenever runningStage advances to a new stage.
  useEffect(() => {
    const now = Date.now();
    if (stageStartRef.current.stage !== runningStage) {
      const prevStage = stageStartRef.current.stage;
      const dur = Math.max(200, now - stageStartRef.current.at);
      setStageDurations((prev) => ({ ...prev, [prevStage]: dur }));
      stageStartRef.current = { stage: runningStage, at: now };
      setStageElapsedMs(0);
    }
  }, [runningStage]);

  useEffect(() => {
    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const now = Date.now();
      setElapsedSec(Math.floor((now - runStartRef.current) / 1000));
      setStageElapsedMs(Math.max(0, now - stageStartRef.current.at));
    };
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // Direct DOM refs for 60 FPS GPU-composited elliptical 3D orbit (zero React state per frame).
  const discRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null, null]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const rx = 86;
    const ry = 31;
    const discCount = ORBIT_DISCS.length;

    const placeDiscs = (angleBase: number) => {
      for (let i = 0; i < discCount; i++) {
        const el = discRefs.current[i];
        if (!el) continue;
        const theta = angleBase + i * ((Math.PI * 2) / discCount);
        const x = Math.cos(theta) * rx;
        const y = Math.sin(theta) * ry;
        const depth = (Math.sin(theta) + 1) / 2; // 0 = far back, 1 = front
        const scale = 0.72 + depth * 0.34;
        const opacity = 0.42 + depth * 0.58;
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = Math.sin(theta) >= 0 ? "30" : "10";
      }
    };

    if (reduced) {
      placeDiscs(0.45);
      return;
    }

    let rafId = 0;
    let angle = 0.35;
    let lastTs = performance.now();

    const loop = (ts: number) => {
      if (!document.hidden) {
        const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
        angle = (angle + dt * 0.92) % (Math.PI * 2);
        placeDiscs(angle);
      }
      lastTs = ts;
      rafId = window.requestAnimationFrame(loop);
    };

    placeDiscs(angle);
    rafId = window.requestAnimationFrame(loop);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const doneFlags = useMemo(
    () => ({
      clarify: Boolean(plan.brief),
      prd: Boolean(plan.prd),
      blueprint: hasBlueprintSop(plan.prd),
      roadmap: Boolean(plan.roadmap),
      tasks: Boolean(plan.tasks?.tasks.length)
    }),
    [plan.brief, plan.prd, plan.roadmap, plan.tasks]
  );

  const doneCount =
    (doneFlags.clarify ? 1 : 0) +
    (doneFlags.prd ? 1 : 0) +
    (doneFlags.blueprint ? 1 : 0) +
    (doneFlags.roadmap ? 1 : 0) +
    (doneFlags.tasks ? 1 : 0);

  const featureCount = plan.prd?.features?.length || 0;
  const milestoneCount = plan.roadmap?.milestones?.length || 0;
  const taskCount = plan.tasks?.tasks?.length || 0;
  const artifactTotal =
    (plan.brief ? 1 : 0) + featureCount + milestoneCount + taskCount;

  const activeModelLabel =
    byok.provider === "demo"
      ? "DEMO V3"
      : formatModelName(byok.stageModels[runningStage] || byok.stageModels.prd || "") || "BYOK";

  const activeStepIdx = PIPELINE_STEPS.findIndex((s) => s.key === runningStage);
  const ideaSnippet = (plan.idea || plan.title || "Merancang arsitektur proyek PlanForge").trim();

  const getStageChips = (key: PipelineTimelineStep["key"]): string[] => {
    if (key === "clarify") {
      const chips: string[] = [];
      if (plan.domainPack && plan.domainPack !== "auto") chips.push(plan.domainPack);
      if (plan.targetAgent) chips.push(plan.targetAgent);
      if (plan.language) chips.push(plan.language === "Bahasa Indonesia" ? "ID" : plan.language);
      if (plan.brief?.first_win) chips.push("Brief siap");
      return chips.slice(0, 4);
    }
    if (key === "prd") {
      const chips: string[] = [];
      if (featureCount > 0) chips.push(`${featureCount} fitur`);
      if (plan.prd?.storage_mode) chips.push(plan.prd.storage_mode);
      if (plan.starterId) chips.push(plan.starterId);
      return chips.slice(0, 3);
    }
    if (key === "blueprint") {
      const chips: string[] = [];
      if (plan.prd?.blueprint_sop) {
        const pillars = Object.values(plan.prd.blueprint_sop).filter((v) => Boolean(v && v.trim())).length;
        if (pillars > 0) chips.push(`${pillars}/7 pilar SOP`);
      }
      if (plan.prd?.data_schema?.length) chips.push(`${plan.prd.data_schema.length} tabel`);
      if (plan.prd?.api_contracts?.length) chips.push(`${plan.prd.api_contracts.length} API`);
      return chips.slice(0, 3);
    }
    if (key === "roadmap") {
      const chips: string[] = [];
      if (milestoneCount > 0) chips.push(`${milestoneCount} milestone`);
      if (plan.roadmap?.release_plan?.length) {
        chips.push(`${plan.roadmap.release_plan.length} rilis`);
      } else if (plan.roadmap?.sequencing_notes?.length) {
        chips.push("urutan siap");
      }
      return chips.slice(0, 3);
    }
    const chips: string[] = [];
    if (taskCount > 0) chips.push(`${taskCount} task`);
    if (plan.health?.score !== undefined) chips.push(`Health ${plan.health.score}`);
    return chips.slice(0, 3);
  };

  return (
    <section
      aria-label="Status pipeline AI berjalan"
      data-testid="agent-thinking-stage"
      className={`relative mb-5 overflow-hidden rounded-[22px] border transition-colors duration-300 ${
        isDay
          ? "border-[#0f172a]/[0.09] bg-white text-[#0f172a] shadow-[0_14px_38px_rgba(15,45,110,0.07)]"
          : "border-white/[0.09] bg-[#0b0d13] text-white shadow-[0_20px_54px_rgba(0,0,0,0.58)]"
      }`}
    >
      {/* Top Ferro Chrome Strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 sm:px-5 ${
          isDay ? "border-[#0f172a]/[0.07] bg-[#f8fafc]" : "border-white/[0.07] bg-[#0f121a]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${
              isDay
                ? "border-[#0f172a]/15 bg-[#0f172a] text-white"
                : "border-white/20 bg-white text-[#090b10]"
            }`}
          >
            {isAudit ? <Wrench className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
          </span>
          <span className="text-[12.5px] font-semibold tracking-tight">PlanForge Agent</span>
          <span
            className={`font-mono text-[11px] ${
              isDay ? "text-[#64748b]" : "text-slate-400"
            }`}
          >
            {isAudit ? "auto-repair" : `stage ${Math.max(1, activeStepIdx + 1)}/5`}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              isDay
                ? "border-[#0f172a]/15 bg-white text-[#0f172a]"
                : "border-white/15 bg-white/[0.07] text-white"
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                isDay ? "bg-[#0f172a]" : "bg-white"
              } pf-agent-dot-pulse`}
            />
            <span>Berjalan</span>
          </span>
          <span
            className={`font-mono text-[11.5px] font-semibold tabular-nums ${
              isDay ? "text-[#334155]" : "text-slate-300"
            }`}
          >
            {formatClock(elapsedSec)}
          </span>
        </div>
      </div>

      {/* Prompt Bar (ferro top request pill) */}
      <div className="px-4 pt-3.5 sm:px-5">
        <div
          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-[12px] ${
            isDay
              ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#334155]"
              : "border-white/[0.08] bg-white/[0.03] text-slate-300"
          }`}
        >
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
              isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
            }`}
          >
            Ide
          </span>
          <p className="min-w-0 flex-1 truncate font-medium">{ideaSnippet}</p>
        </div>
      </div>

      {/* Main Split Stage: Left Ferro Vertical Rail Timeline | Right Agent Core Pearl Orbit */}
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(290px,0.85fr)]">
        {/* LEFT: 1px Vertical Rail Timeline */}
        <div className="flex flex-col justify-center">
          {isAudit ? (
            <div className="relative pl-8">
              <span
                aria-hidden="true"
                className={`absolute left-[10px] top-6 bottom-2 w-px ${
                  isDay ? "bg-[#0f172a]/12" : "bg-white/12"
                }`}
              />
              <div className="relative pb-4">
                <span
                  aria-hidden="true"
                  className={`absolute -left-8 top-0.5 grid h-[21px] w-[21px] place-items-center rounded-full border-2 ${
                    isDay
                      ? "border-[#0f172a]/15 border-t-[#0f172a]"
                      : "border-white/20 border-t-white"
                  } pf-orbit-spin`}
                />
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-semibold">
                    Audit &amp; Auto-Repair Dokumen
                  </span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    {formatDurationShort(stageElapsedMs || 1000)}
                  </span>
                </div>
                <p
                  className={`mt-1 text-[12px] ${
                    isDay ? "text-[#475569]" : "text-slate-400"
                  }`}
                >
                  {runProgressMsg || "Memperbaiki blocker dan menyinkronkan PRD, Roadmap, serta Tasks..."}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {[
                    "Anti-CJK Filter",
                    "Cherry-Pick Patch",
                    plan.health ? `Skor Awal ${plan.health.score}` : "Smart Health v2"
                  ].map((chip) => (
                    <span
                      key={chip}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        isDay
                          ? "border-[#0f172a]/10 bg-[#f8fafc] text-[#334155]"
                          : "border-white/10 bg-white/[0.04] text-slate-300"
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3 shrink-0" />
                      <span>{chip}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <ol className="relative space-y-3.5 pl-8">
              <span
                aria-hidden="true"
                className={`absolute left-[10px] top-3 bottom-3 w-px ${
                  isDay ? "bg-[#0f172a]/12" : "bg-white/12"
                }`}
              />
              {PIPELINE_STEPS.map((step, idx) => {
                const isActive = runningStage === step.key;
                const isDone =
                  !isActive &&
                  (doneFlags[step.key] || (activeStepIdx > idx && activeStepIdx >= 0));
                const recordedDur = stageDurations[step.key];
                const chips = getStageChips(step.key);

                return (
                  <li key={step.key} className="relative">
                    {/* Rail Node */}
                    {isDone ? (
                      <span
                        aria-hidden="true"
                        className={`absolute -left-8 top-0.5 grid h-[21px] w-[21px] place-items-center rounded-full ${
                          isDay
                            ? "bg-[#0f172a] text-white"
                            : "bg-white text-[#090b10]"
                        }`}
                      >
                        <Check className="h-3 w-3 stroke-[2.6]" />
                      </span>
                    ) : isActive ? (
                      <span
                        aria-hidden="true"
                        className={`absolute -left-8 top-0.5 grid h-[21px] w-[21px] place-items-center rounded-full ${
                          isDay ? "bg-white" : "bg-[#0b0d13]"
                        }`}
                      >
                        <span
                          className={`block h-[19px] w-[19px] rounded-full border-2 ${
                            isDay
                              ? "border-[#0f172a]/15 border-t-[#0f172a]"
                              : "border-white/18 border-t-white"
                          } pf-orbit-spin`}
                        />
                      </span>
                    ) : (
                      <span
                        aria-hidden="true"
                        className={`absolute -left-8 top-0.5 block h-[21px] w-[21px] rounded-full border ${
                          isDay
                            ? "border-[#0f172a]/18 bg-white"
                            : "border-white/15 bg-[#0b0d13]"
                        }`}
                      />
                    )}

                    {/* Row Content */}
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`truncate text-[13px] font-semibold tracking-tight ${
                              isActive
                                ? isDay
                                  ? "text-[#0f172a]"
                                  : "text-white"
                                : isDone
                                  ? isDay
                                    ? "text-[#1e293b]"
                                    : "text-slate-200"
                                  : isDay
                                    ? "text-[#94a3b8]"
                                    : "text-slate-500"
                            }`}
                          >
                            {step.title}
                          </span>
                          {isActive && (
                            <span
                              className={`font-mono text-[10.5px] tabular-nums ${
                                isDay ? "text-[#475569]" : "text-slate-400"
                              }`}
                            >
                              {formatDurationShort(stageElapsedMs || 1000)}
                            </span>
                          )}
                          {isDone && recordedDur && (
                            <span
                              className={`font-mono text-[10.5px] tabular-nums ${
                                isDay ? "text-[#64748b]" : "text-slate-500"
                              }`}
                            >
                              {formatDurationShort(recordedDur)}
                            </span>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
                            isActive
                              ? isDay
                                ? "border-[#0f172a]/20 bg-[#0f172a] text-white"
                                : "border-white/25 bg-white text-[#090b10]"
                              : isDone
                                ? isDay
                                  ? "border-[#0f172a]/10 bg-[#f1f5f9] text-[#334155]"
                                  : "border-white/10 bg-white/[0.06] text-slate-300"
                                : isDay
                                  ? "border-[#0f172a]/[0.07] bg-transparent text-[#94a3b8]"
                                  : "border-white/[0.07] bg-transparent text-slate-500"
                          }`}
                        >
                          {isDone ? "Selesai" : isActive ? "Aktif" : `0${idx + 1}`}
                        </span>
                      </div>

                      {isActive && (
                        <p
                          className={`mt-0.5 truncate text-[11.5px] ${
                            isDay ? "text-[#475569]" : "text-slate-400"
                          }`}
                        >
                          {runProgressMsg || step.activeSubtitle}
                        </p>
                      )}

                      {(isActive || isDone) && chips.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {chips.map((chip) => (
                            <span
                              key={chip}
                              className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] ${
                                isDay
                                  ? "border-[#0f172a]/10 bg-[#f8fafc] text-[#334155]"
                                  : "border-white/10 bg-white/[0.04] text-slate-300"
                              }`}
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* RIGHT: Brushed Monochrome Agent Core + Milky Pearl 3D Orbit + Telemetry */}
        <div className="flex flex-col gap-2.5">
          <div
            className={`relative flex min-h-[212px] flex-col justify-between overflow-hidden rounded-[18px] border p-3.5 ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[linear-gradient(145deg,#f8fafc_0%,#eef2f7_52%,#e7edf5_100%)]"
                : "border-white/[0.09] bg-[linear-gradient(145deg,#151821_0%,#0c0e14_55%,#090b10_100%)]"
            }`}
          >
            {/* Subtle brushed diagonal sheen (static GPU paint, 0 animation cost) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: isDay
                  ? "radial-gradient(ellipse 58% 68% at 50% 48%, rgba(255,255,255,0.92), transparent 74%), linear-gradient(125deg, transparent 22%, rgba(15,23,42,0.03) 48%, transparent 72%)"
                  : "radial-gradient(ellipse 55% 65% at 50% 48%, rgba(255,255,255,0.09), transparent 72%), linear-gradient(125deg, transparent 22%, rgba(255,255,255,0.05) 48%, transparent 72%)"
              }}
            />

            {/* Top row: Dot-Matrix LED Counter (agent-thinking) + Agent Core label (ferro) */}
            <div className="relative z-20 flex items-start justify-between gap-2">
              <div className="flex items-end gap-2">
                <DotMatrixNumber value={elapsedSec} isDay={isDay} />
                <span
                  className={`pb-0.5 font-mono text-[10px] uppercase tracking-wider ${
                    isDay ? "text-[#64748b]" : "text-slate-400"
                  }`}
                >
                  detik
                </span>
              </div>
              <span
                className={`font-mono text-[10.5px] font-medium tracking-wide ${
                  isDay ? "text-[#475569]" : "text-slate-400"
                }`}
              >
                Agent core
              </span>
            </div>

            {/* Center Orbital Stage: Radial particles + Tilted Track + Milky Pearl Orb + 4 Orbiting Pearl Discs */}
            <div
              className="relative mx-auto my-1 flex h-[122px] w-[240px] items-center justify-center"
              aria-hidden="true"
            >
              {/* Static radial starfield & concentric rings (carrowin/ferro) + tilted ellipse track (agent-thinking) */}
              <svg
                width="240"
                height="122"
                viewBox="0 0 240 160"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <circle
                  cx="120"
                  cy="80"
                  r="48"
                  fill="none"
                  stroke={isDay ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.08)"}
                  strokeDasharray="2 5"
                />
                <ellipse
                  cx="120"
                  cy="80"
                  rx="88"
                  ry="32"
                  fill="none"
                  stroke={isDay ? "rgba(15,23,42,0.14)" : "rgba(255,255,255,0.14)"}
                  strokeWidth="1"
                />
                {RADIAL_PARTICLES.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.cx}
                    cy={p.cy}
                    r={p.r}
                    fill={isDay ? "#334155" : "#e2e8f0"}
                    opacity={p.o}
                  />
                ))}
              </svg>

              {/* Soft ambient aura ring */}
              <span
                className={`pointer-events-none absolute h-16 w-16 rounded-full border ${
                  isDay ? "border-[#0f172a]/18" : "border-white/25"
                } pf-pulse-ring`}
              />

              {/* Central Milky Pearl 3D Orb (z-index 20 so discs pass behind z=10 and in front z=30) */}
              <div
                className={`relative z-20 h-[54px] w-[54px] rounded-full ${
                  isDay ? "pf-agent-orb-day" : "pf-agent-orb-night"
                }`}
              >
                {/* Specular glass highlight */}
                <span className="pointer-events-none absolute left-2.5 top-2 h-2.5 w-2.5 rounded-full bg-white/95" />
                <span className="pointer-events-none absolute bottom-2 left-3.5 h-3.5 w-6 rounded-full bg-white/50" />
              </div>

              {/* 4 GPU-Composited Orbiting Pearl Discs */}
              {ORBIT_DISCS.map((disc, idx) => {
                const Icon = disc.icon;
                const isDiscActive = runningStage === disc.key;
                const isDiscDone = doneFlags[disc.key] && !isDiscActive;
                return (
                  <div
                    key={disc.key}
                    ref={(node) => {
                      discRefs.current[idx] = node;
                    }}
                    className={`pointer-events-none absolute left-1/2 top-1/2 -ml-[17px] -mt-[17px] grid h-[34px] w-[34px] place-items-center rounded-full border will-change-transform ${
                      isDiscActive
                        ? isDay
                          ? "border-[#0f172a] bg-[#0f172a] text-white shadow-[0_8px_18px_rgba(15,23,42,0.28)]"
                          : "border-white bg-white text-[#090b10] shadow-[0_0_20px_rgba(255,255,255,0.45)]"
                        : isDay
                          ? "border-[#0f172a]/12 bg-white text-[#1e293b] shadow-[0_4px_12px_rgba(15,23,42,0.12)]"
                          : "border-white/25 bg-[#e5e9f0] text-[#0f172a] shadow-[0_6px_16px_rgba(0,0,0,0.45)]"
                    }`}
                  >
                    {isDiscDone ? (
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    ) : (
                      <Icon className="h-3.5 w-3.5" />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom Shimmer Reasoning Label (agent-thinking) */}
            <div className="relative z-20 text-center">
              <p
                className={`truncate text-[12px] font-semibold tracking-tight ${
                  isDay ? "pf-text-shimmer-day" : "pf-text-shimmer-night"
                }`}
              >
                {runProgressMsg || "Sedang menyusun rencana proyek..."}
              </p>
            </div>
          </div>

          {/* Compact 3-Cell Real Telemetry Row (ferro bottom metrics) */}
          <div className="grid grid-cols-3 gap-2">
            <div
              className={`rounded-xl border px-2.5 py-2 ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                  : "border-white/[0.08] bg-white/[0.03]"
              }`}
            >
              <div
                className={`text-[10px] font-medium ${
                  isDay ? "text-[#64748b]" : "text-slate-400"
                }`}
              >
                Model
              </div>
              <div
                className={`mt-0.5 truncate font-mono text-[11.5px] font-semibold ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
                title={activeModelLabel}
              >
                {activeModelLabel}
              </div>
            </div>
            <div
              className={`rounded-xl border px-2.5 py-2 ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                  : "border-white/[0.08] bg-white/[0.03]"
              }`}
            >
              <div
                className={`text-[10px] font-medium ${
                  isDay ? "text-[#64748b]" : "text-slate-400"
                }`}
              >
                Tahap
              </div>
              <div
                className={`mt-0.5 font-mono text-[11.5px] font-semibold tabular-nums ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
              >
                {isAudit ? "Repair" : `${doneCount}/5`}
              </div>
            </div>
            <div
              className={`rounded-xl border px-2.5 py-2 ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                  : "border-white/[0.08] bg-white/[0.03]"
              }`}
            >
              <div
                className={`text-[10px] font-medium ${
                  isDay ? "text-[#64748b]" : "text-slate-400"
                }`}
              >
                Artefak
              </div>
              <div
                className={`mt-0.5 font-mono text-[11.5px] font-semibold tabular-nums ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
              >
                {artifactTotal} item
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
