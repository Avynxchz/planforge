"use client";

import { memo, useState } from "react";
import { useTransientValue } from "@/lib/use-transient-flag";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Database,
  FolderClosed,
  HardDrive,
  Layers
} from "lucide-react";
import {
  listStarterBlueprints,
  type StarterBlueprint
} from "@/lib/plan-engine/starters";
import { resolveStackLogo } from "../studio/prd/prd-helpers";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

const STORAGE_LABELS: Record<StarterBlueprint["storageMode"], string> = {
  database: "Database",
  hybrid: "Hybrid",
  local_storage: "Zero-Backend",
  stateless: "Stateless"
};

export const TemplatesHubView = memo(function TemplatesHubView({
  activeStarterId,
  hideHeader = false,
  surfaceTone = "night",
  onUseStarter,
  onToast
}: {
  activeStarterId?: string;
  hideHeader?: boolean;
  surfaceTone?: StudioSurfaceTone;
  onUseStarter?: (starter: StarterBlueprint) => void;
  onToast?: (msg: string) => void;
}) {
  const isDay = surfaceTone === "day";
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";

  const [filter, setFilter] = useState<"all" | "database" | "hybrid" | "local_storage">("all");
  const [copiedId, triggerCopiedId] = useTransientValue<string>(1800);
  const [openFiles, setOpenFiles] = useState<Record<string, boolean>>({});
  const [openPrompts, setOpenPrompts] = useState<Record<string, boolean>>({});

  const allStarters = listStarterBlueprints();
  const starters = allStarters.filter((s) => filter === "all" || s.storageMode === filter);

  async function copyInstallPrompt(starter: StarterBlueprint) {
    try {
      await navigator.clipboard.writeText(starter.installPrompt);
      triggerCopiedId(starter.id, 1800);
      onToast?.(`Prompt install "${starter.name}" tersalin`);
    } catch {
      onToast?.("Gagal menyalin ke clipboard");
    }
  }

  return (
    <div className="space-y-5">
      {/* Clean Minimal Header + Inline Segmented Filter (Image 3 layout) */}
      <div className="space-y-3.5">
        {!hideHeader && (
          <div>
            <h1
              className={`font-display text-[26px] font-bold leading-tight tracking-[-0.025em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Starter Templates
            </h1>
            <p className={`mt-1 text-[13px] ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
              Pilih fondasi proyek yang siap pakai
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: `Semua (${allStarters.length})` },
              { id: "database", label: "Database" },
              { id: "hybrid", label: "Hybrid" },
              { id: "local_storage", label: "Zero-Backend" }
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`h-8 rounded-full border px-3.5 text-xs font-medium transition ${
                  active
                    ? isDay
                      ? "border-[#0f172a] bg-[#0f172a] font-semibold text-white shadow-sm"
                      : "border-white bg-white font-semibold text-[#090b10]"
                    : isDay
                      ? "border-[#0f172a]/[0.09] bg-white text-[#475569] hover:border-[#0f172a]/20 hover:text-[#0f172a]"
                      : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/22 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Clean Minimal 2-Column Starter Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {starters.map((s) => {
          const isSelected = activeStarterId === s.id;
          const primaryLogo = resolveStackLogo(s.stackTags.join(" "), s.name, isDay);
          const filesExpanded = Boolean(openFiles[s.id]);
          const promptExpanded = Boolean(openPrompts[s.id]);
          const rightBadge = s.id === "nextjs-fullstack" ? "Gratis" : STORAGE_LABELS[s.storageMode];

          return (
            <article
              key={s.id}
              className={`${cardCls} flex flex-col justify-between rounded-[22px] p-5 transition ${
                isSelected
                  ? isDay
                    ? "ring-2 ring-[#2563eb]"
                    : "ring-2 ring-emerald-400/60"
                  : ""
              }`}
            >
              <div>
                {/* Header: Official Logo + Title + Single Clean Badge */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {primaryLogo && (
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border p-1.5 ${
                          isDay
                            ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                            : "border-white/12 bg-white/[0.06]"
                        }`}
                      >
                        <img
                          src={primaryLogo.src}
                          alt={primaryLogo.brand}
                          width={20}
                          height={20}
                          decoding="async"
                          className="h-full w-full object-contain"
                        />
                      </span>
                    )}
                    <h2
                      className={`font-display truncate text-[15.5px] font-bold tracking-[-0.015em] ${
                        isDay ? "text-[#0f172a]" : "text-white"
                      }`}
                    >
                      {s.name}
                    </h2>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                      s.id === "nextjs-fullstack"
                        ? isDay
                          ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                          : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                        : isDay
                          ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]"
                          : "border-white/10 bg-white/[0.04] text-slate-300"
                    }`}
                  >
                    {s.storageMode === "local_storage" ? (
                      <HardDrive className="h-3 w-3 opacity-80" />
                    ) : s.id !== "nextjs-fullstack" ? (
                      <Database className="h-3 w-3 opacity-80" />
                    ) : null}
                    <span>{rightBadge}</span>
                  </span>
                </div>

                {/* Concise 1-line summary */}
                <p
                  title={s.summary}
                  className={`mt-2 line-clamp-1 text-xs ${
                    isDay ? "text-[#64748b]" : "text-slate-400"
                  }`}
                >
                  {s.summary}
                </p>

                {/* Stack Tags with Micro-Logos */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {s.stackTags.map((tag) => {
                    const tagLogo = resolveStackLogo(tag, "", isDay);
                    return (
                      <span
                        key={tag}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-mono text-[10.5px] ${
                          isDay
                            ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#334155]"
                            : "border-white/10 bg-white/[0.04] text-slate-300"
                        }`}
                      >
                        {tagLogo && (
                          <img
                            src={tagLogo.src}
                            alt=""
                            width={12}
                            height={12}
                            decoding="async"
                            className="h-3 w-3 object-contain"
                          />
                        )}
                        <span>{tag}</span>
                      </span>
                    );
                  })}
                </div>

                {/* Compact Unified 2-Row Collapsible Box (Image 3 signature minimalism) */}
                <div
                  className={`mt-3.5 divide-y overflow-hidden rounded-xl border ${
                    isDay
                      ? "divide-[#0f172a]/[0.07] border-[#0f172a]/[0.08] bg-[#f8fafc]"
                      : "divide-white/[0.07] border-white/[0.08] bg-[#080a0f]"
                  }`}
                >
                  {/* Row A: Fondasi File Bawaan */}
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenFiles((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                      }
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-medium transition ${
                        isDay
                          ? "text-[#334155] hover:bg-white/70 hover:text-[#0f172a]"
                          : "text-slate-300 hover:bg-white/[0.03] hover:text-white"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <FolderClosed
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isDay ? "text-emerald-600" : "text-emerald-400"
                          }`}
                        />
                        <span>Fondasi File Bawaan</span>
                        <span
                          className={`font-mono text-[10px] ${
                            isDay ? "text-[#94a3b8]" : "text-slate-500"
                          }`}
                        >
                          ({s.existingFiles.length})
                        </span>
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 opacity-60 transition-transform ${
                          filesExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {filesExpanded && (
                      <div className="flex flex-wrap gap-1.5 px-3 pb-2.5 font-mono text-[10.5px]">
                        {s.existingFiles.map((f) => (
                          <code
                            key={f}
                            className={`rounded px-1.5 py-0.5 ${
                              isDay
                                ? "bg-white text-[#0f172a] ring-1 ring-[#0f172a]/[0.08]"
                                : "bg-white/[0.05] text-slate-300"
                            }`}
                          >
                            {f}
                          </code>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Row B: 1-Prompt Install + Instant Copy */}
                  <div>
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenPrompts((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                        }
                        className={`inline-flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-medium transition ${
                          isDay
                            ? "text-[#334155] hover:text-[#0f172a]"
                            : "text-slate-300 hover:text-white"
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5 shrink-0 opacity-75" />
                        <span className="truncate">1-Prompt Install untuk Agen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyInstallPrompt(s)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                          isDay
                            ? "text-[#475569] hover:bg-white hover:text-[#0f172a]"
                            : "text-slate-300 hover:bg-white/[0.08] hover:text-white"
                        }`}
                      >
                        {copiedId === s.id ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedId === s.id ? "Tersalin" : "Salin"}</span>
                      </button>
                    </div>
                    {promptExpanded && (
                      <p
                        className={`px-3 pb-2.5 font-mono text-[10.5px] leading-relaxed ${
                          isDay ? "text-[#475569]" : "text-slate-400"
                        }`}
                      >
                        {s.installPrompt}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              {onUseStarter && (
                <div className="mt-4 flex items-center justify-between gap-2">
                  <span
                    className={`truncate font-mono text-[10.5px] ${
                      isDay ? "text-[#64748b]" : "text-slate-500"
                    }`}
                  >
                    {s.recommendedDomains.join(" · ")}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUseStarter(s)}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition ${
                      isSelected
                        ? isDay
                          ? "bg-[#2563eb] text-white"
                          : "bg-emerald-500 text-[#052e16]"
                        : isDay
                          ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                          : "bg-white text-[#090b10] hover:bg-slate-100"
                    }`}
                  >
                    <span>{isSelected ? "Dipilih" : "Pakai Starter Ini"}</span>
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
});
