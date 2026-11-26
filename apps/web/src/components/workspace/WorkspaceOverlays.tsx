"use client";

import { KeyRound, Play, Search, Sparkles, X } from "lucide-react";
import { formatModelName } from "@/lib/ai/providers";
import type { ActivePlanRecord, ByokConfig, StageKey } from "../types";

export interface CommandPaletteItem {
  label: string;
  tag: string;
  run: () => void;
}

export function PipelineProgressCard({
  runningStage,
  runProgressMsg,
  runElapsedSec,
  byok,
  plan
}: {
  runningStage: StageKey;
  runProgressMsg: string;
  runElapsedSec: number;
  byok: ByokConfig;
  plan: ActivePlanRecord;
}) {
  return (
    <section className="glass-panel relative mb-4 overflow-hidden rounded-2xl border-[var(--accent-border)] bg-gradient-to-r from-[#151930]/95 via-[#111425]/95 to-[#0d1620]/95 px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--accent-border)] bg-[#0b0d17]">
            <span className="pf-pulse-ring pointer-events-none absolute inset-1 rounded-full border border-[var(--accent)]" />
            <span
              className="pf-radar-sweep pointer-events-none absolute inset-0 rounded-xl"
              style={{
                background:
                  "conic-gradient(from 0deg, transparent 58%, rgba(94,234,212,0.55) 100%)"
              }}
            />
            <Sparkles className="relative z-10 h-4 w-4 text-[var(--teal)]" />
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <strong className="text-white">
                {runProgressMsg || "Sedang membangun rencana proyek..."}
              </strong>
              <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--accent)]">
                {runningStage}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-[#8d92a6]">
              <span>
                Model:{" "}
                <strong className="text-[#cfd4e6]">
                  {byok.provider === "demo"
                    ? "DEMO ENGINE V2"
                    : formatModelName(byok.stageModels[runningStage] || "")}
                </strong>
              </span>
              <span>·</span>
              <span>
                {String(Math.floor(runElapsedSec / 60)).padStart(2, "0")}:
                {String(runElapsedSec % 60).padStart(2, "0")}
              </span>
            </div>
          </div>
        </div>

        <div className="hidden items-center gap-1 font-mono text-[10px] sm:flex">
          {(["clarify", "prd", "roadmap", "tasks"] as const).map((st) => {
            const isNow = runningStage === st;
            const isDone =
              (st === "clarify" && Boolean(plan.brief)) ||
              (st === "prd" && Boolean(plan.prd)) ||
              (st === "roadmap" && Boolean(plan.roadmap)) ||
              (st === "tasks" && Boolean(plan.tasks?.tasks.length));
            return (
              <span
                key={st}
                className={`rounded-full border px-2 py-0.5 uppercase ${
                  isNow
                    ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-white"
                    : isDone
                      ? "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
                      : "border-white/8 bg-white/[0.03] text-[#6e7285]"
                }`}
              >
                {isDone && !isNow ? `✓ ${st}` : st}
              </span>
            );
          })}
        </div>
      </div>

      <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div className="pf-shimmer-bar absolute inset-y-0 left-0 w-2/5 rounded-full" />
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
  onRun,
  onPickModel
}: {
  label: string;
  desc: string;
  onRun: () => void;
  onPickModel: () => void;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
      <div className="mb-3 grid h-11 w-11 place-items-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
        <Sparkles className="h-5 w-5" />
      </div>
      <h2 className="text-base font-semibold text-white">{label}</h2>
      <p className="mt-1.5 text-xs leading-relaxed text-[#a5a8b8]">{desc}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onRun}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Mulai bangun rencana</span>
        </button>
        <button
          type="button"
          onClick={onPickModel}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/14 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white hover:bg-white/12"
        >
          <KeyRound className="h-3.5 w-3.5" />
          <span>Atur model tahap ini</span>
        </button>
      </div>
    </div>
  );
}
