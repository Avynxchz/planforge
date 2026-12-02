"use client";

import dynamic from "next/dynamic";
import { memo, useMemo } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  FolderTree,
  GitCommitHorizontal,
  Layers,
  LayoutGrid,
  Lock,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles
} from "lucide-react";
import { buildErdMermaid } from "@/lib/plan-engine/mermaid";
import type { PrdDoc } from "@/lib/plan-engine/schema";
import {
  buildFolderTreeNodes,
  exportSopToMarkdown,
  formatFolderTreeText
} from "@/lib/plan-engine/studio-helpers";
import { useTransientFlag } from "@/lib/use-transient-flag";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";
import { prettyJson, resolveStackLogo } from "./prd/prd-helpers";
import { StudioMarkdown } from "./StudioMarkdown";

const MermaidDiagram = dynamic(
  () => import("./MermaidDiagram").then((m) => m.MermaidDiagram),
  { ssr: false }
);

interface BlueprintSopViewProps {
  prd: PrdDoc;
  surfaceTone?: StudioSurfaceTone;
  runningBlueprint?: boolean;
  onRegenerateBlueprint?: () => void;
  onToast?: (msg: string) => void;
}

function methodBadgeClass(method: string, isDay: boolean): string {
  if (isDay) {
    if (method === "GET") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    if (method === "POST") return "border-blue-200 bg-blue-50 text-[#1d4ed8]";
    if (method === "PUT" || method === "PATCH") return "border-amber-200 bg-amber-50 text-amber-800";
    if (method === "DELETE") return "border-rose-200 bg-rose-50 text-rose-700";
    return "border-[#0f172a]/10 bg-[#f1f5f9] text-[#334155]";
  }
  if (method === "GET") return "border-emerald-400/30 bg-emerald-500/14 text-emerald-300";
  if (method === "POST") return "border-sky-400/30 bg-sky-500/14 text-sky-300";
  if (method === "PUT" || method === "PATCH") return "border-amber-400/30 bg-amber-500/14 text-amber-300";
  if (method === "DELETE") return "border-rose-400/30 bg-rose-500/14 text-rose-300";
  return "border-white/15 bg-white/10 text-white";
}

export const BlueprintSopView = memo(function BlueprintSopView({
  prd,
  surfaceTone = "night",
  runningBlueprint = false,
  onRegenerateBlueprint,
  onToast
}: BlueprintSopViewProps) {
  const isDay = surfaceTone === "day";
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const headingCls = isDay ? "text-[#0f172a]" : "text-white";
  const mutedCls = isDay ? "text-[#475569]" : "text-slate-400";
  const subtleCls = isDay ? "text-[#64748b]" : "text-slate-500";
  const subBoxCls = isDay
    ? "border-[#0f172a]/[0.08] bg-[#f8fafc]/80"
    : "border-white/[0.08] bg-white/[0.025]";

  const [copiedSop, triggerCopiedSop] = useTransientFlag(1800);

  const sop = prd.blueprint_sop;
  const hasRichSop = Boolean(
    sop &&
      [
        sop.stack_rationale_md,
        sop.database_locks_md,
        sop.state_machine_md,
        sop.ui_states_contract_md,
        sop.pro_builder_sop_md,
        sop.conflict_matrix_md,
        sop.rollback_plan_md
      ].some((v) => Boolean(v && v.trim()))
  );

  const filledPillarCount = useMemo(() => {
    if (!sop) return 0;
    return [
      sop.stack_rationale_md,
      sop.database_locks_md,
      sop.state_machine_md,
      sop.ui_states_contract_md,
      sop.pro_builder_sop_md,
      sop.conflict_matrix_md,
      sop.rollback_plan_md
    ].filter((v) => Boolean(v && v.trim())).length;
  }, [sop]);

  const erdCode = useMemo(() => buildErdMermaid(prd), [prd]);
  const folderAscii = useMemo(
    () => (prd.folder_tree.length ? formatFolderTreeText(buildFolderTreeNodes(prd.folder_tree)) : ""),
    [prd.folder_tree]
  );

  async function handleCopySop() {
    try {
      await navigator.clipboard.writeText(exportSopToMarkdown(prd, prd.project_name));
      triggerCopiedSop(1800);
      onToast?.("SOP & Blueprint (.planforge/SOP.md) tersalin ke clipboard");
    } catch {
      onToast?.("Gagal menyalin ke clipboard");
    }
  }

  return (
    <div className="space-y-5">
      {/* 1. Header: Architecture Summary, Storage Mode & Quick Actions */}
      <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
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
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${
                  hasRichSop
                    ? isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                    : isDay
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-amber-400/30 bg-amber-500/12 text-amber-300"
                }`}
              >
                <Sparkles className="h-3 w-3" />
                <span>{hasRichSop ? `${filledPillarCount}/7 Pilar SOP Terkunci` : "Rencana Legacy (0/7 Pilar SOP)"}</span>
              </span>
            </div>

            <h2 className={`font-display mt-3 text-[21px] font-bold tracking-[-0.025em] ${headingCls}`}>
              Blueprint Teknis &amp; 7 Pilar Pro-Builder SOP
            </h2>
            <p className={`mt-1 text-xs ${mutedCls}`}>
              Rumah kontrak mesin, gembok integritas data, state machine, 5 kondisi UI, dan aturan wajib agen eksekutor (.planforge/SOP.md).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopySop()}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition ${
                isDay
                  ? "border-[#0f172a]/[0.11] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                  : "border-white/15 bg-white/[0.06] text-white hover:bg-white/12"
              }`}
            >
              {copiedSop ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedSop ? "SOP Tersalin!" : "Salin SOP (.md)"}</span>
            </button>

            {onRegenerateBlueprint && (
              <button
                type="button"
                disabled={runningBlueprint}
                onClick={onRegenerateBlueprint}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition disabled:opacity-45 ${
                  isDay
                    ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                    : "bg-white text-[#090b10] hover:bg-slate-100"
                }`}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${runningBlueprint ? "animate-spin" : ""}`} />
                <span>{hasRichSop ? "Perbarui Blueprint (BYOK)" : "Generate 7 Pilar SOP (BYOK)"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Architecture Summary via StudioMarkdown */}
        {prd.architecture_summary && (
          <div className={`mt-4 rounded-2xl border p-4 ${subBoxCls}`}>
            <span className={`mb-2 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${subtleCls}`}>
              Ringkasan Arsitektur &amp; Design Direction
            </span>
            <StudioMarkdown content={prd.architecture_summary} isDay={isDay} />
          </div>
        )}

        {/* Backward Compatibility Banner for Legacy Plans without blueprint_sop */}
        {!hasRichSop && (
          <div
            className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 ${
              isDay
                ? "border-amber-200 bg-amber-50/85 text-amber-950"
                : "border-amber-400/25 bg-amber-500/[0.08] text-amber-100"
            }`}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5 text-xs">
              <Sparkles className={`mt-0.5 h-4 w-4 shrink-0 ${isDay ? "text-amber-600" : "text-amber-300"}`} />
              <div>
                <strong className="font-semibold">Rencana ini dibuat sebelum standar Blueprint SOP 7 Pilar V3.</strong>
                <p className={`mt-0.5 leading-relaxed ${isDay ? "text-amber-900/80" : "text-amber-200/80"}`}>
                  Arsitektur, Tech Stack, Skema Data/ERD, API Contracts, Risiko, dan Struktur Folder tetap tampil utuh di bawah. Klik tombol di samping untuk memperkaya dokumen dengan 7 Pilar Pro-Builder SOP tanpa menghapus PRD atau Tasks yang sudah ada.
                </p>
              </div>
            </div>
            {onRegenerateBlueprint && (
              <button
                type="button"
                disabled={runningBlueprint}
                onClick={onRegenerateBlueprint}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition disabled:opacity-45 ${
                  isDay ? "bg-amber-900 text-white hover:bg-amber-950" : "bg-amber-300 text-[#1c1304] hover:bg-amber-200"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Generate Blueprint SOP</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* 2. Tech Stack & Stack Rationale */}
      {(prd.tech_stack.length > 0 || Boolean(sop?.stack_rationale_md?.trim())) && (
        <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
              <h3 className={`text-sm font-semibold ${headingCls}`}>
                1. Keputusan Tech Stack &amp; Alternatif yang Ditolak
              </h3>
            </div>
            <span className={`font-mono text-[10.5px] ${subtleCls}`}>{prd.tech_stack.length} komponen</span>
          </div>

          {prd.tech_stack.length > 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {prd.tech_stack.map((ts, idx) => {
                const logo = resolveStackLogo(ts.decision, ts.layer, isDay);
                return (
                  <div key={idx} className={`flex flex-col rounded-2xl border p-4 ${subBoxCls}`}>
                    <div className="flex items-start gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border p-2 ${
                          isDay ? "border-[#0f172a]/[0.09] bg-white" : "border-white/12 bg-white/[0.06]"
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
                          <Layers className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span
                          className={`font-mono text-[10px] font-semibold uppercase tracking-[0.08em] ${
                            isDay ? "text-[#1d4ed8]" : "text-sky-300"
                          }`}
                        >
                          {ts.layer}
                        </span>
                        <strong className={`mt-0.5 block text-[13px] font-semibold ${headingCls}`}>
                          {ts.decision}
                        </strong>
                      </div>
                    </div>
                    {ts.rationale && <p className={`mt-2.5 text-[11.5px] leading-relaxed ${mutedCls}`}>{ts.rationale}</p>}
                    {ts.alternatives_rejected.length > 0 && (
                      <div className={`mt-auto pt-2.5 font-mono text-[10px] ${subtleCls}`}>
                        Ditolak: {ts.alternatives_rejected.join(" · ")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {sop?.stack_rationale_md?.trim() && (
            <div className={`mt-4 rounded-2xl border p-4 ${subBoxCls}`}>
              <StudioMarkdown content={sop.stack_rationale_md} isDay={isDay} />
            </div>
          )}
        </section>
      )}

      {/* 3. Data Schema, ERD & Database Locks */}
      {(prd.data_schema.length > 0 ||
        prd.local_storage_schema.length > 0 ||
        Boolean(sop?.database_locks_md?.trim())) && (
        <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`} />
              <h3 className={`text-sm font-semibold ${headingCls}`}>
                2. Skema Data, ERD Interaktif &amp; Gembok Constraint Anti-Bentrok
              </h3>
            </div>
            <span className={`font-mono text-[10.5px] ${subtleCls}`}>
              {prd.data_schema.length > 0
                ? `${prd.data_schema.length} tabel`
                : `${prd.local_storage_schema.length} local key`}
            </span>
          </div>

          {erdCode && (
            <div className="mb-4">
              <MermaidDiagram
                code={erdCode}
                title="Diagram ERD Entitas & Relasi"
                surfaceTone={surfaceTone}
              />
            </div>
          )}

          {prd.data_schema.length > 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {prd.data_schema.map((entity, idx) => (
                <div key={idx} className={`rounded-2xl border p-4 ${subBoxCls}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <code className={`font-mono text-xs font-bold ${headingCls}`}>{entity.entity}</code>
                    <span className={`font-mono text-[10px] ${subtleCls}`}>{entity.fields.length} kolom</span>
                  </div>
                  {entity.description && <p className={`mt-1 text-[11.5px] ${mutedCls}`}>{entity.description}</p>}
                  <ul className="mt-2.5 space-y-1">
                    {entity.fields.map((f, fIdx) => (
                      <li
                        key={fIdx}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11px] ${
                          isDay ? "bg-white/90 text-[#1e293b]" : "bg-black/30 text-slate-200"
                        }`}
                      >
                        <span className="font-mono font-semibold">{f.name}</span>
                        <span className={`font-mono text-[10px] ${isDay ? "text-[#1d4ed8]" : "text-sky-300"}`}>
                          {f.type}
                          {f.constraints ? ` · ${f.constraints}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {prd.local_storage_schema.length > 0 && (
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {prd.local_storage_schema.map((ls, idx) => (
                <div key={idx} className={`rounded-2xl border p-4 ${subBoxCls}`}>
                  <code className={`font-mono text-xs font-bold ${headingCls}`}>{ls.key}</code>
                  {ls.description && <p className={`mt-1 text-[11.5px] ${mutedCls}`}>{ls.description}</p>}
                  <pre
                    className={`mt-2 max-h-40 overflow-auto rounded-xl border p-2.5 font-mono text-[10.5px] ${
                      isDay
                        ? "border-slate-200 bg-[#0f172a] text-emerald-300"
                        : "border-white/10 bg-black/50 text-emerald-200"
                    }`}
                  >
                    {prettyJson(ls.sample_json)}
                  </pre>
                </div>
              ))}
            </div>
          )}

          {sop?.database_locks_md?.trim() && (
            <div className={`mt-4 rounded-2xl border p-4 ${subBoxCls}`}>
              <StudioMarkdown content={sop.database_locks_md} isDay={isDay} />
            </div>
          )}
        </section>
      )}

      {/* 4. State Machine & API Contracts */}
      {(Boolean(sop?.state_machine_md?.trim()) || prd.api_contracts.length > 0) && (
        <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitCommitHorizontal className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-violet-300"}`} />
              <h3 className={`text-sm font-semibold ${headingCls}`}>
                3. Aturan Siklus Status (State Machine) &amp; Kontrak Endpoint API
              </h3>
            </div>
            {prd.api_contracts.length > 0 && (
              <span className={`font-mono text-[10.5px] ${subtleCls}`}>
                {prd.api_contracts.length} endpoint
              </span>
            )}
          </div>

          {sop?.state_machine_md?.trim() && (
            <div className={`mb-4 rounded-2xl border p-4 ${subBoxCls}`}>
              <StudioMarkdown content={sop.state_machine_md} isDay={isDay} />
            </div>
          )}

          {prd.api_contracts.length > 0 && (
            <div className="space-y-2.5">
              {prd.api_contracts.map((api, idx) => (
                <div key={idx} className={`rounded-2xl border p-3.5 ${subBoxCls}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${methodBadgeClass(
                          api.method,
                          isDay
                        )}`}
                      >
                        {api.method}
                      </span>
                      <code className={`font-mono text-xs font-semibold ${headingCls}`}>{api.path}</code>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[10px]">
                      <span
                        className={`rounded-full border px-2 py-0.5 ${
                          isDay
                            ? "border-slate-200 bg-white text-[#475569]"
                            : "border-white/10 bg-white/[0.05] text-slate-300"
                        }`}
                      >
                        auth: {api.auth}
                      </span>
                      {api.feature_ref && <span className={subtleCls}>{api.feature_ref}</span>}
                    </div>
                  </div>
                  {api.summary && <p className={`mt-2 text-xs leading-relaxed ${mutedCls}`}>{api.summary}</p>}
                  {(api.request_body || api.response_sample) && (
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {api.request_body && (
                        <div className="min-w-0">
                          <span className={`font-mono text-[9.5px] uppercase ${subtleCls}`}>Request</span>
                          <pre
                            className={`mt-1 max-h-28 overflow-auto rounded-xl border p-2 font-mono text-[10.5px] ${
                              isDay
                                ? "border-slate-200 bg-[#0f172a] text-slate-200"
                                : "border-white/10 bg-black/50 text-slate-200"
                            }`}
                          >
                            {prettyJson(api.request_body)}
                          </pre>
                        </div>
                      )}
                      {api.response_sample && (
                        <div className="min-w-0">
                          <span className={`font-mono text-[9.5px] uppercase ${subtleCls}`}>Response</span>
                          <pre
                            className={`mt-1 max-h-28 overflow-auto rounded-xl border p-2 font-mono text-[10.5px] ${
                              isDay
                                ? "border-slate-200 bg-[#0f172a] text-emerald-300"
                                : "border-white/10 bg-black/50 text-emerald-200"
                            }`}
                          >
                            {prettyJson(api.response_sample)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 5 & 6. UI 5-States Contract + 5 Laws Pro-Builder SOP (2-column bento on desktop) */}
      {(Boolean(sop?.ui_states_contract_md?.trim()) || Boolean(sop?.pro_builder_sop_md?.trim())) && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {sop?.ui_states_contract_md?.trim() && (
            <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
              <div className="mb-3.5 flex items-center gap-2">
                <LayoutGrid className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
                <h3 className={`text-sm font-semibold ${headingCls}`}>
                  4. Kontrak 5 Kondisi Layar (UI/UX States)
                </h3>
              </div>
              <div className={`rounded-2xl border p-4 ${subBoxCls}`}>
                <StudioMarkdown content={sop.ui_states_contract_md} isDay={isDay} />
              </div>
            </section>
          )}

          {sop?.pro_builder_sop_md?.trim() && (
            <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
              <div className="mb-3.5 flex items-center gap-2">
                <ShieldCheck className={`h-4 w-4 ${isDay ? "text-emerald-600" : "text-emerald-300"}`} />
                <h3 className={`text-sm font-semibold ${headingCls}`}>
                  5. 5 Hukum Wajib SOP Pro-Builder
                </h3>
              </div>
              <div className={`rounded-2xl border p-4 ${subBoxCls}`}>
                <StudioMarkdown content={sop.pro_builder_sop_md} isDay={isDay} />
              </div>
            </section>
          )}
        </div>
      )}

      {/* 7. Conflict Matrix & Technical Risks */}
      {(Boolean(sop?.conflict_matrix_md?.trim()) || prd.risks.length > 0) && (
        <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className={`h-4 w-4 ${isDay ? "text-rose-600" : "text-rose-300"}`} />
              <h3 className={`text-sm font-semibold ${headingCls}`}>
                6. Simulasi Skenario Jahat / Balapan Data (Conflict Matrix) &amp; Risiko
              </h3>
            </div>
            {prd.risks.length > 0 && (
              <span className={`font-mono text-[10.5px] ${subtleCls}`}>{prd.risks.length} risiko</span>
            )}
          </div>

          {sop?.conflict_matrix_md?.trim() && (
            <div className={`mb-4 rounded-2xl border p-4 ${subBoxCls}`}>
              <StudioMarkdown content={sop.conflict_matrix_md} isDay={isDay} />
            </div>
          )}

          {prd.risks.length > 0 && (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {prd.risks.map((rk, idx) => (
                <div key={idx} className={`rounded-2xl border p-3.5 ${subBoxCls}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          rk.impact === "high"
                            ? "text-rose-500"
                            : rk.impact === "medium"
                              ? "text-amber-500"
                              : "text-emerald-500"
                        }`}
                      />
                      <strong className={`text-xs font-semibold ${headingCls}`}>{rk.risk}</strong>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase ${
                        rk.impact === "high"
                          ? isDay
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-rose-400/30 bg-rose-500/12 text-rose-300"
                          : rk.impact === "medium"
                            ? isDay
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : "border-amber-400/30 bg-amber-500/12 text-amber-300"
                            : isDay
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                      }`}
                    >
                      {rk.impact}
                    </span>
                  </div>
                  {rk.mitigation && (
                    <p className={`mt-2 text-[11.5px] leading-relaxed ${mutedCls}`}>
                      Mitigasi: {rk.mitigation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 8. Rollback Plan & Folder Structure */}
      {(Boolean(sop?.rollback_plan_md?.trim()) || prd.folder_tree.length > 0) && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {sop?.rollback_plan_md?.trim() && (
            <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
              <div className="mb-3.5 flex items-center gap-2">
                <RotateCcw className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
                <h3 className={`text-sm font-semibold ${headingCls}`}>
                  7. Rencana Rollback &amp; Pemulihan Aman
                </h3>
              </div>
              <div className={`rounded-2xl border p-4 ${subBoxCls}`}>
                <StudioMarkdown content={sop.rollback_plan_md} isDay={isDay} />
              </div>
            </section>
          )}

          {prd.folder_tree.length > 0 && (
            <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
              <div className="mb-3.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderTree className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`} />
                  <h3 className={`text-sm font-semibold ${headingCls}`}>Peta Struktur Folder</h3>
                </div>
                <span className={`inline-flex items-center gap-1 font-mono text-[10.5px] ${subtleCls}`}>
                  <Server className="h-3 w-3" />
                  <span>{prd.folder_tree.length} entri</span>
                </span>
              </div>
              <pre
                className={`max-h-72 overflow-auto rounded-2xl border p-4 font-mono text-[11px] leading-relaxed ${
                  isDay
                    ? "border-slate-200 bg-[#0f172a] text-slate-200"
                    : "border-white/10 bg-[#07090f] text-slate-200"
                }`}
              >
                {folderAscii}
              </pre>
            </section>
          )}
        </div>
      )}
    </div>
  );
});
