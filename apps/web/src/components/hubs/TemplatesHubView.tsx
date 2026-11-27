"use client";

import { memo, useState } from "react";
import { useTransientValue } from "@/lib/use-transient-flag";
import {
  ArrowRight,
  Blocks,
  Check,
  Copy,
  Database,
  FileCode2,
  HardDrive,
  Layers,
  Sparkles
} from "lucide-react";
import {
  listStarterBlueprints,
  type StarterBlueprint
} from "@/lib/plan-engine/starters";
import { resolveStackLogo } from "../studio/prd/prd-helpers";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

export const TemplatesHubView = memo(function TemplatesHubView({
  activeStarterId,
  surfaceTone = "night",
  onUseStarter,
  onToast
}: {
  activeStarterId?: string;
  surfaceTone?: StudioSurfaceTone;
  onUseStarter?: (starter: StarterBlueprint) => void;
  onToast?: (msg: string) => void;
}) {
  const isDay = surfaceTone === "day";
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";

  const [filter, setFilter] = useState<"all" | "database" | "hybrid" | "local_storage">("all");
  const [copiedId, triggerCopiedId] = useTransientValue<string>(1800);

  const starters = listStarterBlueprints().filter(
    (s) => filter === "all" || s.storageMode === filter
  );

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
    <div className="space-y-4">
      {/* Intro & Filter Bar */}
      <div
        className={`${cardCls} flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4 sm:px-5`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
              isDay
                ? "border-blue-200 bg-blue-50 text-[#2563eb]"
                : "border-white/12 bg-white/[0.05] text-emerald-300"
            }`}
          >
            <Blocks className="h-4 w-4" />
          </div>
          <div>
            <h2 className={`text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
              Katalog Starter Blueprint Terkunci
            </h2>
            <p className={`text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
              Pilih starter agar seluruh PRD, folder tree, dan task otomatis selaras dengan fondasi
              kode yang solid.
            </p>
          </div>
        </div>

        <div
          className={`inline-flex rounded-full border p-0.5 text-xs ${
            isDay
              ? "border-[#0f172a]/[0.09] bg-[#f1f5f9]"
              : "border-white/10 bg-white/[0.03]"
          }`}
        >
          {(
            [
              { id: "all", label: "Semua (5)" },
              { id: "database", label: "Database" },
              { id: "hybrid", label: "Hybrid" },
              { id: "local_storage", label: "Zero-Backend" }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                filter === tab.id
                  ? isDay
                    ? "bg-[#0f172a] text-white"
                    : "bg-white text-[#090b10]"
                  : isDay
                    ? "text-[#475569] hover:text-[#0f172a]"
                    : "text-slate-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Starter Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {starters.map((s) => {
          const isSelected = activeStarterId === s.id;
          const primaryLogo = resolveStackLogo(s.stackTags.join(" "), s.name, isDay);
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                      isDay
                        ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                        : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{s.badge}</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${
                      isDay
                        ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]"
                        : "border-white/10 bg-white/[0.04] text-slate-300"
                    }`}
                  >
                    {s.storageMode === "local_storage" ? (
                      <HardDrive className={`h-3 w-3 ${isDay ? "text-emerald-600" : "text-emerald-400"}`} />
                    ) : (
                      <Database className={`h-3 w-3 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
                    )}
                    <span>{s.storageMode}</span>
                  </span>
                </div>

                <div className="mt-3.5 flex items-center gap-3">
                  {primaryLogo && (
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border p-1.5 ${
                        isDay
                          ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                          : "border-white/12 bg-white/[0.06]"
                      }`}
                    >
                      <img
                        src={primaryLogo.src}
                        alt={primaryLogo.brand}
                        width={22}
                        height={22}
                        decoding="async"
                        className="h-full w-full object-contain"
                      />
                    </span>
                  )}
                  <h3
                    className={`font-display text-base font-bold tracking-[-0.015em] ${
                      isDay ? "text-[#0f172a]" : "text-white"
                    }`}
                  >
                    {s.name}
                  </h3>
                </div>
                <p
                  className={`mt-2 text-xs leading-relaxed ${
                    isDay ? "text-[#475569]" : "text-slate-400"
                  }`}
                >
                  {s.summary}
                </p>

                {/* Stack Tags with Inline Official WebP Micro-Logos */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {s.stackTags.map((tag) => {
                    const tagLogo = resolveStackLogo(tag, "", isDay);
                    return (
                      <span
                        key={tag}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-mono text-[10.5px] ${
                          isDay
                            ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#334155]"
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

                {/* Existing Files Preview */}
                <div
                  className={`mt-4 rounded-xl border p-3 ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                      : "border-white/[0.08] bg-[#080a0f]"
                  }`}
                >
                  <div
                    className={`mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    <FileCode2
                      className={`h-3 w-3 ${isDay ? "text-emerald-600" : "text-emerald-400"}`}
                    />
                    <span>Fondasi File Bawaan</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[10.5px]">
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
                </div>

                {/* 1-Prompt Install Box */}
                <div
                  className={`mt-3 rounded-xl border p-3 ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                      : "border-white/[0.08] bg-white/[0.025]"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[10px] uppercase ${
                        isDay ? "text-[#64748b]" : "text-slate-400"
                      }`}
                    >
                      <Layers className="h-3 w-3" />
                      <span>1-Prompt Install untuk Agen</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyInstallPrompt(s)}
                      className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                        isDay ? "text-[#334155] hover:text-[#0f172a]" : "text-slate-300 hover:text-white"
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
                  <p
                    className={`line-clamp-2 font-mono text-[10.5px] leading-relaxed ${
                      isDay ? "text-[#475569]" : "text-slate-400"
                    }`}
                  >
                    {s.installPrompt}
                  </p>
                </div>
              </div>

              {onUseStarter && (
                <div
                  className={`mt-4 flex items-center justify-between gap-2 border-t pt-3.5 ${
                    isDay ? "border-[#0f172a]/[0.07]" : "border-white/[0.08]"
                  }`}
                >
                  <span
                    className={`font-mono text-[10.5px] ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    Domain: {s.recommendedDomains.join(", ")}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUseStarter(s)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition ${
                      isDay
                        ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                        : "bg-white text-[#090b10] hover:bg-slate-100"
                    }`}
                  >
                    <span>{isSelected ? "Sedang Dipilih" : "Pakai Starter Ini"}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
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
