"use client";

import dynamic from "next/dynamic";
import { memo, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Layers,
  LayoutList
} from "lucide-react";
import { buildErdMermaid, buildSequenceMermaid } from "@/lib/plan-engine/mermaid";
import type { PrdDoc, TasksDoc } from "@/lib/plan-engine/schema";
import { buildFolderTreeNodes, exportPrdToMarkdown } from "@/lib/plan-engine/studio-helpers";
import { useTransientFlag } from "@/lib/use-transient-flag";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";
import { buildPrdToc, type PrdSectionId } from "./prd/prd-helpers";
import { PrdOverviewSection } from "./prd/PrdOverviewAndFeatures";

const PrdSectionLoader = () => (
  <div className="flex min-h-[180px] items-center justify-center rounded-[22px] border border-[var(--pf-border)] bg-[var(--pf-surface-elevated)] p-6 text-xs text-[var(--pf-text-muted)]">
    Memuat seksi PRD...
  </div>
);

const PrdFeaturesSection = dynamic(
  () => import("./prd/PrdOverviewAndFeatures").then((m) => m.PrdFeaturesSection),
  { ssr: false, loading: PrdSectionLoader }
);
const PrdRequirementsSection = dynamic(
  () => import("./prd/PrdRequirementsAndFlows").then((m) => m.PrdRequirementsSection),
  { ssr: false, loading: PrdSectionLoader }
);
const PrdFlowsSection = dynamic(
  () => import("./prd/PrdRequirementsAndFlows").then((m) => m.PrdFlowsSection),
  { ssr: false, loading: PrdSectionLoader }
);
const PrdArchitectureSection = dynamic(
  () => import("./prd/PrdArchitectureAndData").then((m) => m.PrdArchitectureSection),
  { ssr: false, loading: PrdSectionLoader }
);
const PrdSchemaSection = dynamic(
  () => import("./prd/PrdArchitectureAndData").then((m) => m.PrdSchemaSection),
  { ssr: false, loading: PrdSectionLoader }
);
const PrdApiAndFolderSection = dynamic(
  () => import("./prd/PrdApiAndRisks").then((m) => m.PrdApiAndFolderSection),
  { ssr: false, loading: PrdSectionLoader }
);
const PrdRisksAndMetricsSection = dynamic(
  () => import("./prd/PrdApiAndRisks").then((m) => m.PrdRisksAndMetricsSection),
  { ssr: false, loading: PrdSectionLoader }
);

export const PrdStudioView = memo(function PrdStudioView({
  prd,
  tasksDoc,
  surfaceTone = "night",
  onJumpToRoadmap,
  onJumpToBlueprint,
  onSavePrd,
  onToast
}: {
  prd: PrdDoc;
  tasksDoc?: TasksDoc | null;
  surfaceTone?: StudioSurfaceTone;
  onJumpToRoadmap?: (featureName?: string) => void;
  onJumpToBlueprint?: () => void;
  onSavePrd?: (nextPrd: PrdDoc) => void;
  onToast?: (msg: string) => void;
}) {
  const isDay = surfaceTone === "day";
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";

  const [activeSection, setActiveSection] = useState<PrdSectionId>("prd-overview");
  const [viewMode, setViewMode] = useState<"focus" | "all">("focus");
  const [copiedMd, triggerCopiedMd] = useTransientFlag(1800);

  const showFlows = viewMode === "all" || activeSection === "prd-flows";
  const showSchema = viewMode === "all" || activeSection === "prd-schema";
  const showApiFolder = viewMode === "all" || activeSection === "prd-api-folder";

  const tocItems = useMemo(() => buildPrdToc(prd), [prd]);
  const sequenceCode = useMemo(
    () => (showFlows ? buildSequenceMermaid(prd) : ""),
    [prd, showFlows]
  );
  const erdCode = useMemo(
    () => (showSchema ? buildErdMermaid(prd) : ""),
    [prd, showSchema]
  );
  const folderNodes = useMemo(
    () => (showApiFolder ? buildFolderTreeNodes(prd.folder_tree) : []),
    [prd.folder_tree, showApiFolder]
  );

  useEffect(() => {
    if (viewMode !== "all" || typeof IntersectionObserver === "undefined") return;
    const elements = tocItems
      .map((t) => document.getElementById(t.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!elements.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id as PrdSectionId);
        }
      },
      { rootMargin: "-15% 0px -65% 0px", threshold: 0.05 }
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [tocItems, viewMode]);

  function selectSection(id: PrdSectionId) {
    setActiveSection(id);
    if (viewMode === "all") {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function handleCopyMarkdown() {
    try {
      await navigator.clipboard.writeText(exportPrdToMarkdown(prd));
      triggerCopiedMd(1800);
      onToast?.("PRD Markdown tersalin ke clipboard");
    } catch {
      onToast?.("Gagal menyalin ke clipboard");
    }
  }

  const activeIndex = tocItems.findIndex((t) => t.id === activeSection);
  const prevSection = activeIndex > 0 ? tocItems[activeIndex - 1] : null;
  const nextSection =
    activeIndex >= 0 && activeIndex < tocItems.length - 1 ? tocItems[activeIndex + 1] : null;

  const show = (id: PrdSectionId) => viewMode === "all" || activeSection === id;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* Sticky Inner Sub-Sidebar: Daftar Isi PRD (8 Seksi) */}
      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className={`${cardCls} rounded-[22px] p-3.5`}>
          <div className="mb-2.5 flex items-center justify-between px-2">
            <span
              className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-[#475569]" : "text-slate-400"
              }`}
            >
              Daftar Isi PRD
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${
                isDay
                  ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                  : "border-white/12 bg-white/[0.05] text-slate-300"
              }`}
            >
              v{prd.version || "1.0"}
            </span>
          </div>

          {/* Focus vs All View Mode Toggle */}
          <div
            className={`mb-3 grid grid-cols-2 gap-1 rounded-full border p-0.5 ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f1f5f9]"
                : "border-white/10 bg-white/[0.03]"
            }`}
          >
            <button
              type="button"
              onClick={() => setViewMode("focus")}
              className={`inline-flex items-center justify-center gap-1 rounded-full py-1 text-[10.5px] font-semibold transition ${
                viewMode === "focus"
                  ? isDay
                    ? "bg-[#0f172a] text-white"
                    : "bg-white text-[#090b10]"
                  : isDay
                    ? "text-[#475569] hover:text-[#0f172a]"
                    : "text-slate-400 hover:text-white"
              }`}
            >
              <BookOpen className="h-3 w-3" />
              <span>Fokus</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("all")}
              className={`inline-flex items-center justify-center gap-1 rounded-full py-1 text-[10.5px] font-semibold transition ${
                viewMode === "all"
                  ? isDay
                    ? "bg-[#0f172a] text-white"
                    : "bg-white text-[#090b10]"
                  : isDay
                    ? "text-[#475569] hover:text-[#0f172a]"
                    : "text-slate-400 hover:text-white"
              }`}
            >
              <LayoutList className="h-3 w-3" />
              <span>Semua</span>
            </button>
          </div>

          <nav
            aria-label="Daftar Isi PRD"
            className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
          >
            {tocItems.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectSection(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                    active
                      ? isDay
                        ? "bg-blue-50 font-semibold text-[#0f172a] ring-1 ring-blue-200"
                        : "bg-white/[0.08] font-semibold text-white ring-1 ring-white/14"
                      : isDay
                        ? "text-[#475569] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`font-mono text-[10px] font-semibold ${
                        active
                          ? isDay
                            ? "text-[#2563eb]"
                            : "text-emerald-400"
                          : isDay
                            ? "text-[#94a3b8]"
                            : "text-slate-600"
                      }`}
                    >
                      {item.num}
                    </span>
                    <div className="min-w-0">
                      <span className="block truncate text-xs">{item.label}</span>
                      <span
                        className={`hidden truncate text-[10px] lg:block ${
                          isDay ? "text-[#64748b]" : "text-slate-500"
                        }`}
                      >
                        {item.shortDesc}
                      </span>
                    </div>
                  </div>
                  {item.count !== undefined && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9.5px] ${
                        active
                          ? isDay
                            ? "bg-white text-[#1d4ed8]"
                            : "bg-white/10 text-emerald-300"
                          : isDay
                            ? "bg-[#f1f5f9] text-[#64748b]"
                            : "bg-white/[0.04] text-slate-500"
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div
            className={`mt-3 space-y-2 border-t pt-3 ${
              isDay ? "border-[#0f172a]/[0.08]" : "border-white/[0.08]"
            }`}
          >
            {onJumpToBlueprint && (
              <button
                type="button"
                onClick={onJumpToBlueprint}
                className={`flex h-9 w-full items-center justify-center gap-1.5 rounded-full border text-xs font-semibold transition ${
                  isDay
                    ? "border-blue-200 bg-blue-50 text-[#1d4ed8] hover:bg-blue-100"
                    : "border-sky-400/30 bg-sky-500/12 text-sky-200 hover:bg-sky-500/20"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Buka Blueprint &amp; SOP</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyMarkdown()}
              className={`flex h-9 w-full items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition ${
                isDay
                  ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                  : "bg-white text-[#090b10] hover:bg-slate-100"
              }`}
            >
              {copiedMd ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedMd ? "PRD Tersalin!" : "Salin PRD (.md)"}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main 8-Section PRD Studio Content */}
      <div className="min-w-0 space-y-5">
        {show("prd-overview") && (
          <PrdOverviewSection prd={prd} isDay={isDay} onSavePrd={onSavePrd} />
        )}

        {show("prd-features") && (
          <PrdFeaturesSection
            prd={prd}
            tasksDoc={tasksDoc}
            isDay={isDay}
            onJumpToRoadmap={onJumpToRoadmap}
            onSavePrd={onSavePrd}
          />
        )}

        {show("prd-requirements") && (
          <PrdRequirementsSection prd={prd} isDay={isDay} onSavePrd={onSavePrd} />
        )}

        {show("prd-flows") && (
          <PrdFlowsSection
            prd={prd}
            sequenceCode={sequenceCode}
            surfaceTone={surfaceTone}
            isDay={isDay}
          />
        )}

        {show("prd-architecture") && (
          <PrdArchitectureSection prd={prd} isDay={isDay} onSavePrd={onSavePrd} />
        )}

        {show("prd-schema") && (
          <PrdSchemaSection
            prd={prd}
            erdCode={erdCode}
            surfaceTone={surfaceTone}
            isDay={isDay}
            onToast={onToast}
          />
        )}

        {show("prd-api-folder") && (
          <PrdApiAndFolderSection
            prd={prd}
            folderNodes={folderNodes}
            isDay={isDay}
            onToast={onToast}
          />
        )}

        {show("prd-risks") && (
          <PrdRisksAndMetricsSection prd={prd} isDay={isDay} onSavePrd={onSavePrd} />
        )}

        {/* Section Prev / Next Navigation Footer (Focus Mode) */}
        {viewMode === "focus" && (
          <div className="flex items-center justify-between gap-3 pt-1">
            {prevSection ? (
              <button
                type="button"
                onClick={() => selectSection(prevSection.id)}
                className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-medium transition ${
                  isDay
                    ? "border-[#0f172a]/[0.10] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                    : "border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>
                  {prevSection.num} {prevSection.label}
                </span>
              </button>
            ) : (
              <span />
            )}

            {nextSection && (
              <button
                type="button"
                onClick={() => selectSection(nextSection.id)}
                className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold transition ${
                  isDay
                    ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                    : "bg-white text-[#090b10] hover:bg-slate-100"
                }`}
              >
                <span>
                  {nextSection.num} {nextSection.label}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
