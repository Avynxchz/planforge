"use client";

import { useEffect, useMemo, useState } from "react";
import { useTransientFlag } from "@/lib/use-transient-flag";
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  FileCode2,
  Folder,
  FolderOpen,
  GitBranch,
  HardDrive,
  Layers,
  ListChecks,
  Network,
  ShieldCheck,
  Sparkles,
  Target,
  Users
} from "lucide-react";
import { buildErdMermaid, buildSequenceMermaid } from "@/lib/plan-engine/mermaid";
import type { PrdDoc } from "@/lib/plan-engine/schema";
import {
  buildFolderTreeNodes,
  exportPrdToMarkdown,
  formatFolderTreeText,
  type FolderTreeNode
} from "@/lib/plan-engine/studio-helpers";
import { MermaidDiagram } from "./MermaidDiagram";

interface TocItem {
  id: string;
  label: string;
  count?: number;
}

const METHOD_STYLE: Record<string, string> = {
  GET: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
  POST: "border-indigo-400/35 bg-indigo-500/15 text-indigo-300",
  PUT: "border-amber-400/35 bg-amber-500/15 text-amber-300",
  PATCH: "border-amber-400/35 bg-amber-500/15 text-amber-300",
  DELETE: "border-rose-400/35 bg-rose-500/15 text-rose-300"
};

function prettyJson(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return trimmed;
  }
}

export function PrdStudioView({
  prd,
  onJumpToRoadmap,
  onToast
}: {
  prd: PrdDoc;
  onJumpToRoadmap?: (featureName?: string) => void;
  onToast?: (msg: string) => void;
}) {
  const [activeSection, setActiveSection] = useState("prd-overview");
  const [reqScope, setReqScope] = useState<"all" | "mvp" | "v2">("all");
  const [expandedApi, setExpandedApi] = useState<number | null>(0);
  const [copiedMd, triggerCopiedMd] = useTransientFlag(1800);
  const [copiedTree, triggerCopiedTree] = useTransientFlag(1800);

  const sequenceCode = useMemo(() => buildSequenceMermaid(prd), [prd]);
  const erdCode = useMemo(() => buildErdMermaid(prd), [prd]);
  const folderNodes = useMemo(() => buildFolderTreeNodes(prd.folder_tree), [prd.folder_tree]);

  const tocItems: TocItem[] = useMemo(
    () => [
      { id: "prd-overview", label: "1. Ringkasan & Masalah" },
      { id: "prd-features", label: "2. Fitur Inti", count: prd.features.length },
      { id: "prd-requirements", label: "3. Requirements", count: prd.requirements.length },
      { id: "prd-flows", label: "4. User Flow & Sequence", count: prd.flows.length },
      { id: "prd-architecture", label: "5. Arsitektur & Stack", count: prd.tech_stack.length },
      {
        id: "prd-schema",
        label: prd.storage_mode === "local_storage" ? "6. Local Storage Schema" : "6. Skema Data & ERD",
        count: prd.data_schema.length + prd.local_storage_schema.length
      },
      {
        id: "prd-api-folder",
        label: "7. API & Folder Tree",
        count: prd.api_contracts.length + prd.folder_tree.length
      },
      { id: "prd-risks", label: "8. Risiko & Metrik", count: prd.risks.length }
    ],
    [prd]
  );

  useEffect(() => {
    const ids = tocItems.map((t) => t.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!elements.length || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: "-15% 0px -65% 0px", threshold: 0.05 }
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [tocItems]);

  function scrollToSection(id: string) {
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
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

  async function handleCopyFolderTree() {
    try {
      await navigator.clipboard.writeText(formatFolderTreeText(folderNodes));
      triggerCopiedTree(1800);
      onToast?.("Struktur folder tersalin");
    } catch {
      // ignore
    }
  }

  const filteredReqs = prd.requirements.filter((r) => reqScope === "all" || r.scope === reqScope);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[224px_minmax(0,1fr)]">
      {/* Sticky Daftar Isi (TOC) */}
      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className="glass-panel rounded-2xl p-3">
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#8d92a6]">
              Daftar Isi PRD
            </span>
            <span className="font-mono text-[10px] text-[var(--accent)]">v{prd.version || "1.0"}</span>
          </div>

          <nav aria-label="Daftar Isi PRD" className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {tocItems.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? "bg-[var(--accent-soft)] font-medium text-white shadow-[inset_0_0_0_1px_var(--accent-border)]"
                      : "text-[#a5a8b8] hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {item.count !== undefined && (
                    <span className="font-mono text-[10px] text-[#6e7285]">{item.count}</span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-3 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => void handleCopyMarkdown()}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2 text-xs font-medium text-white transition hover:bg-white/12"
            >
              {copiedMd ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedMd ? "PRD Tersalin!" : "Salin PRD (.md)"}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main PRD Document Column */}
      <div className="min-w-0 space-y-6">
        {/* 1. Ringkasan & Masalah */}
        <section id="prd-overview" className="glass-panel scroll-mt-6 rounded-2xl p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--accent)]">
              <Database className="h-3 w-3" />
              storage: {prd.storage_mode}
            </span>
            {prd.starter_note && prd.starter_note.toLowerCase() !== "tidak ada" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/30 bg-teal-500/12 px-2.5 py-0.5 font-mono text-[11px] text-teal-300">
                <ShieldCheck className="h-3 w-3" />
                {prd.starter_note}
              </span>
            )}
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[11px] text-[#a5a8b8]">
              {prd.features.length} fitur · {prd.requirements.length} req · {prd.api_contracts.length} API
            </span>
          </div>

          <h2 className="mt-3 text-xl font-semibold tracking-tight text-white">{prd.project_name}</h2>
          {prd.one_liner && <p className="mt-1 text-sm text-[#cfd4e6]">{prd.one_liner}</p>}
          {prd.summary && <p className="mt-3 text-xs leading-relaxed text-[#a5a8b8]">{prd.summary}</p>}

          {prd.first_win && (
            <div className="mt-4 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3.5">
              <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Kemenangan Pertama (First Win)</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-white">{prd.first_win}</p>
            </div>
          )}

          {/* Problem + Goals / Non-Goals */}
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
            {prd.problem?.statement && (
              <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4 md:col-span-2">
                <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
                  Masalah Inti {prd.problem.who ? `· ${prd.problem.who}` : ""}
                </span>
                <p className="mt-1.5 text-xs leading-relaxed text-white">{prd.problem.statement}</p>
                {prd.problem.current_alternatives.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[#6e7285]">Alternatif saat ini:</span>
                    {prd.problem.current_alternatives.map((alt, i) => (
                      <span
                        key={i}
                        className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-[#a5a8b8]"
                      >
                        {alt}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {prd.goals.length > 0 && (
              <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.05] p-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <Target className="h-3.5 w-3.5" />
                  <span>Target Produk (Goals)</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#d6daf0]">
                  {prd.goals.map((g, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-400" />
                      <span>{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {prd.non_goals.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#a5a8b8]">
                  <Boxes className="h-3.5 w-3.5" />
                  <span>Di Luar Scope MVP (Non-Goals)</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#8d92a6]">
                  {prd.non_goals.map((ng, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-white/30" />
                      <span>{ng}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Personas */}
          {prd.personas.length > 0 && (
            <div className="mt-5">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-white">
                <Users className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Persona Pengguna</span>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {prd.personas.map((p, idx) => (
                  <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-sm text-white">{p.name}</strong>
                      {p.role && (
                        <span className="rounded-full bg-white/8 px-2 py-0.5 font-mono text-[10.5px] text-[#a5a8b8]">
                          {p.role}
                        </span>
                      )}
                    </div>
                    {p.goals.length > 0 && (
                      <div className="mt-2.5">
                        <span className="font-mono text-[10px] uppercase text-emerald-300/90">Tujuan</span>
                        <ul className="mt-1 space-y-1 text-xs text-[#cfd4e6]">
                          {p.goals.map((g, gi) => (
                            <li key={gi}>· {g}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {p.pains.length > 0 && (
                      <div className="mt-2.5">
                        <span className="font-mono text-[10px] uppercase text-rose-300/90">Hambatan</span>
                        <ul className="mt-1 space-y-1 text-xs text-[#a5a8b8]">
                          {p.pains.map((pn, pi) => (
                            <li key={pi}>· {pn}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 2. Fitur Inti */}
        <section id="prd-features" className="glass-panel scroll-mt-6 rounded-2xl p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
                Bagian 2
              </span>
              <h3 className="text-base font-semibold text-white">Fitur Inti &amp; Sub-Fitur</h3>
            </div>
            {onJumpToRoadmap && (
              <button
                type="button"
                onClick={() => onJumpToRoadmap()}
                className="inline-flex items-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs text-[#a5a8b8] transition hover:bg-white/10 hover:text-white"
              >
                <span>Buka Graph Roadmap</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {prd.features.map((feat, idx) => (
              <div
                key={feat.id || `${feat.name}-${idx}`}
                className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.028] p-4 transition hover:border-white/20"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      {feat.id && (
                        <span className="font-mono text-[11px] font-medium text-[var(--accent)]">
                          {feat.id}
                        </span>
                      )}
                      <h4 className="text-sm font-semibold text-white">{feat.name}</h4>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#a5a8b8]">
                      {feat.summary || feat.goal}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                    {feat.phase}
                  </span>
                </div>

                {feat.goal && feat.summary && feat.goal !== feat.summary && (
                  <p className="mt-2 rounded-lg border border-white/8 bg-black/20 px-2.5 py-1.5 text-[11.5px] text-[#cfd4e6]">
                    <strong className="text-white">Tujuan:</strong> {feat.goal}
                  </p>
                )}

                {feat.sub_features.length > 0 && (
                  <div className="mt-3">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#6e7285]">
                      Sub-Fitur
                    </span>
                    <div className="mt-1.5 space-y-1.5">
                      {feat.sub_features.map((sf, si) => {
                        const sfName = typeof sf === "string" ? sf : sf.name;
                        const sfDesc = typeof sf === "string" ? "" : sf.description;
                        return (
                          <div
                            key={si}
                            className="rounded-lg border border-white/8 bg-white/[0.02] px-2.5 py-1.5 text-[11.5px]"
                          >
                            <span className="font-medium text-white">{sfName}</span>
                            {sfDesc && <span className="block text-[11px] text-[#8d92a6]">{sfDesc}</span>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {feat.done_when.length > 0 && (
                  <div className="mt-3 border-t border-white/8 pt-2.5">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-300/80">
                      Selesai Bila
                    </span>
                    <ul className="mt-1.5 space-y-1 text-[11.5px] text-[#a5a8b8]">
                      {feat.done_when.map((dw, di) => (
                        <li key={di} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400/80" />
                          <span>{dw}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {onJumpToRoadmap && (
                  <button
                    type="button"
                    onClick={() => onJumpToRoadmap(feat.name)}
                    className="mt-3 self-start font-mono text-[11px] text-[var(--accent)] hover:underline"
                  >
                    Inspeksi fitur di Roadmap -&gt;
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* 3. Requirements & NFR */}
        <section id="prd-requirements" className="glass-panel scroll-mt-6 rounded-2xl p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
                Bagian 3
              </span>
              <h3 className="text-base font-semibold text-white">Requirements &amp; Kriteria Terukur</h3>
            </div>
            <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-0.5 text-xs">
              {(["all", "mvp", "v2"] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setReqScope(sc)}
                  className={`rounded-lg px-2.5 py-1 font-mono text-[11px] uppercase transition ${
                    reqScope === sc ? "bg-white/14 text-white" : "text-[#8d92a6] hover:text-white"
                  }`}
                >
                  {sc === "all" ? `Semua (${prd.requirements.length})` : sc}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {filteredReqs.map((r) => (
              <div key={r.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-medium text-[var(--accent)]">{r.id}</span>
                  <strong className="text-sm text-white">{r.title}</strong>
                  <span className="ml-auto rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] uppercase text-[#a5a8b8]">
                    {r.scope} · {r.priority}
                  </span>
                </div>
                {r.description && <p className="mt-1 text-xs text-[#a5a8b8]">{r.description}</p>}
                {r.acceptance_criteria.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-white/8 pt-2 text-[11.5px] text-[#cfd4e6]">
                    {r.acceptance_criteria.map((ac, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <ListChecks className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--teal)]" />
                        <span>{ac}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          {prd.non_functional.length > 0 && (
            <div className="mt-5">
              <h4 className="mb-2.5 font-mono text-[11px] uppercase tracking-wider text-[#8d92a6]">
                Non-Functional Targets (NFR)
              </h4>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {prd.non_functional.map((nfr) => (
                  <div key={nfr.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[var(--teal)]">{nfr.id}</span>
                      <span className="rounded-full bg-white/8 px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                        {nfr.category}
                      </span>
                    </div>
                    <strong className="mt-1 block text-xs text-white">{nfr.title}</strong>
                    <p className="mt-0.5 text-xs text-[#a5a8b8]">{nfr.target}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 4. User Flows & Sequence Diagram */}
        <section id="prd-flows" className="glass-panel scroll-mt-6 rounded-2xl p-6">
          <div className="mb-4">
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
              Bagian 4
            </span>
            <h3 className="text-base font-semibold text-white">Alur Pengguna &amp; Diagram Sequence</h3>
          </div>

          {sequenceCode && (
            <div className="mb-5">
              <MermaidDiagram
                title="Sequence Diagram Alur Sistem"
                subtitle="Dibangkitkan otomatis & valid secara sintaks dari User Flows PRD"
                code={sequenceCode}
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {prd.flows.map((flow, idx) => (
              <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-white">{flow.name}</strong>
                  <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[var(--accent)]">
                    {flow.actor} · {flow.phase_ref}
                  </span>
                </div>
                <ol className="mt-3 space-y-1.5 text-xs text-[#a5a8b8]">
                  {flow.steps.map((st, si) => (
                    <li key={si} className="flex items-start gap-2">
                      <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-white/10 font-mono text-[10px] text-white">
                        {si + 1}
                      </span>
                      <span>{st}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Arsitektur & Tech Stack */}
        <section id="prd-architecture" className="glass-panel scroll-mt-6 rounded-2xl p-6">
          <div className="mb-4 flex items-center gap-2">
            <Layers className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
                Bagian 5
              </span>
              <h3 className="text-base font-semibold text-white">Arsitektur &amp; Keputusan Tech Stack</h3>
            </div>
          </div>

          {prd.architecture_summary && (
            <p className="mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs leading-relaxed text-[#cfd4e6]">
              {prd.architecture_summary}
            </p>
          )}

          {prd.tech_stack.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-white/[0.04] font-mono text-[10.5px] uppercase text-[#8d92a6]">
                  <tr>
                    <th className="px-3.5 py-2.5">Layer</th>
                    <th className="px-3.5 py-2.5">Keputusan</th>
                    <th className="px-3.5 py-2.5">Alasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {prd.tech_stack.map((ts, idx) => (
                    <tr key={idx} className="hover:bg-white/[0.02]">
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] text-[var(--accent)]">
                        {ts.layer}
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-white">{ts.decision}</td>
                      <td className="px-3.5 py-2.5 text-[#a5a8b8]">
                        {ts.rationale}
                        {ts.alternatives_rejected.length > 0 && (
                          <span className="mt-1 block font-mono text-[10.5px] text-[#6e7285]">
                            Ditolak: {ts.alternatives_rejected.join(", ")}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 6. Skema Data & Diagram ERD (Adaptif LocalStorage vs Database) */}
        <section id="prd-schema" className="glass-panel scroll-mt-6 rounded-2xl p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
                Bagian 6
              </span>
              <h3 className="text-base font-semibold text-white">
                {prd.storage_mode === "local_storage"
                  ? "Local Storage Schema (Tanpa Backend)"
                  : "Skema Database & Diagram ERD"}
              </h3>
            </div>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10.5px] text-[#a5a8b8]">
              mode: {prd.storage_mode}
            </span>
          </div>

          {erdCode && (
            <div className="mb-5">
              <MermaidDiagram
                title="Entity-Relationship Diagram (ERD)"
                subtitle={`${prd.data_schema.length} tabel / entitas tervalidasi dengan relasi`}
                code={erdCode}
              />
            </div>
          )}

          {prd.data_schema.length > 0 && (
            <div className="grid grid-cols-1 gap-4">
              {prd.data_schema.map((entity) => (
                <div key={entity.entity} className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.025]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-white/[0.03] px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <Database className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <strong className="font-mono text-xs text-white">{entity.entity}</strong>
                    </div>
                    {entity.description && <span className="text-[11px] text-[#8d92a6]">{entity.description}</span>}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="font-mono text-[10px] uppercase text-[#6e7285]">
                        <tr className="border-b border-white/8">
                          <th className="px-4 py-2">Kolom</th>
                          <th className="px-4 py-2">Tipe</th>
                          <th className="px-4 py-2">Constraint</th>
                          <th className="px-4 py-2">Catatan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6">
                        {entity.fields.map((f, fi) => (
                          <tr key={fi}>
                            <td className="px-4 py-1.5 font-mono text-[11.5px] text-white">{f.name}</td>
                            <td className="px-4 py-1.5 font-mono text-[11px] text-[var(--teal)]">{f.type}</td>
                            <td className="px-4 py-1.5 font-mono text-[10.5px] text-[#a5a8b8]">{f.constraints || "-"}</td>
                            <td className="px-4 py-1.5 text-[11.5px] text-[#8d92a6]">{f.note || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {entity.relations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-white/8 px-4 py-2">
                      <GitBranch className="h-3 w-3 text-[#6e7285]" />
                      {entity.relations.map((rel, ri) => (
                        <span
                          key={ri}
                          className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-[#cfd4e6]"
                        >
                          {rel.type} -&gt; {rel.target} {rel.via ? `(${rel.via})` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {prd.local_storage_schema.length > 0 && (
            <div className={prd.data_schema.length > 0 ? "mt-5" : ""}>
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-white">
                <HardDrive className="h-3.5 w-3.5 text-[var(--teal)]" />
                <span>Skema Penyimpanan Lokal (localStorage / IndexedDB)</span>
              </div>
              <div className="space-y-3">
                {prd.local_storage_schema.map((ls, idx) => (
                  <div key={idx} className="rounded-xl border border-teal-400/20 bg-teal-500/[0.04] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <code className="rounded-lg border border-teal-400/30 bg-teal-500/15 px-2.5 py-0.5 font-mono text-xs text-teal-200">
                        {ls.key}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(prettyJson(ls.sample_json));
                          onToast?.(`Payload ${ls.key} tersalin`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 text-[11px] text-[#a5a8b8] hover:text-white"
                      >
                        <Copy className="h-3 w-3" />
                        <span>Salin JSON</span>
                      </button>
                    </div>
                    {ls.description && <p className="mt-1.5 text-xs text-[#a5a8b8]">{ls.description}</p>}
                    <pre className="mt-2.5 max-h-52 overflow-auto rounded-xl border border-white/8 bg-black/40 p-3 font-mono text-[11px] text-[#cfd4e6]">
                      {prettyJson(ls.sample_json)}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          )}

          {prd.data_schema.length === 0 && prd.local_storage_schema.length === 0 && (
            <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs text-[#a5a8b8]">
              Aplikasi ini bersifat stateless — tidak membutuhkan tabel database maupun penyimpanan lokal persisten.
            </p>
          )}
        </section>

        {/* 7. Kontrak API & Folder Tree */}
        <section id="prd-api-folder" className="glass-panel scroll-mt-6 rounded-2xl p-6">
          <div className="mb-4">
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
              Bagian 7
            </span>
            <h3 className="text-base font-semibold text-white">Kontrak API &amp; Struktur Folder Proyek</h3>
          </div>

          {prd.api_contracts.length > 0 && (
            <div className="mb-6">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-white">
                <Network className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>API Contracts ({prd.api_contracts.length} endpoint)</span>
              </div>
              <div className="space-y-2">
                {prd.api_contracts.map((api, idx) => {
                  const open = expandedApi === idx;
                  return (
                    <div
                      key={`${api.method}-${api.path}-${idx}`}
                      className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.025]"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedApi(open ? null : idx)}
                        className="flex w-full flex-wrap items-center gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-white/[0.03]"
                      >
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                            METHOD_STYLE[api.method] || "border-white/15 bg-white/10 text-white"
                          }`}
                        >
                          {api.method}
                        </span>
                        <code className="font-mono text-xs text-white">{api.path}</code>
                        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                          auth: {api.auth}
                        </span>
                        {api.feature_ref && (
                          <span className="hidden rounded-full bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-[#8d92a6] sm:inline">
                            {api.feature_ref}
                          </span>
                        )}
                        <span className="ml-auto text-[#6e7285]">
                          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </span>
                      </button>

                      {open && (
                        <div className="space-y-3 border-t border-white/8 bg-black/25 px-4 py-3 text-xs">
                          {api.summary && <p className="text-[#cfd4e6]">{api.summary}</p>}
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            {api.request_body && (
                              <div>
                                <span className="mb-1 block font-mono text-[10px] uppercase text-[#8d92a6]">
                                  Request Body
                                </span>
                                <pre className="max-h-44 overflow-auto rounded-lg border border-white/8 bg-black/45 p-2.5 font-mono text-[11px] text-[#cfd4e6]">
                                  {prettyJson(api.request_body)}
                                </pre>
                              </div>
                            )}
                            {api.response_sample && (
                              <div className={api.request_body ? "" : "md:col-span-2"}>
                                <span className="mb-1 block font-mono text-[10px] uppercase text-emerald-300/80">
                                  Response Sample
                                </span>
                                <pre className="max-h-44 overflow-auto rounded-lg border border-white/8 bg-black/45 p-2.5 font-mono text-[11px] text-emerald-200/90">
                                  {prettyJson(api.response_sample)}
                                </pre>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hierarchical Folder Tree */}
          {folderNodes.length > 0 && (
            <div>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <FolderOpen className="h-3.5 w-3.5 text-[var(--teal)]" />
                  <span>Struktur Folder &amp; File Target ({prd.folder_tree.length} entri)</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyFolderTree()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-[#a5a8b8] transition hover:bg-white/10 hover:text-white"
                >
                  {copiedTree ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedTree ? "Tersalin" : "Salin Tree"}</span>
                </button>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0b0d16]/90 p-3.5">
                <FolderTreeList nodes={folderNodes} depth={0} />
              </div>
            </div>
          )}
        </section>

        {/* 8. Risiko & Metrik Sukses */}
        {(prd.risks.length > 0 || prd.metrics.length > 0) && (
          <section id="prd-risks" className="glass-panel scroll-mt-6 rounded-2xl p-6">
            <div className="mb-4">
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
                Bagian 8
              </span>
              <h3 className="text-base font-semibold text-white">Mitigasi Risiko &amp; Metrik Sukses</h3>
            </div>

            {prd.metrics.length > 0 && (
              <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                {prd.metrics.map((m, idx) => (
                  <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                    <span className="font-mono text-[10px] uppercase text-[#8d92a6]">{m.name}</span>
                    <strong className="mt-1 block text-sm text-white">{m.target}</strong>
                  </div>
                ))}
              </div>
            )}

            {prd.risks.length > 0 && (
              <div className="space-y-2">
                {prd.risks.map((r, idx) => (
                  <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-medium text-white">
                        <AlertTriangle
                          className={`h-3.5 w-3.5 shrink-0 ${
                            r.impact === "high"
                              ? "text-rose-400"
                              : r.impact === "medium"
                                ? "text-amber-400"
                                : "text-emerald-400"
                          }`}
                        />
                        <span>{r.risk}</span>
                      </div>
                      <span className="rounded-full bg-white/8 px-2 py-0.5 font-mono text-[10px] uppercase text-[#a5a8b8]">
                        impact: {r.impact}
                      </span>
                    </div>
                    {r.mitigation && (
                      <p className="mt-1.5 pl-5 text-[#a5a8b8]">
                        <strong className="text-[#cfd4e6]">Mitigasi:</strong> {r.mitigation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function FolderTreeList({ nodes, depth }: { nodes: FolderTreeNode[]; depth: number }) {
  return (
    <ul className={depth > 0 ? "ml-4 border-l border-white/10 pl-3" : "space-y-0.5"}>
      {nodes.map((node) => (
        <li key={node.fullPath} className="py-0.5">
          <div className="flex flex-wrap items-baseline gap-2 rounded-lg px-1.5 py-0.5 hover:bg-white/[0.04]">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs">
              {node.isDir ? (
                <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              ) : (
                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--teal)]" />
              )}
              <span className={node.isDir ? "font-medium text-white" : "text-[#e1e5f5]"}>
                {node.name}
                {node.isDir ? "/" : ""}
              </span>
            </span>
            {node.purpose && (
              <span className="text-[11px] text-[#8d92a6]">— {node.purpose}</span>
            )}
          </div>
          {node.children.length > 0 && <FolderTreeList nodes={node.children} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  );
}
