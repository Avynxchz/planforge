"use client";

import { memo, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Database,
  GitBranch,
  HardDrive,
  KeyRound,
  Layers,
  Pencil,
  Server,
  Table2,
  X
} from "lucide-react";
import type { PrdDoc } from "@/lib/plan-engine/schema";
import { useTransientFlag } from "@/lib/use-transient-flag";
import type { StudioSurfaceTone } from "../../workspace/WorkspaceHeader";
import { MermaidDiagram } from "../MermaidDiagram";
import { StudioMarkdown } from "../StudioMarkdown";
import { generateSqlFromSchema, prettyJson, resolveStackLogo } from "./prd-helpers";

export const PrdArchitectureSection = memo(function PrdArchitectureSection({
  prd,
  isDay,
  onSavePrd
}: {
  prd: PrdDoc;
  isDay: boolean;
  onSavePrd?: (nextPrd: PrdDoc) => void;
}) {
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState(prd.architecture_summary);
  const [editingStackIdx, setEditingStackIdx] = useState<number | null>(null);
  const [stackDraft, setStackDraft] = useState({ layer: "", decision: "", rationale: "" });

  function openEditStack(idx: number) {
    const ts = prd.tech_stack[idx];
    if (!ts) return;
    setStackDraft({ layer: ts.layer, decision: ts.decision, rationale: ts.rationale });
    setEditingStackIdx(idx);
  }

  function saveEditStack() {
    if (editingStackIdx === null || !onSavePrd) return;
    const nextStack = prd.tech_stack.map((ts, i) =>
      i === editingStackIdx
        ? {
            ...ts,
            layer: stackDraft.layer.trim() || ts.layer,
            decision: stackDraft.decision.trim() || ts.decision,
            rationale: stackDraft.rationale.trim()
          }
        : ts
    );
    onSavePrd({ ...prd, tech_stack: nextStack });
    setEditingStackIdx(null);
  }

  const inputCls = isDay
    ? "w-full rounded-xl border border-[#0f172a]/[0.12] bg-white px-3 py-1.5 text-xs text-[#0f172a] outline-none focus:border-[#2563eb]"
    : "w-full rounded-xl border border-white/14 bg-[#080a0f] px-3 py-1.5 text-xs text-white outline-none focus:border-white/30";

  return (
    <section id="prd-architecture" className="scroll-mt-6 space-y-4">
      {/* Architecture Blueprint & Summary Split */}
      <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
              }`}
            >
              SECTION 05
            </span>
            <h3
              className={`font-display mt-2 text-lg font-bold tracking-[-0.02em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Architecture &amp; Technology Stack
            </h3>
          </div>

          {onSavePrd && !editingSummary && (
            <button
              type="button"
              onClick={() => {
                setSummaryDraft(prd.architecture_summary);
                setEditingSummary(true);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-white text-[#334155]"
                  : "border-white/12 bg-white/[0.05] text-slate-300"
              }`}
            >
              <Pencil className="h-3 w-3" />
              <span>Edit Ringkasan</span>
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Architecture Layer Topology derived from real PRD tech_stack */}
          <div
            className={`rounded-2xl border p-4 lg:col-span-7 ${
              isDay
                ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                : "border-white/[0.08] bg-[#080a0f]"
            }`}
            style={{
              backgroundImage: isDay
                ? "radial-gradient(rgba(15,23,42,0.09) 1px, transparent 1px)"
                : "radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)",
              backgroundSize: "18px 18px"
            }}
          >
            <div className="mb-3 flex items-center justify-between">
              <span
                className={`font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                  isDay ? "text-[#475569]" : "text-slate-400"
                }`}
              >
                Lapisan Arsitektur Sistem ({prd.tech_stack.length} layer)
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                  isDay
                    ? "border-blue-200 bg-white text-[#1d4ed8]"
                    : "border-sky-400/25 bg-sky-500/10 text-sky-300"
                }`}
              >
                {prd.storage_mode}
              </span>
            </div>

            <div className="space-y-2.5">
              {prd.tech_stack.map((ts, idx) => {
                const logo = resolveStackLogo(ts.decision, ts.layer, isDay);
                return (
                  <div
                    key={idx}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 ${
                      isDay
                        ? "border-[#0f172a]/[0.09] bg-white shadow-xs"
                        : "border-white/10 bg-[#10131c]"
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border p-1.5 ${
                        isDay
                          ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                          : "border-white/10 bg-white/[0.05]"
                      }`}
                    >
                      {logo ? (
                        <img
                          src={logo.src}
                          alt={logo.brand}
                          width={20}
                          height={20}
                          decoding="async"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <Server
                          className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`}
                        />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span
                        className={`block font-mono text-[10px] uppercase tracking-[0.08em] ${
                          isDay ? "text-[#64748b]" : "text-slate-400"
                        }`}
                      >
                        {ts.layer}
                      </span>
                      <strong
                        className={`block truncate text-xs font-semibold ${
                          isDay ? "text-[#0f172a]" : "text-white"
                        }`}
                      >
                        {ts.decision}
                      </strong>
                    </div>
                    <span
                      className={`hidden font-mono text-[10px] sm:inline ${
                        isDay ? "text-[#94a3b8]" : "text-slate-600"
                      }`}
                    >
                      L{idx + 1}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Architecture Summary Card */}
          <div
            className={`flex flex-col justify-between rounded-2xl border p-4 sm:p-5 lg:col-span-5 ${
              isDay
                ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                : "border-white/[0.08] bg-[#080a0f]"
            }`}
          >
            <div>
              <div className="flex items-center gap-2">
                <Layers className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`} />
                <h4 className={`text-xs font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  Ringkasan Arsitektur
                </h4>
              </div>

              {editingSummary ? (
                <div className="mt-3 space-y-2.5">
                  <textarea
                    rows={5}
                    value={summaryDraft}
                    onChange={(e) => setSummaryDraft(e.target.value)}
                    className={inputCls}
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingSummary(false)}
                      className={`h-7 rounded-full border px-3 text-[11px] ${
                        isDay ? "border-[#0f172a]/12 bg-white text-[#475569]" : "border-white/12 text-slate-300"
                      }`}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSavePrd?.({ ...prd, architecture_summary: summaryDraft.trim() });
                        setEditingSummary(false);
                      }}
                      className={`inline-flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-semibold ${
                        isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
                      }`}
                    >
                      <Check className="h-3 w-3" />
                      <span>Simpan</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-2.5">
                  <StudioMarkdown
                    content={
                      prd.architecture_summary ||
                      "Arsitektur disusun modular sesuai keputusan stack dan mode penyimpanan PRD."
                    }
                    isDay={isDay}
                  />
                </div>
              )}
            </div>

            <div
              className={`mt-4 space-y-1.5 border-t pt-3 text-[11px] ${
                isDay ? "border-[#0f172a]/[0.07] text-[#475569]" : "border-white/[0.08] text-slate-400"
              }`}
            >
              <div className="flex items-center justify-between">
                <span>Mode Penyimpanan</span>
                <strong className={`font-mono ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  {prd.storage_mode}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Starter Blueprint</span>
                <strong className={`font-mono ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  {prd.starter_note || "custom"}
                </strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Technology Stack Brand Logo Bento Grid */}
      {prd.tech_stack.length > 0 && (
        <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h4 className={`text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                Technology Stack &amp; Alasan Pemilihan
              </h4>
              <p className={`text-xs ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                Keputusan resmi tiap lapisan lengkap dengan alternatif yang ditolak.
              </p>
            </div>
            <span className={`font-mono text-[10.5px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
              {prd.tech_stack.length} komponen
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {prd.tech_stack.map((ts, idx) => {
              const logo = resolveStackLogo(ts.decision, ts.layer, isDay);
              const isEd = editingStackIdx === idx;
              return (
                <div
                  key={idx}
                  className={`flex flex-col rounded-2xl border p-4 ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc]/80"
                      : "border-white/[0.08] bg-white/[0.025]"
                  }`}
                >
                  {isEd ? (
                    <div className="space-y-2">
                      <input
                        value={stackDraft.layer}
                        onChange={(e) => setStackDraft((d) => ({ ...d, layer: e.target.value }))}
                        placeholder="Layer"
                        className={inputCls}
                      />
                      <input
                        value={stackDraft.decision}
                        onChange={(e) => setStackDraft((d) => ({ ...d, decision: e.target.value }))}
                        placeholder="Teknologi / Keputusan"
                        className={inputCls}
                      />
                      <textarea
                        rows={2}
                        value={stackDraft.rationale}
                        onChange={(e) => setStackDraft((d) => ({ ...d, rationale: e.target.value }))}
                        placeholder="Alasan pemilihan"
                        className={inputCls}
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingStackIdx(null)}
                          className={`h-7 rounded-full border px-2.5 text-[11px] ${
                            isDay ? "border-[#0f172a]/12 bg-white text-[#475569]" : "border-white/12 text-slate-300"
                          }`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={saveEditStack}
                          className={`inline-flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-semibold ${
                            isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
                          }`}
                        >
                          <Check className="h-3 w-3" />
                          <span>Simpan</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border p-2 ${
                            isDay
                              ? "border-[#0f172a]/[0.09] bg-white shadow-xs"
                              : "border-white/12 bg-white/[0.06]"
                          }`}
                        >
                          {logo ? (
                            <img
                              src={logo.src}
                              alt={logo.brand}
                              width={24}
                              height={24}
                              decoding="async"
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <Layers
                              className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`}
                            />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`font-mono text-[10px] font-semibold uppercase tracking-[0.08em] ${
                                isDay ? "text-[#1d4ed8]" : "text-sky-300"
                              }`}
                            >
                              {ts.layer}
                            </span>
                            {onSavePrd && (
                              <button
                                type="button"
                                onClick={() => openEditStack(idx)}
                                aria-label={`Edit ${ts.layer}`}
                                className={`rounded-md p-1 opacity-65 transition hover:opacity-100 ${
                                  isDay ? "text-[#475569]" : "text-slate-400"
                                }`}
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <strong
                            className={`mt-0.5 block text-[13px] font-semibold ${
                              isDay ? "text-[#0f172a]" : "text-white"
                            }`}
                          >
                            {ts.decision}
                          </strong>
                        </div>
                      </div>

                      {ts.rationale && (
                        <p
                          className={`mt-2.5 text-[11.5px] leading-relaxed ${
                            isDay ? "text-[#475569]" : "text-slate-400"
                          }`}
                        >
                          {ts.rationale}
                        </p>
                      )}

                      {ts.alternatives_rejected.length > 0 && (
                        <div
                          className={`mt-auto pt-2.5 font-mono text-[10px] ${
                            isDay ? "text-[#64748b]" : "text-slate-500"
                          }`}
                        >
                          Ditolak: {ts.alternatives_rejected.join(", ")}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
});

export const PrdSchemaSection = memo(function PrdSchemaSection({
  prd,
  erdCode,
  surfaceTone,
  isDay,
  onToast
}: {
  prd: PrdDoc;
  erdCode: string;
  surfaceTone: StudioSurfaceTone;
  isDay: boolean;
  onToast?: (msg: string) => void;
}) {
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const [subMode, setSubMode] = useState<"erd" | "tables" | "sql">("erd");
  const [expandedEntity, setExpandedEntity] = useState<string>(prd.data_schema[0]?.entity || "");
  const [copiedSql, triggerCopiedSql] = useTransientFlag(1800);

  const sqlText = useMemo(() => generateSqlFromSchema(prd), [prd]);
  const entityNames = useMemo(() => prd.data_schema.map((e) => e.entity), [prd.data_schema]);

  function focusEntityFromErd(entityName: string) {
    setExpandedEntity(entityName);
    const el = document.getElementById(`prd-table-${entityName}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    onToast?.(`Tabel ${entityName} dibuka di Table Explorer`);
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(sqlText);
      triggerCopiedSql(1800);
      onToast?.("SQL Schema tersalin ke clipboard");
    } catch {
      onToast?.("Gagal menyalin SQL");
    }
  }

  return (
    <section id="prd-schema" className="scroll-mt-6 space-y-4">
      <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
              }`}
            >
              SECTION 06
            </span>
            <h3
              className={`font-display mt-2 text-lg font-bold tracking-[-0.02em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              {prd.storage_mode === "local_storage"
                ? "Local Storage Schema (Tanpa Backend)"
                : "Database Schema & ERD Workspace"}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {prd.data_schema.length > 0 && (
              <>
                <div
                  className={`inline-flex rounded-full border p-0.5 ${
                    isDay
                      ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                      : "border-white/10 bg-white/[0.03]"
                  }`}
                >
                  {(
                    [
                      { id: "erd", label: "ERD + Explorer", icon: Database },
                      { id: "tables", label: "Table Explorer", icon: Table2 },
                      { id: "sql", label: "SQL Schema", icon: Code2 }
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = subMode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSubMode(tab.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[10px] font-medium transition ${
                          active
                            ? isDay
                              ? "bg-[#0f172a] text-white"
                              : "bg-white text-[#090b10]"
                            : isDay
                              ? "text-[#475569] hover:text-[#0f172a]"
                              : "text-slate-400 hover:text-white"
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopySql()}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
                    isDay
                      ? "border-[#0f172a]/[0.10] bg-white text-[#334155] hover:text-[#0f172a]"
                      : "border-white/12 bg-white/[0.05] text-slate-200 hover:bg-white/12"
                  }`}
                >
                  {copiedSql ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedSql ? "SQL Tersalin!" : "Copy SQL"}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* ERD Diagram (shown in "erd" mode) */}
        {subMode === "erd" && erdCode && (
          <div className="mt-4 space-y-2.5">
            <MermaidDiagram
              title="Entity-Relationship Diagram (ERD)"
              subtitle={`${prd.data_schema.length} tabel tervalidasi dengan relasi`}
              interactiveHint="Klik tabel di diagram atau chip di bawah untuk membuka detailnya"
              code={erdCode}
              surfaceTone={surfaceTone}
              entityNames={entityNames}
              onEntityClick={focusEntityFromErd}
            />

            {prd.data_schema.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`font-mono text-[10px] uppercase tracking-[0.08em] ${
                    isDay ? "text-[#64748b]" : "text-slate-500"
                  }`}
                >
                  Lompat ke tabel:
                </span>
                {prd.data_schema.map((ent) => {
                  const active = expandedEntity === ent.entity;
                  return (
                    <button
                      key={ent.entity}
                      type="button"
                      onClick={() => focusEntityFromErd(ent.entity)}
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium transition ${
                        active
                          ? isDay
                            ? "border-[#2563eb] bg-blue-50 text-[#1d4ed8]"
                            : "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                          : isDay
                            ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#334155] hover:bg-white"
                            : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]"
                      }`}
                    >
                      {ent.entity} ({ent.fields.length})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* SQL Schema Mode */}
        {subMode === "sql" && prd.data_schema.length > 0 && (
          <div className="mt-4">
            <pre
              className={`max-h-[480px] overflow-auto rounded-2xl border p-4 font-mono text-[11.5px] leading-relaxed ${
                isDay
                  ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#0f172a]"
                  : "border-white/10 bg-[#05060a] text-emerald-100"
              }`}
            >
              {sqlText}
            </pre>
          </div>
        )}

        {/* Linked Expandable Table Explorer Accordions */}
        {subMode !== "sql" && prd.data_schema.length > 0 && (
          <div className="mt-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span
                className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] ${
                  isDay ? "text-[#475569]" : "text-slate-400"
                }`}
              >
                Table Explorer ({prd.data_schema.length} tabel)
              </span>
            </div>

            {prd.data_schema.map((entity) => {
              const isOpen = expandedEntity === entity.entity;
              return (
                <div
                  id={`prd-table-${entity.entity}`}
                  key={entity.entity}
                  className={`overflow-hidden rounded-2xl border transition ${
                    isOpen
                      ? isDay
                        ? "border-[#2563eb]/45 bg-white shadow-[0_4px_16px_rgba(37,99,235,0.07)]"
                        : "border-emerald-400/35 bg-[#0a0d14]"
                      : isDay
                        ? "border-[#0f172a]/[0.08] bg-[#f8fafc]/75"
                        : "border-white/[0.08] bg-white/[0.02]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedEntity(isOpen ? "" : entity.entity)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left"
                  >
                    <div className="flex items-center gap-2">
                      {isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 opacity-70" />
                      )}
                      <Database
                        className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-emerald-400"}`}
                      />
                      <strong
                        className={`font-mono text-xs font-semibold ${
                          isDay ? "text-[#0f172a]" : "text-white"
                        }`}
                      >
                        {entity.entity}
                      </strong>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                          isDay ? "bg-[#f1f5f9] text-[#475569]" : "bg-white/[0.06] text-slate-400"
                        }`}
                      >
                        {entity.fields.length} kolom
                      </span>
                    </div>
                    {entity.description && (
                      <span
                        className={`truncate text-[11px] ${
                          isDay ? "text-[#64748b]" : "text-slate-400"
                        }`}
                      >
                        {entity.description}
                      </span>
                    )}
                  </button>

                  {isOpen && (
                    <div
                      className={`border-t ${
                        isDay ? "border-[#0f172a]/[0.07]" : "border-white/[0.08]"
                      }`}
                    >
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead
                            className={`font-mono text-[10px] uppercase ${
                              isDay
                                ? "bg-[#f8fafc] text-[#64748b]"
                                : "bg-white/[0.02] text-slate-500"
                            }`}
                          >
                            <tr
                              className={`border-b ${
                                isDay ? "border-[#0f172a]/[0.07]" : "border-white/[0.07]"
                              }`}
                            >
                              <th className="px-4 py-2">Kolom</th>
                              <th className="px-4 py-2">Tipe</th>
                              <th className="px-4 py-2">Constraint</th>
                              <th className="px-4 py-2">Catatan</th>
                            </tr>
                          </thead>
                          <tbody
                            className={
                              isDay
                                ? "divide-y divide-[#0f172a]/[0.06]"
                                : "divide-y divide-white/[0.06]"
                            }
                          >
                            {entity.fields.map((f, fi) => {
                              const consLower = (f.constraints || "").toLowerCase();
                              const isPk = /\bpk\b|primary\s*key/i.test(consLower) || f.name === "id";
                              const isFk = /\bfk\b|foreign|references/i.test(consLower) || /_id$/i.test(f.name);
                              return (
                                <tr key={fi}>
                                  <td className="px-4 py-2 font-mono text-[11.5px]">
                                    <div className="flex items-center gap-1.5">
                                      <span className={isDay ? "font-medium text-[#0f172a]" : "font-medium text-white"}>
                                        {f.name}
                                      </span>
                                      {isPk && (
                                        <span
                                          className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                                            isDay
                                              ? "bg-amber-100 text-amber-800"
                                              : "bg-amber-500/20 text-amber-300"
                                          }`}
                                        >
                                          <KeyRound className="h-2.5 w-2.5" />
                                          PK
                                        </span>
                                      )}
                                      {!isPk && isFk && (
                                        <span
                                          className={`rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                                            isDay
                                              ? "bg-blue-100 text-[#1d4ed8]"
                                              : "bg-sky-500/20 text-sky-300"
                                          }`}
                                        >
                                          FK
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td
                                    className={`px-4 py-2 font-mono text-[11px] ${
                                      isDay ? "text-emerald-700" : "text-emerald-300"
                                    }`}
                                  >
                                    {f.type}
                                  </td>
                                  <td
                                    className={`px-4 py-2 font-mono text-[10.5px] ${
                                      isDay ? "text-[#475569]" : "text-slate-300"
                                    }`}
                                  >
                                    {f.constraints || "-"}
                                  </td>
                                  <td
                                    className={`px-4 py-2 text-[11.5px] ${
                                      isDay ? "text-[#64748b]" : "text-slate-400"
                                    }`}
                                  >
                                    {f.note || "-"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {entity.relations.length > 0 && (
                        <div
                          className={`flex flex-wrap items-center gap-1.5 border-t px-4 py-2.5 ${
                            isDay ? "border-[#0f172a]/[0.07] bg-[#f8fafc]" : "border-white/[0.07] bg-white/[0.02]"
                          }`}
                        >
                          <GitBranch className="h-3 w-3 opacity-60" />
                          {entity.relations.map((rel, ri) => (
                            <button
                              key={ri}
                              type="button"
                              onClick={() => focusEntityFromErd(rel.target)}
                              className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] transition ${
                                isDay
                                  ? "border-[#0f172a]/[0.09] bg-white text-[#334155] hover:border-[#2563eb]"
                                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-emerald-400/40"
                              }`}
                            >
                              {rel.type} -&gt; {rel.target} {rel.via ? `(${rel.via})` : ""}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Local Storage Schema (preserved 100%) */}
        {prd.local_storage_schema.length > 0 && (
          <div className={prd.data_schema.length > 0 ? "mt-5" : "mt-4"}>
            <div
              className={`mb-2.5 flex items-center gap-1.5 text-xs font-semibold ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              <HardDrive className={`h-3.5 w-3.5 ${isDay ? "text-emerald-600" : "text-emerald-400"}`} />
              <span>Skema Penyimpanan Lokal (localStorage / IndexedDB)</span>
            </div>
            <div className="space-y-3">
              {prd.local_storage_schema.map((ls, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl border p-4 ${
                    isDay
                      ? "border-emerald-200 bg-emerald-50/45"
                      : "border-emerald-400/20 bg-emerald-500/[0.04]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code
                      className={`rounded-lg border px-2.5 py-0.5 font-mono text-xs font-semibold ${
                        isDay
                          ? "border-emerald-200 bg-white text-emerald-800"
                          : "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                      }`}
                    >
                      {ls.key}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(prettyJson(ls.sample_json));
                        onToast?.(`Payload ${ls.key} tersalin`);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                        isDay
                          ? "border-[#0f172a]/[0.09] bg-white text-[#334155]"
                          : "border-white/10 bg-white/[0.05] text-slate-300"
                      }`}
                    >
                      <Copy className="h-3 w-3" />
                      <span>Salin JSON</span>
                    </button>
                  </div>
                  {ls.description && (
                    <p className={`mt-1.5 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                      {ls.description}
                    </p>
                  )}
                  <pre
                    className={`mt-2.5 max-h-52 overflow-auto rounded-xl border p-3 font-mono text-[11px] ${
                      isDay
                        ? "border-[#0f172a]/[0.08] bg-white text-[#0f172a]"
                        : "border-white/8 bg-[#05060a] text-slate-300"
                    }`}
                  >
                    {prettyJson(ls.sample_json)}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        )}

        {prd.data_schema.length === 0 && prd.local_storage_schema.length === 0 && (
          <p
            className={`mt-4 rounded-xl border p-4 text-xs ${
              isDay
                ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#475569]"
                : "border-white/10 bg-white/[0.03] text-slate-400"
            }`}
          >
            Aplikasi ini bersifat stateless — tidak membutuhkan tabel database maupun penyimpanan
            lokal persisten.
          </p>
        )}
      </div>
    </section>
  );
});
