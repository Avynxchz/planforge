"use client";

import { useState } from "react";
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

export function TemplatesHubView({
  activeStarterId,
  onUseStarter,
  onToast
}: {
  activeStarterId?: string;
  onUseStarter?: (starter: StarterBlueprint) => void;
  onToast?: (msg: string) => void;
}) {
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
    <div className="space-y-5">
      {/* Intro & Filter Bar */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Blocks className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">Katalog Starter Blueprint Terkunci</h2>
            <p className="text-xs text-[#a5a8b8]">
              Pilih starter agar seluruh PRD, folder tree, dan task otomatis selaras dengan fondasi kode yang solid.
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-0.5 text-xs">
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
              className={`rounded-lg px-3 py-1.5 text-xs transition ${
                filter === tab.id
                  ? "bg-white/14 font-medium text-white"
                  : "text-[#a5a8b8] hover:text-white"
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
          return (
            <article
              key={s.id}
              className={`glass-panel flex flex-col justify-between rounded-2xl p-5 transition ${
                isSelected ? "border-[var(--accent-border)] shadow-[0_0_28px_rgba(143,155,255,0.16)]" : "hover:border-white/22"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--accent)]">
                    <Sparkles className="h-3 w-3" />
                    {s.badge}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                    {s.storageMode === "local_storage" ? (
                      <HardDrive className="h-3 w-3 text-[var(--teal)]" />
                    ) : (
                      <Database className="h-3 w-3 text-[var(--accent)]" />
                    )}
                    {s.storageMode}
                  </span>
                </div>

                <h3 className="mt-3 text-base font-semibold text-white">{s.name}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#a5a8b8]">{s.summary}</p>

                {/* Stack Tags */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {s.stackTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-[#cfd4e6]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                {/* Existing Files Preview */}
                <div className="mt-4 rounded-xl border border-white/8 bg-black/30 p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase text-[#8d92a6]">
                    <FileCode2 className="h-3 w-3 text-[var(--teal)]" />
                    <span>Fondasi File Bawaan</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[10.5px] text-[#cfd4e6]">
                    {s.existingFiles.map((f) => (
                      <code key={f} className="rounded bg-white/[0.05] px-1.5 py-0.5">
                        {f}
                      </code>
                    ))}
                  </div>
                </div>

                {/* 1-Prompt Install Box */}
                <div className="mt-3 rounded-xl border border-white/8 bg-white/[0.025] p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[#8d92a6]">
                      <Layers className="h-3 w-3" />
                      1-Prompt Install untuk Agen
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyInstallPrompt(s)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#cfd4e6] hover:text-white"
                    >
                      {copiedId === s.id ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedId === s.id ? "Tersalin" : "Salin"}</span>
                    </button>
                  </div>
                  <p className="line-clamp-2 font-mono text-[10.5px] leading-relaxed text-[#a5a8b8]">
                    {s.installPrompt}
                  </p>
                </div>
              </div>

              {onUseStarter && (
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3.5">
                  <span className="font-mono text-[10.5px] text-[#8d92a6]">
                    Domain: {s.recommendedDomains.join(", ")}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUseStarter(s)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#0e0f15] transition hover:bg-[#e3e6f2]"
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
}
