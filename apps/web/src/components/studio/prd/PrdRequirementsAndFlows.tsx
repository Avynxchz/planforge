"use client";

import { memo, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ListChecks,
  Pencil,
  Search,
  Workflow
} from "lucide-react";
import type { PrdDoc } from "@/lib/plan-engine/schema";
import type { StudioSurfaceTone } from "../../workspace/WorkspaceHeader";
import { MermaidDiagram } from "../MermaidDiagram";

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const PrdRequirementsSection = memo(function PrdRequirementsSection({
  prd,
  isDay,
  onSavePrd
}: {
  prd: PrdDoc;
  isDay: boolean;
  onSavePrd?: (nextPrd: PrdDoc) => void;
}) {
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const [reqScope, setReqScope] = useState<"all" | "mvp" | "v2">("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>(prd.requirements[0]?.id || "");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    title: "",
    description: "",
    scope: "mvp" as "mvp" | "v2",
    priority: "must" as "must" | "should" | "could",
    acText: ""
  });

  const filteredReqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return prd.requirements.filter((r) => {
      const okScope = reqScope === "all" || r.scope === reqScope;
      const okQ =
        !q ||
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q);
      return okScope && okQ;
    });
  }, [prd.requirements, reqScope, query]);

  const activeReq =
    filteredReqs.find((r) => r.id === selectedId) || filteredReqs[0] || null;

  function openEdit(r: PrdDoc["requirements"][number]) {
    setDraft({
      title: r.title,
      description: r.description,
      scope: r.scope,
      priority: r.priority,
      acText: r.acceptance_criteria.join("\n")
    });
    setEditingId(r.id);
  }

  function saveEdit() {
    if (!editingId || !onSavePrd) return;
    const nextReqs = prd.requirements.map((r) =>
      r.id === editingId
        ? {
            ...r,
            title: draft.title.trim() || r.title,
            description: draft.description.trim(),
            scope: draft.scope,
            priority: draft.priority,
            acceptance_criteria: splitLines(draft.acText)
          }
        : r
    );
    onSavePrd({ ...prd, requirements: nextReqs });
    setEditingId(null);
  }

  const inputCls = isDay
    ? "w-full rounded-xl border border-[#0f172a]/[0.12] bg-white px-3 py-1.5 text-xs text-[#0f172a] outline-none focus:border-[#2563eb]"
    : "w-full rounded-xl border border-white/14 bg-[#080a0f] px-3 py-1.5 text-xs text-white outline-none focus:border-white/30";

  function prioBadge(p: string) {
    if (p === "must") {
      return isDay
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : "border-rose-400/30 bg-rose-500/14 text-rose-300";
    }
    if (p === "should") {
      return isDay
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-amber-400/30 bg-amber-500/14 text-amber-300";
    }
    return isDay
      ? "border-[#0f172a]/[0.09] bg-[#f1f5f9] text-[#475569]"
      : "border-white/10 bg-white/[0.05] text-slate-300";
  }

  return (
    <section id="prd-requirements" className="scroll-mt-6 space-y-4">
      <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
              }`}
            >
              SECTION 03
            </span>
            <h3
              className={`font-display mt-2 text-lg font-bold tracking-[-0.02em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Requirement Explorer &amp; Kriteria Terukur
            </h3>
          </div>

          <div
            className={`inline-flex rounded-full border p-0.5 ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                : "border-white/10 bg-white/[0.03]"
            }`}
          >
            {(["all", "mvp", "v2"] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setReqScope(sc)}
                className={`rounded-full px-3 py-1 font-mono text-[10px] font-medium uppercase transition ${
                  reqScope === sc
                    ? isDay
                      ? "bg-[#0f172a] text-white"
                      : "bg-white text-[#090b10]"
                    : isDay
                      ? "text-[#475569] hover:text-[#0f172a]"
                      : "text-slate-400 hover:text-white"
                }`}
              >
                {sc === "all" ? `Semua (${prd.requirements.length})` : sc}
              </button>
            ))}
          </div>
        </div>

        {/* Search Input */}
        <div className="relative mt-4 max-w-sm">
          <Search
            className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
              isDay ? "text-[#64748b]" : "text-slate-500"
            }`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari requirement (ID, judul, deskripsi)..."
            className={`h-8 w-full rounded-full border pl-8 pr-3 text-xs outline-none ${
              isDay
                ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#0f172a] placeholder-[#94a3b8] focus:border-[#2563eb] focus:bg-white"
                : "border-white/10 bg-[#080a0f] text-white placeholder-slate-500 focus:border-white/25"
            }`}
          />
        </div>

        {/* Explorer List (Left 7/12) -> Detail Inspector (Right 5/12) */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-7">
            {filteredReqs.map((r) => {
              const active = activeReq?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(r.id);
                    setEditingId(null);
                  }}
                  className={`flex w-full flex-col rounded-2xl border p-3.5 text-left transition ${
                    active
                      ? isDay
                        ? "border-[#2563eb] bg-blue-50/55 shadow-[0_3px_12px_rgba(37,99,235,0.08)]"
                        : "border-emerald-400/45 bg-emerald-500/[0.07]"
                      : isDay
                        ? "border-[#0f172a]/[0.08] bg-[#f8fafc]/70 hover:border-[#0f172a]/18 hover:bg-white"
                        : "border-white/[0.08] bg-white/[0.025] hover:border-white/18"
                  }`}
                >
                  <div className="flex w-full flex-wrap items-center gap-2">
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        isDay ? "text-[#1d4ed8]" : "text-sky-300"
                      }`}
                    >
                      {r.id}
                    </span>
                    <strong
                      className={`text-[13px] font-semibold ${
                        isDay ? "text-[#0f172a]" : "text-white"
                      }`}
                    >
                      {r.title}
                    </strong>
                    <div className="ml-auto flex items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase ${
                          isDay
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
                        }`}
                      >
                        {r.scope}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase ${prioBadge(
                          r.priority
                        )}`}
                      >
                        {r.priority}
                      </span>
                    </div>
                  </div>
                  {r.description && (
                    <p
                      className={`mt-1 line-clamp-2 text-xs ${
                        isDay ? "text-[#475569]" : "text-slate-400"
                      }`}
                    >
                      {r.description}
                    </p>
                  )}
                  <span
                    className={`mt-2 font-mono text-[10px] ${
                      isDay ? "text-[#64748b]" : "text-slate-500"
                    }`}
                  >
                    {r.acceptance_criteria.length} acceptance criteria
                  </span>
                </button>
              );
            })}
            {filteredReqs.length === 0 && (
              <p
                className={`rounded-2xl border border-dashed p-5 text-center text-xs ${
                  isDay ? "border-[#cbd5e1] text-[#64748b]" : "border-white/10 text-slate-500"
                }`}
              >
                Tidak ada requirement yang cocok.
              </p>
            )}
          </div>

          {/* Right Detail Inspector */}
          <aside className="lg:col-span-5">
            {activeReq ? (
              <div
                className={`rounded-2xl border p-4 sm:p-5 ${
                  isDay
                    ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                    : "border-white/10 bg-[#080a0f]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-mono text-xs font-semibold ${
                          isDay ? "text-[#1d4ed8]" : "text-sky-300"
                        }`}
                      >
                        {activeReq.id}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase ${prioBadge(
                          activeReq.priority
                        )}`}
                      >
                        {activeReq.scope} · {activeReq.priority}
                      </span>
                    </div>
                    <h4
                      className={`mt-1.5 text-[15px] font-semibold ${
                        isDay ? "text-[#0f172a]" : "text-white"
                      }`}
                    >
                      {activeReq.title}
                    </h4>
                  </div>
                  {onSavePrd && editingId !== activeReq.id && (
                    <button
                      type="button"
                      onClick={() => openEdit(activeReq)}
                      className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium ${
                        isDay
                          ? "border-[#0f172a]/[0.10] bg-white text-[#334155]"
                          : "border-white/12 bg-white/[0.05] text-slate-300"
                      }`}
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>

                {editingId === activeReq.id ? (
                  <div className="mt-3 space-y-2.5">
                    <input
                      value={draft.title}
                      onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                      className={inputCls}
                    />
                    <textarea
                      rows={2}
                      value={draft.description}
                      onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                      className={inputCls}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={draft.scope}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, scope: e.target.value as "mvp" | "v2" }))
                        }
                        className={inputCls}
                      >
                        <option value="mvp">mvp</option>
                        <option value="v2">v2</option>
                      </select>
                      <select
                        value={draft.priority}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            priority: e.target.value as "must" | "should" | "could"
                          }))
                        }
                        className={inputCls}
                      >
                        <option value="must">must</option>
                        <option value="should">should</option>
                        <option value="could">could</option>
                      </select>
                    </div>
                    <textarea
                      rows={4}
                      value={draft.acText}
                      onChange={(e) => setDraft((d) => ({ ...d, acText: e.target.value }))}
                      placeholder="Acceptance criteria (1 baris = 1 poin)"
                      className={inputCls}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className={`h-7 rounded-full border px-3 text-[11px] ${
                          isDay ? "border-[#0f172a]/12 bg-white text-[#475569]" : "border-white/12 text-slate-300"
                        }`}
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={saveEdit}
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
                    {activeReq.description && (
                      <p
                        className={`mt-2 text-xs leading-relaxed ${
                          isDay ? "text-[#334155]" : "text-slate-300"
                        }`}
                      >
                        {activeReq.description}
                      </p>
                    )}
                    {activeReq.acceptance_criteria.length > 0 && (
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
                          Acceptance Criteria
                        </span>
                        <ul
                          className={`mt-2 space-y-1.5 text-xs ${
                            isDay ? "text-[#334155]" : "text-slate-200"
                          }`}
                        >
                          {activeReq.acceptance_criteria.map((ac, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <ListChecks
                                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                  isDay ? "text-emerald-600" : "text-emerald-400"
                                }`}
                              />
                              <span>{ac}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : null}
          </aside>
        </div>
      </div>

      {/* Non-Functional Targets (NFR) */}
      {prd.non_functional.length > 0 && (
        <div className={`${cardCls} rounded-[22px] p-5`}>
          <h4
            className={`mb-3 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] ${
              isDay ? "text-[#475569]" : "text-slate-400"
            }`}
          >
            Non-Functional Targets (NFR · {prd.non_functional.length})
          </h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {prd.non_functional.map((nfr) => (
              <div
                key={nfr.id}
                className={`rounded-2xl border p-3.5 ${
                  isDay
                    ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                    : "border-white/[0.08] bg-white/[0.02]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      isDay ? "text-[#1d4ed8]" : "text-emerald-300"
                    }`}
                  >
                    {nfr.id}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                      isDay ? "bg-white text-[#475569]" : "bg-white/[0.06] text-slate-300"
                    }`}
                  >
                    {nfr.category}
                  </span>
                </div>
                <strong className={`mt-1.5 block text-xs ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  {nfr.title}
                </strong>
                <p className={`mt-1 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                  {nfr.target}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
});

export const PrdFlowsSection = memo(function PrdFlowsSection({
  prd,
  sequenceCode,
  surfaceTone,
  isDay
}: {
  prd: PrdDoc;
  sequenceCode: string;
  surfaceTone: StudioSurfaceTone;
  isDay: boolean;
}) {
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const [selectedFlowIdx, setSelectedFlowIdx] = useState(0);
  const activeFlow = prd.flows[selectedFlowIdx] || prd.flows[0] || null;

  return (
    <section id="prd-flows" className="scroll-mt-6 space-y-4">
      <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <span
          className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
            isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
          }`}
        >
          SECTION 04
        </span>
        <h3
          className={`font-display mt-2 text-lg font-bold tracking-[-0.02em] ${
            isDay ? "text-[#0f172a]" : "text-white"
          }`}
        >
          User Flow &amp; Sequence Diagram
        </h3>

        {/* Interactive Visual Horizontal User Journey Stepper */}
        {prd.flows.length > 0 && (
          <div className="mt-4">
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {prd.flows.map((fl, idx) => {
                const active = idx === selectedFlowIdx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedFlowIdx(idx)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? isDay
                          ? "border-[#2563eb] bg-[#0f172a] text-white"
                          : "border-emerald-400/40 bg-white text-[#090b10]"
                        : isDay
                          ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569] hover:text-[#0f172a]"
                          : "border-white/10 bg-white/[0.03] text-slate-300 hover:text-white"
                    }`}
                  >
                    <Workflow className="h-3 w-3" />
                    <span>{fl.name}</span>
                  </button>
                );
              })}
            </div>

            {activeFlow && (
              <div
                className={`rounded-2xl border p-4 ${
                  isDay
                    ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                    : "border-white/[0.08] bg-[#080a0f]"
                }`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <strong className={`text-sm ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                    {activeFlow.name}
                  </strong>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${
                      isDay
                        ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                        : "border-sky-400/25 bg-sky-500/12 text-sky-300"
                    }`}
                  >
                    {activeFlow.actor} · {activeFlow.phase_ref}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activeFlow.steps.map((st, si) => (
                    <div key={si} className="flex items-center gap-2">
                      <div
                        className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                          isDay
                            ? "border-[#0f172a]/[0.09] bg-white text-[#0f172a]"
                            : "border-white/10 bg-white/[0.04] text-slate-200"
                        }`}
                      >
                        <span
                          className={`grid h-4 w-4 shrink-0 place-items-center rounded-full font-mono text-[10px] font-bold ${
                            isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
                          }`}
                        >
                          {si + 1}
                        </span>
                        <span>{st}</span>
                      </div>
                      {si < activeFlow.steps.length - 1 && (
                        <ArrowRight
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isDay ? "text-[#94a3b8]" : "text-slate-600"
                          }`}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Sequence Diagram Canvas */}
        {sequenceCode && (
          <div className="mt-4">
            <MermaidDiagram
              title="Sequence Diagram Alur Sistem"
              subtitle="Dibangkitkan otomatis dari User Flows PRD · Zoom, Fullscreen & Download SVG"
              code={sequenceCode}
              surfaceTone={surfaceTone}
            />
          </div>
        )}

        {/* Complete All-Flows Reference Grid (Zero Content Loss) */}
        {prd.flows.length > 1 && (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {prd.flows.map((flow, idx) => (
              <div
                key={idx}
                className={`rounded-2xl border p-4 ${
                  isDay
                    ? "border-[#0f172a]/[0.08] bg-[#f8fafc]/70"
                    : "border-white/[0.08] bg-white/[0.02]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className={`text-xs font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                    {flow.name}
                  </strong>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                      isDay ? "bg-white text-[#475569]" : "bg-white/[0.06] text-slate-400"
                    }`}
                  >
                    {flow.actor} · {flow.phase_ref}
                  </span>
                </div>
                <ol
                  className={`mt-2.5 space-y-1 text-[11.5px] ${
                    isDay ? "text-[#475569]" : "text-slate-400"
                  }`}
                >
                  {flow.steps.map((st, si) => (
                    <li key={si} className="flex items-start gap-2">
                      <span className="font-mono text-[10px] font-semibold opacity-70">
                        {si + 1}.
                      </span>
                      <span>{st}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
});
