"use client";

import { memo, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Boxes,
  Check,
  CheckCircle2,
  Database,
  Layers,
  Pencil,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  X
} from "lucide-react";
import type { PrdDoc, TasksDoc } from "@/lib/plan-engine/schema";
import { computeFeatureTaskStats } from "./prd-helpers";

interface SectionProps {
  prd: PrdDoc;
  tasksDoc?: TasksDoc | null;
  isDay: boolean;
  onJumpToRoadmap?: (featureName?: string) => void;
  onSavePrd?: (nextPrd: PrdDoc) => void;
}

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const PrdOverviewSection = memo(function PrdOverviewSection({
  prd,
  isDay,
  onSavePrd
}: SectionProps) {
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const subCardCls = isDay
    ? "border-[#0f172a]/[0.08] bg-[#f8fafc]/80"
    : "border-white/[0.08] bg-white/[0.025]";
  const inputCls = isDay
    ? "w-full rounded-xl border border-[#0f172a]/[0.12] bg-white px-3 py-2 text-xs text-[#0f172a] outline-none focus:border-[#2563eb]"
    : "w-full rounded-xl border border-white/14 bg-[#080a0f] px-3 py-2 text-xs text-white outline-none focus:border-white/30";

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({
    project_name: prd.project_name,
    one_liner: prd.one_liner,
    summary: prd.summary,
    first_win: prd.first_win,
    problemStatement: prd.problem?.statement || "",
    problemWho: prd.problem?.who || "",
    goalsText: prd.goals.join("\n"),
    nonGoalsText: prd.non_goals.join("\n")
  });

  function openEdit() {
    setDraft({
      project_name: prd.project_name,
      one_liner: prd.one_liner,
      summary: prd.summary,
      first_win: prd.first_win,
      problemStatement: prd.problem?.statement || "",
      problemWho: prd.problem?.who || "",
      goalsText: prd.goals.join("\n"),
      nonGoalsText: prd.non_goals.join("\n")
    });
    setEditing(true);
  }

  function saveEdit() {
    if (!onSavePrd) return;
    onSavePrd({
      ...prd,
      project_name: draft.project_name.trim() || prd.project_name,
      one_liner: draft.one_liner.trim(),
      summary: draft.summary.trim(),
      first_win: draft.first_win.trim(),
      problem: {
        ...prd.problem,
        statement: draft.problemStatement.trim(),
        who: draft.problemWho.trim()
      },
      goals: splitLines(draft.goalsText),
      non_goals: splitLines(draft.nonGoalsText)
    });
    setEditing(false);
  }

  const schemaCount = prd.data_schema.length + prd.local_storage_schema.length;

  return (
    <section id="prd-overview" className="scroll-mt-6 space-y-4">
      {/* Dynamic Domain Hero Card */}
      <div
        className={`${cardCls} relative overflow-hidden rounded-[22px] p-5 sm:p-6`}
        style={{
          backgroundImage: isDay
            ? "radial-gradient(ellipse 64% 95% at 96% 0%, rgba(37,99,235,0.08) 0%, transparent 70%)"
            : "radial-gradient(ellipse 64% 95% at 96% 0%, rgba(56,189,248,0.11) 0%, transparent 70%)"
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                  isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
                }`}
              >
                SECTION 01
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${
                  isDay
                    ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                    : "border-sky-400/30 bg-sky-500/12 text-sky-300"
                }`}
              >
                <Database className="h-3 w-3" />
                <span>storage: {prd.storage_mode}</span>
              </span>
              {prd.starter_note && prd.starter_note.toLowerCase() !== "tidak ada" && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${
                    isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span>{prd.starter_note}</span>
                </span>
              )}
            </div>

            <h2
              className={`font-display mt-3 text-[22px] font-bold tracking-[-0.025em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              {prd.project_name}
            </h2>
            {prd.one_liner && (
              <p className={`mt-1 text-sm ${isDay ? "text-[#334155]" : "text-slate-200"}`}>
                {prd.one_liner}
              </p>
            )}
            {prd.summary && (
              <p
                className={`mt-2.5 max-w-3xl text-xs leading-relaxed ${
                  isDay ? "text-[#475569]" : "text-slate-400"
                }`}
              >
                {prd.summary}
              </p>
            )}
          </div>

          {onSavePrd && !editing && (
            <button
              type="button"
              onClick={openEdit}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                  : "border-white/14 bg-white/[0.05] text-slate-200 hover:bg-white/12 hover:text-white"
              }`}
            >
              <Pencil className="h-3 w-3" />
              <span>Edit Overview</span>
            </button>
          )}
        </div>

        {/* Inline Edit Drawer for Overview */}
        {editing && (
          <div
            className={`mt-4 space-y-3 rounded-2xl border p-4 ${
              isDay
                ? "border-blue-200 bg-blue-50/45"
                : "border-sky-400/25 bg-[#0a0d16]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] ${
                  isDay ? "text-[#1d4ed8]" : "text-sky-300"
                }`}
              >
                Edit Manual Overview PRD
              </span>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className={isDay ? "text-[#64748b] hover:text-[#0f172a]" : "text-slate-400 hover:text-white"}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>Nama Proyek</span>
                <input
                  value={draft.project_name}
                  onChange={(e) => setDraft((d) => ({ ...d, project_name: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className="block">
                <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>Target Pengguna (Who)</span>
                <input
                  value={draft.problemWho}
                  onChange={(e) => setDraft((d) => ({ ...d, problemWho: e.target.value }))}
                  className={inputCls}
                />
              </label>
            </div>
            <label className="block">
              <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>One-Liner</span>
              <input
                value={draft.one_liner}
                onChange={(e) => setDraft((d) => ({ ...d, one_liner: e.target.value }))}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>Ringkasan Produk</span>
              <textarea
                rows={2}
                value={draft.summary}
                onChange={(e) => setDraft((d) => ({ ...d, summary: e.target.value }))}
                className={inputCls}
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>Masalah Inti</span>
                <textarea
                  rows={2}
                  value={draft.problemStatement}
                  onChange={(e) => setDraft((d) => ({ ...d, problemStatement: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className="block">
                <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>First Win (Solusi Utama)</span>
                <textarea
                  rows={2}
                  value={draft.first_win}
                  onChange={(e) => setDraft((d) => ({ ...d, first_win: e.target.value }))}
                  className={inputCls}
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                  Target Produk / Goals (1 baris = 1 poin)
                </span>
                <textarea
                  rows={3}
                  value={draft.goalsText}
                  onChange={(e) => setDraft((d) => ({ ...d, goalsText: e.target.value }))}
                  className={inputCls}
                />
              </label>
              <label className="block">
                <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                  Non-Goals MVP (1 baris = 1 poin)
                </span>
                <textarea
                  rows={3}
                  value={draft.nonGoalsText}
                  onChange={(e) => setDraft((d) => ({ ...d, nonGoalsText: e.target.value }))}
                  className={inputCls}
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className={`h-8 rounded-full border px-3.5 text-xs font-medium ${
                  isDay
                    ? "border-[#0f172a]/[0.12] bg-white text-[#475569]"
                    : "border-white/14 bg-white/[0.04] text-slate-300"
                }`}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={saveEdit}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-semibold ${
                  isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                <span>Simpan Overview</span>
              </button>
            </div>
          </div>
        )}

        {/* 4-Metric Hairline Overview Strip (100% Real PRD Counts) */}
        <div
          className={`mt-5 grid grid-cols-2 divide-x overflow-hidden rounded-2xl border sm:grid-cols-4 ${
            isDay
              ? "divide-[#0f172a]/[0.07] border-[#0f172a]/[0.08] bg-[#f8fafc]"
              : "divide-white/[0.07] border-white/[0.08] bg-white/[0.02]"
          }`}
        >
          {[
            { label: "Fitur Inti", value: prd.features.length, sub: "katalog produk" },
            { label: "Requirements", value: prd.requirements.length, sub: `${prd.non_functional.length} NFR` },
            { label: "Entitas Data", value: schemaCount, sub: prd.storage_mode },
            { label: "API & File", value: prd.api_contracts.length, sub: `${prd.folder_tree.length} entri folder` }
          ].map((k) => (
            <div key={k.label} className="px-4 py-3">
              <span
                className={`block font-mono text-[9.5px] uppercase tracking-[0.1em] ${
                  isDay ? "text-[#64748b]" : "text-slate-500"
                }`}
              >
                {k.label}
              </span>
              <strong
                className={`mt-0.5 block font-mono text-xl font-bold ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
              >
                {k.value}
              </strong>
              <span className={`font-mono text-[10px] ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                {k.sub}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Problem Statement & Proposed First Win Split */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {prd.problem?.statement && (
          <div className={`${cardCls} rounded-[22px] p-5`}>
            <span
              className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-rose-700" : "text-rose-300"
              }`}
            >
              Problem Statement {prd.problem.who ? `· ${prd.problem.who}` : ""}
            </span>
            <p
              className={`mt-2 text-xs leading-relaxed ${
                isDay ? "text-[#0f172a]" : "text-slate-100"
              }`}
            >
              {prd.problem.statement}
            </p>
            {prd.problem.current_alternatives.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className={`text-[11px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
                  Alternatif saat ini:
                </span>
                {prd.problem.current_alternatives.map((alt, i) => (
                  <span
                    key={i}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                      isDay
                        ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#334155]"
                        : "border-white/10 bg-white/[0.04] text-slate-300"
                    }`}
                  >
                    {alt}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {prd.first_win && (
          <div
            className={`${cardCls} rounded-[22px] p-5 ${
              prd.problem?.statement ? "" : "md:col-span-2"
            }`}
          >
            <div
              className={`flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-[#1d4ed8]" : "text-emerald-300"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Kemenangan Pertama (First Win / Solusi)</span>
            </div>
            <p
              className={`mt-2 text-xs leading-relaxed ${
                isDay ? "text-[#0f172a]" : "text-slate-100"
              }`}
            >
              {prd.first_win}
            </p>
          </div>
        )}
      </div>

      {/* Goals & Non-Goals Split */}
      {(prd.goals.length > 0 || prd.non_goals.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {prd.goals.length > 0 && (
            <div className={`${cardCls} rounded-[22px] p-5`}>
              <div
                className={`mb-2.5 flex items-center gap-1.5 text-xs font-semibold ${
                  isDay ? "text-emerald-700" : "text-emerald-300"
                }`}
              >
                <Target className="h-3.5 w-3.5" />
                <span>Target Produk (Goals)</span>
              </div>
              <ul className={`space-y-1.5 text-xs ${isDay ? "text-[#334155]" : "text-slate-200"}`}>
                {prd.goals.map((g, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {prd.non_goals.length > 0 && (
            <div className={`${cardCls} rounded-[22px] p-5`}>
              <div
                className={`mb-2.5 flex items-center gap-1.5 text-xs font-semibold ${
                  isDay ? "text-[#475569]" : "text-slate-300"
                }`}
              >
                <Boxes className="h-3.5 w-3.5" />
                <span>Di Luar Scope MVP (Non-Goals)</span>
              </div>
              <ul className={`space-y-1.5 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                {prd.non_goals.map((ng, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        isDay ? "bg-[#94a3b8]" : "bg-slate-600"
                      }`}
                    />
                    <span>{ng}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Personas */}
      {prd.personas.length > 0 && (
        <div className={`${cardCls} rounded-[22px] p-5`}>
          <div
            className={`mb-3 flex items-center gap-2 text-xs font-semibold ${
              isDay ? "text-[#0f172a]" : "text-white"
            }`}
          >
            <Users className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
            <span>Persona Pengguna ({prd.personas.length})</span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {prd.personas.map((p, idx) => (
              <div key={idx} className={`rounded-2xl border p-4 ${subCardCls}`}>
                <div className="flex items-center justify-between gap-2">
                  <strong className={`text-sm ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                    {p.name}
                  </strong>
                  {p.role && (
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                        isDay
                          ? "border-[#0f172a]/[0.09] bg-white text-[#475569]"
                          : "border-white/10 bg-white/[0.05] text-slate-300"
                      }`}
                    >
                      {p.role}
                    </span>
                  )}
                </div>
                {p.goals.length > 0 && (
                  <div className="mt-2.5">
                    <span
                      className={`font-mono text-[10px] font-semibold uppercase ${
                        isDay ? "text-emerald-700" : "text-emerald-300"
                      }`}
                    >
                      Tujuan
                    </span>
                    <ul
                      className={`mt-1 space-y-1 text-xs ${
                        isDay ? "text-[#334155]" : "text-slate-300"
                      }`}
                    >
                      {p.goals.map((g, gi) => (
                        <li key={gi}>· {g}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {p.pains.length > 0 && (
                  <div className="mt-2.5">
                    <span
                      className={`font-mono text-[10px] font-semibold uppercase ${
                        isDay ? "text-rose-700" : "text-rose-300"
                      }`}
                    >
                      Hambatan
                    </span>
                    <ul
                      className={`mt-1 space-y-1 text-xs ${
                        isDay ? "text-[#475569]" : "text-slate-400"
                      }`}
                    >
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
  );
});

export const PrdFeaturesSection = memo(function PrdFeaturesSection({
  prd,
  tasksDoc,
  isDay,
  onJumpToRoadmap,
  onSavePrd
}: SectionProps) {
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const [query, setQuery] = useState("");
  const [phaseFilter, setPhaseFilter] = useState("all");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    summary: "",
    goal: "",
    phase: "",
    priority: "high" as "high" | "medium" | "low",
    doneWhenText: ""
  });

  const phases = useMemo(() => {
    const uniq = Array.from(new Set(prd.features.map((f) => f.phase || "Fase 1")));
    return uniq;
  }, [prd.features]);

  const indexedFeatures = useMemo(
    () =>
      prd.features
        .map((feat, idx) => ({
          feat,
          idx,
          stats: computeFeatureTaskStats(feat.name, tasksDoc)
        }))
        .filter(({ feat }) => {
          const matchesPhase = phaseFilter === "all" || (feat.phase || "Fase 1") === phaseFilter;
          const q = query.trim().toLowerCase();
          const matchesQ =
            !q ||
            feat.name.toLowerCase().includes(q) ||
            feat.summary.toLowerCase().includes(q) ||
            feat.id.toLowerCase().includes(q);
          return matchesPhase && matchesQ;
        }),
    [prd.features, tasksDoc, phaseFilter, query]
  );

  const safeSelected =
    indexedFeatures.find((item) => item.idx === selectedIdx) || indexedFeatures[0] || null;

  function startEditFeature(idx: number) {
    const f = prd.features[idx];
    if (!f) return;
    setDraft({
      name: f.name,
      summary: f.summary,
      goal: f.goal,
      phase: f.phase,
      priority: f.priority,
      doneWhenText: f.done_when.join("\n")
    });
    setEditingIdx(idx);
  }

  function saveEditFeature() {
    if (editingIdx === null || !onSavePrd) return;
    const nextFeatures = prd.features.map((f, i) =>
      i === editingIdx
        ? {
            ...f,
            name: draft.name.trim() || f.name,
            summary: draft.summary.trim(),
            goal: draft.goal.trim(),
            phase: draft.phase.trim() || f.phase,
            priority: draft.priority,
            done_when: splitLines(draft.doneWhenText)
          }
        : f
    );
    onSavePrd({ ...prd, features: nextFeatures });
    setEditingIdx(null);
  }

  const inputCls = isDay
    ? "w-full rounded-xl border border-[#0f172a]/[0.12] bg-white px-3 py-1.5 text-xs text-[#0f172a] outline-none focus:border-[#2563eb]"
    : "w-full rounded-xl border border-white/14 bg-[#080a0f] px-3 py-1.5 text-xs text-white outline-none focus:border-white/30";

  function statusTone(label: string) {
    if (label === "Selesai") {
      return isDay
        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
        : "border-emerald-400/30 bg-emerald-500/14 text-emerald-300";
    }
    if (label === "Dikerjakan") {
      return isDay
        ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
        : "border-sky-400/30 bg-sky-500/14 text-sky-300";
    }
    if (label === "Terkendala") {
      return isDay
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-amber-400/30 bg-amber-500/14 text-amber-300";
    }
    return isDay
      ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]"
      : "border-white/10 bg-white/[0.04] text-slate-400";
  }

  return (
    <section id="prd-features" className="scroll-mt-6 space-y-4">
      <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
              }`}
            >
              SECTION 02
            </span>
            <h3
              className={`font-display mt-2 text-lg font-bold tracking-[-0.02em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Core Features &amp; Feature Inspector
            </h3>
            <p className={`mt-0.5 text-xs ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
              Status fitur dihitung langsung dari progres task nyata di Plan Studio.
            </p>
          </div>

          {onJumpToRoadmap && (
            <button
              type="button"
              onClick={() => onJumpToRoadmap()}
              className={`inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs font-medium transition ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                  : "border-white/12 bg-white/[0.05] text-slate-300 hover:bg-white/12 hover:text-white"
              }`}
            >
              <span>Buka Graph Roadmap</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Search & Phase Filters */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search
              className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                isDay ? "text-[#64748b]" : "text-slate-500"
              }`}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari fitur..."
              className={`h-8 w-full rounded-full border pl-8 pr-3 text-xs outline-none ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#0f172a] placeholder-[#94a3b8] focus:border-[#2563eb] focus:bg-white"
                  : "border-white/10 bg-[#080a0f] text-white placeholder-slate-500 focus:border-white/25"
              }`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {["all", ...phases].map((ph) => {
              const active = phaseFilter === ph;
              return (
                <button
                  key={ph}
                  type="button"
                  onClick={() => setPhaseFilter(ph)}
                  className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-medium transition ${
                    active
                      ? isDay
                        ? "bg-[#0f172a] text-white"
                        : "bg-white text-[#090b10]"
                      : isDay
                        ? "border border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569] hover:text-[#0f172a]"
                        : "border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  }`}
                >
                  {ph === "all" ? `Semua (${prd.features.length})` : ph}
                </button>
              );
            })}
          </div>
        </div>

        {/* Catalog (Left 7/12) + Feature Inspector (Right 5/12) */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="grid grid-cols-1 gap-2.5 self-start sm:grid-cols-2 lg:col-span-7">
            {indexedFeatures.map(({ feat, idx, stats }) => {
              const active = safeSelected?.idx === idx;
              return (
                <button
                  key={feat.id || `${feat.name}-${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedIdx(idx);
                    setEditingIdx(null);
                  }}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition ${
                    active
                      ? isDay
                        ? "border-[#2563eb] bg-blue-50/55 shadow-[0_4px_14px_rgba(37,99,235,0.08)]"
                        : "border-emerald-400/45 bg-emerald-500/[0.07]"
                      : isDay
                        ? "border-[#0f172a]/[0.08] bg-[#f8fafc]/75 hover:border-[#0f172a]/20 hover:bg-white"
                        : "border-white/[0.08] bg-white/[0.025] hover:border-white/18"
                  }`}
                >
                  <div className="flex w-full items-start justify-between gap-2">
                    <span
                      className={`font-mono text-[10.5px] font-semibold ${
                        isDay ? "text-[#1d4ed8]" : "text-sky-300"
                      }`}
                    >
                      {feat.id || `F-${String(idx + 1).padStart(2, "0")}`}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-medium ${statusTone(
                        stats.statusLabel
                      )}`}
                    >
                      {stats.statusLabel}
                    </span>
                  </div>
                  <strong
                    className={`mt-1.5 text-[13.5px] font-semibold ${
                      isDay ? "text-[#0f172a]" : "text-white"
                    }`}
                  >
                    {feat.name}
                  </strong>
                  <p
                    className={`mt-1 line-clamp-2 text-[11.5px] leading-relaxed ${
                      isDay ? "text-[#475569]" : "text-slate-400"
                    }`}
                  >
                    {feat.summary || feat.goal}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    <span
                      className={`rounded-md px-1.5 py-0.5 ${
                        isDay
                          ? "bg-white text-[#475569] ring-1 ring-[#0f172a]/[0.08]"
                          : "bg-white/[0.06] text-slate-300"
                      }`}
                    >
                      {feat.phase}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 uppercase ${
                        feat.priority === "high"
                          ? isDay
                            ? "bg-rose-50 text-rose-700"
                            : "bg-rose-500/14 text-rose-300"
                          : isDay
                            ? "bg-[#f1f5f9] text-[#475569]"
                            : "bg-white/[0.05] text-slate-400"
                      }`}
                    >
                      {feat.priority}
                    </span>
                    {stats.total > 0 && (
                      <span className={isDay ? "ml-auto text-[#64748b]" : "ml-auto text-slate-500"}>
                        {stats.done}/{stats.total} task
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Feature Inspector */}
          <aside className="lg:col-span-5">
            {safeSelected ? (
              <div
                className={`rounded-2xl border p-4 sm:p-5 ${
                  isDay
                    ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                    : "border-white/10 bg-[#080a0f]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          isDay ? "text-[#1d4ed8]" : "text-sky-300"
                        }`}
                      >
                        {safeSelected.feat.id || `F-${String(safeSelected.idx + 1).padStart(2, "0")}`}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-medium ${statusTone(
                          safeSelected.stats.statusLabel
                        )}`}
                      >
                        {safeSelected.stats.statusLabel}
                      </span>
                    </div>
                    <h4
                      className={`mt-1.5 text-[15px] font-semibold ${
                        isDay ? "text-[#0f172a]" : "text-white"
                      }`}
                    >
                      {safeSelected.feat.name}
                    </h4>
                  </div>
                  {onSavePrd && editingIdx !== safeSelected.idx && (
                    <button
                      type="button"
                      onClick={() => startEditFeature(safeSelected.idx)}
                      className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium ${
                        isDay
                          ? "border-[#0f172a]/[0.10] bg-white text-[#334155] hover:text-[#0f172a]"
                          : "border-white/12 bg-white/[0.05] text-slate-300 hover:text-white"
                      }`}
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>

                {editingIdx === safeSelected.idx ? (
                  <div className="mt-3 space-y-2.5">
                    <input
                      value={draft.name}
                      onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                      placeholder="Nama fitur"
                      className={inputCls}
                    />
                    <textarea
                      rows={2}
                      value={draft.summary}
                      onChange={(e) => setDraft((d) => ({ ...d, summary: e.target.value }))}
                      placeholder="Ringkasan fitur"
                      className={inputCls}
                    />
                    <textarea
                      rows={2}
                      value={draft.goal}
                      onChange={(e) => setDraft((d) => ({ ...d, goal: e.target.value }))}
                      placeholder="Tujuan fitur"
                      className={inputCls}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={draft.phase}
                        onChange={(e) => setDraft((d) => ({ ...d, phase: e.target.value }))}
                        placeholder="Fase (mis. Fase 1)"
                        className={inputCls}
                      />
                      <select
                        value={draft.priority}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            priority: e.target.value as "high" | "medium" | "low"
                          }))
                        }
                        className={inputCls}
                      >
                        <option value="high">high</option>
                        <option value="medium">medium</option>
                        <option value="low">low</option>
                      </select>
                    </div>
                    <textarea
                      rows={3}
                      value={draft.doneWhenText}
                      onChange={(e) => setDraft((d) => ({ ...d, doneWhenText: e.target.value }))}
                      placeholder="Kriteria selesai (1 baris = 1 poin)"
                      className={inputCls}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingIdx(null)}
                        className={`h-7 rounded-full border px-3 text-[11px] ${
                          isDay ? "border-[#0f172a]/12 bg-white text-[#475569]" : "border-white/12 text-slate-300"
                        }`}
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={saveEditFeature}
                        className={`h-7 rounded-full px-3 text-[11px] font-semibold ${
                          isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
                        }`}
                      >
                        Simpan
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p
                      className={`mt-2 text-xs leading-relaxed ${
                        isDay ? "text-[#334155]" : "text-slate-300"
                      }`}
                    >
                      {safeSelected.feat.summary || safeSelected.feat.goal}
                    </p>
                    {safeSelected.feat.goal &&
                      safeSelected.feat.summary &&
                      safeSelected.feat.goal !== safeSelected.feat.summary && (
                        <p
                          className={`mt-2.5 rounded-xl border p-2.5 text-[11.5px] ${
                            isDay
                              ? "border-[#0f172a]/[0.07] bg-white text-[#334155]"
                              : "border-white/[0.08] bg-white/[0.03] text-slate-300"
                          }`}
                        >
                          <strong className={isDay ? "text-[#0f172a]" : "text-white"}>Tujuan:</strong>{" "}
                          {safeSelected.feat.goal}
                        </p>
                      )}

                    {safeSelected.feat.sub_features.length > 0 && (
                      <div className="mt-3.5">
                        <span
                          className={`font-mono text-[10px] font-semibold uppercase tracking-[0.1em] ${
                            isDay ? "text-[#64748b]" : "text-slate-500"
                          }`}
                        >
                          Sub-Fitur ({safeSelected.feat.sub_features.length})
                        </span>
                        <div className="mt-1.5 space-y-1.5">
                          {safeSelected.feat.sub_features.map((sf, si) => {
                            const sfName = typeof sf === "string" ? sf : sf.name;
                            const sfDesc = typeof sf === "string" ? "" : sf.description;
                            return (
                              <div
                                key={si}
                                className={`rounded-xl border px-3 py-2 text-[11.5px] ${
                                  isDay
                                    ? "border-[#0f172a]/[0.07] bg-white"
                                    : "border-white/[0.07] bg-white/[0.025]"
                                }`}
                              >
                                <span
                                  className={`font-medium ${isDay ? "text-[#0f172a]" : "text-white"}`}
                                >
                                  {sfName}
                                </span>
                                {sfDesc && (
                                  <span
                                    className={`mt-0.5 block text-[11px] ${
                                      isDay ? "text-[#64748b]" : "text-slate-400"
                                    }`}
                                  >
                                    {sfDesc}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {safeSelected.feat.done_when.length > 0 && (
                      <div
                        className={`mt-3.5 border-t pt-3 ${
                          isDay ? "border-[#0f172a]/[0.07]" : "border-white/[0.08]"
                        }`}
                      >
                        <span
                          className={`font-mono text-[10px] font-semibold uppercase tracking-[0.1em] ${
                            isDay ? "text-emerald-700" : "text-emerald-300"
                          }`}
                        >
                          Kriteria Selesai (Acceptance)
                        </span>
                        <ul
                          className={`mt-1.5 space-y-1.5 text-[11.5px] ${
                            isDay ? "text-[#334155]" : "text-slate-300"
                          }`}
                        >
                          {safeSelected.feat.done_when.map((dw, di) => (
                            <li key={di} className="flex items-start gap-1.5">
                              <CheckCircle2
                                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                  isDay ? "text-emerald-600" : "text-emerald-400"
                                }`}
                              />
                              <span>{dw}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {onJumpToRoadmap && (
                      <button
                        type="button"
                        onClick={() => onJumpToRoadmap(safeSelected.feat.name)}
                        className={`mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-xs font-semibold transition ${
                          isDay
                            ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                            : "bg-white text-[#090b10] hover:bg-slate-100"
                        }`}
                      >
                        <span>Inspeksi di Roadmap</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div
                className={`rounded-2xl border border-dashed p-6 text-center text-xs ${
                  isDay ? "border-[#cbd5e1] text-[#64748b]" : "border-white/10 text-slate-500"
                }`}
              >
                Tidak ada fitur yang cocok dengan filter.
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* Feature Roadmap Strip grouped by Phase */}
      {phases.length > 0 && (
        <div className={`${cardCls} rounded-[22px] p-5`}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`} />
              <h4 className={`text-xs font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                Feature Roadmap per Fase
              </h4>
            </div>
            <span className={`font-mono text-[10px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
              {phases.length} fase
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {phases.map((ph) => {
              const items = prd.features.filter((f) => (f.phase || "Fase 1") === ph);
              return (
                <div
                  key={ph}
                  className={`rounded-2xl border p-3.5 ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                      : "border-white/[0.08] bg-white/[0.02]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <strong className={`font-mono text-xs ${isDay ? "text-[#1d4ed8]" : "text-sky-300"}`}>
                      {ph}
                    </strong>
                    <span className={`font-mono text-[10px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
                      {items.length} fitur
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1 text-[11.5px]">
                    {items.map((f, i) => (
                      <li
                        key={f.id || i}
                        className={`truncate ${isDay ? "text-[#334155]" : "text-slate-300"}`}
                      >
                        <span className={`mr-1.5 font-mono text-[10px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
                          {f.id || `F-${i + 1}`}
                        </span>
                        {f.name}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
});
