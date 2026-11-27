"use client";

import { memo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Folder,
  FolderOpen,
  Network,
  Pencil,
  ShieldAlert,
  Target,
  Terminal
} from "lucide-react";
import type { PrdDoc } from "@/lib/plan-engine/schema";
import {
  formatFolderTreeText,
  type FolderTreeNode
} from "@/lib/plan-engine/studio-helpers";
import { useTransientFlag, useTransientValue } from "@/lib/use-transient-flag";
import { buildCurlCommand, prettyJson } from "./prd-helpers";

function methodBadgeClass(method: string, isDay: boolean): string {
  if (isDay) {
    if (method === "GET") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    if (method === "POST") return "border-blue-200 bg-blue-50 text-[#1d4ed8]";
    if (method === "PUT" || method === "PATCH") return "border-amber-200 bg-amber-50 text-amber-700";
    if (method === "DELETE") return "border-rose-200 bg-rose-50 text-rose-700";
    return "border-[#0f172a]/10 bg-[#f1f5f9] text-[#334155]";
  }
  if (method === "GET") return "border-emerald-400/30 bg-emerald-500/14 text-emerald-300";
  if (method === "POST") return "border-sky-400/30 bg-sky-500/14 text-sky-300";
  if (method === "PUT" || method === "PATCH") return "border-amber-400/30 bg-amber-500/14 text-amber-300";
  if (method === "DELETE") return "border-rose-400/30 bg-rose-500/14 text-rose-300";
  return "border-white/15 bg-white/10 text-white";
}

export const PrdApiAndFolderSection = memo(function PrdApiAndFolderSection({
  prd,
  folderNodes,
  isDay,
  onToast
}: {
  prd: PrdDoc;
  folderNodes: FolderTreeNode[];
  isDay: boolean;
  onToast?: (msg: string) => void;
}) {
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const [selectedApiIdx, setSelectedApiIdx] = useState(0);
  const [copiedKey, triggerCopiedKey] = useTransientValue<string>(1800);
  const [copiedTree, triggerCopiedTree] = useTransientFlag(1800);

  const activeApi = prd.api_contracts[selectedApiIdx] || prd.api_contracts[0] || null;

  async function copyApiText(key: string, text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      triggerCopiedKey(key, 1800);
      onToast?.(`${label} tersalin`);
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

  return (
    <section id="prd-api-folder" className="scroll-mt-6 space-y-4">
      {/* API Explorer Split Workspace */}
      <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
              }`}
            >
              SECTION 07
            </span>
            <h3
              className={`font-display mt-2 text-lg font-bold tracking-[-0.02em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              API Explorer &amp; Project Structure
            </h3>
          </div>
          <span className={`font-mono text-[10.5px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
            {prd.api_contracts.length} endpoint · {prd.folder_tree.length} entri folder
          </span>
        </div>

        {prd.api_contracts.length > 0 ? (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Endpoint List (Left 5/12) */}
            <div className="space-y-1.5 lg:col-span-5">
              <div
                className={`mb-2 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                  isDay ? "text-[#64748b]" : "text-slate-400"
                }`}
              >
                <Network className="h-3.5 w-3.5" />
                <span>Daftar Endpoint ({prd.api_contracts.length})</span>
              </div>

              {prd.api_contracts.map((api, idx) => {
                const active = selectedApiIdx === idx;
                return (
                  <button
                    key={`${api.method}-${api.path}-${idx}`}
                    type="button"
                    onClick={() => setSelectedApiIdx(idx)}
                    className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                      active
                        ? isDay
                          ? "border-[#2563eb] bg-blue-50/60"
                          : "border-emerald-400/40 bg-emerald-500/[0.08]"
                        : isDay
                          ? "border-[#0f172a]/[0.08] bg-[#f8fafc] hover:bg-white"
                          : "border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.05]"
                    }`}
                  >
                    <span
                      className={`w-14 shrink-0 rounded-md border py-0.5 text-center font-mono text-[10px] font-semibold ${methodBadgeClass(
                        api.method,
                        isDay
                      )}`}
                    >
                      {api.method}
                    </span>
                    <code
                      className={`min-w-0 flex-1 truncate font-mono text-[11.5px] font-medium ${
                        isDay ? "text-[#0f172a]" : "text-slate-100"
                      }`}
                    >
                      {api.path}
                    </code>
                  </button>
                );
              })}
            </div>

            {/* Right Contract Inspector (7/12) */}
            <div className="lg:col-span-7">
              {activeApi && (
                <div
                  className={`rounded-2xl border p-4 sm:p-5 ${
                    isDay
                      ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                      : "border-white/10 bg-[#080a0f]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-bold ${methodBadgeClass(
                          activeApi.method,
                          isDay
                        )}`}
                      >
                        {activeApi.method}
                      </span>
                      <code
                        className={`font-mono text-xs font-semibold ${
                          isDay ? "text-[#0f172a]" : "text-white"
                        }`}
                      >
                        {activeApi.path}
                      </code>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void copyApiText("curl", buildCurlCommand(activeApi), "Perintah cURL")
                        }
                        className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 font-mono text-[10px] font-medium transition ${
                          isDay
                            ? "border-[#0f172a]/[0.10] bg-white text-[#334155] hover:text-[#0f172a]"
                            : "border-white/12 bg-white/[0.05] text-slate-200 hover:bg-white/12"
                        }`}
                      >
                        {copiedKey === "curl" ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Terminal className="h-3 w-3" />
                        )}
                        <span>{copiedKey === "curl" ? "cURL Tersalin" : "Copy cURL"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void copyApiText(
                            "contract",
                            JSON.stringify(activeApi, null, 2),
                            "Kontrak Endpoint JSON"
                          )
                        }
                        className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 font-mono text-[10px] font-semibold transition ${
                          isDay
                            ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                            : "bg-white text-[#090b10] hover:bg-slate-100"
                        }`}
                      >
                        {copiedKey === "contract" ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedKey === "contract" ? "Tersalin" : "Copy Contract"}</span>
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 ${
                        isDay
                          ? "border-[#0f172a]/[0.09] bg-white text-[#475569]"
                          : "border-white/10 bg-white/[0.04] text-slate-300"
                      }`}
                    >
                      auth: {activeApi.auth}
                    </span>
                    {activeApi.feature_ref && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 ${
                          isDay
                            ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                            : "border-sky-400/25 bg-sky-500/10 text-sky-300"
                        }`}
                      >
                        fitur: {activeApi.feature_ref}
                      </span>
                    )}
                  </div>

                  {activeApi.summary && (
                    <p
                      className={`mt-3 text-xs leading-relaxed ${
                        isDay ? "text-[#334155]" : "text-slate-300"
                      }`}
                    >
                      {activeApi.summary}
                    </p>
                  )}

                  <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeApi.request_body && (
                      <div>
                        <span
                          className={`mb-1 block font-mono text-[10px] font-semibold uppercase ${
                            isDay ? "text-[#64748b]" : "text-slate-400"
                          }`}
                        >
                          Request Body
                        </span>
                        <pre
                          className={`max-h-48 overflow-auto rounded-xl border p-3 font-mono text-[11px] ${
                            isDay
                              ? "border-[#0f172a]/[0.08] bg-white text-[#0f172a]"
                              : "border-white/8 bg-[#05060a] text-slate-200"
                          }`}
                        >
                          {prettyJson(activeApi.request_body)}
                        </pre>
                      </div>
                    )}
                    {activeApi.response_sample && (
                      <div className={activeApi.request_body ? "" : "md:col-span-2"}>
                        <span
                          className={`mb-1 block font-mono text-[10px] font-semibold uppercase ${
                            isDay ? "text-emerald-700" : "text-emerald-300"
                          }`}
                        >
                          Response Sample
                        </span>
                        <pre
                          className={`max-h-48 overflow-auto rounded-xl border p-3 font-mono text-[11px] ${
                            isDay
                              ? "border-emerald-200 bg-white text-emerald-900"
                              : "border-emerald-400/15 bg-[#05060a] text-emerald-200"
                          }`}
                        >
                          {prettyJson(activeApi.response_sample)}
                        </pre>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <p
            className={`mt-4 rounded-xl border p-4 text-xs ${
              isDay
                ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#475569]"
                : "border-white/10 bg-white/[0.02] text-slate-400"
            }`}
          >
            Tidak ada kontrak REST API pada arsitektur PRD ini (client-only / stateless).
          </p>
        )}
      </div>

      {/* Interactive Collapsible Project Folder Tree */}
      {folderNodes.length > 0 && (
        <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div
              className={`flex items-center gap-2 text-sm font-semibold ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              <FolderOpen className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-emerald-400"}`} />
              <span>Project Structure &amp; Tanggung Jawab File ({prd.folder_tree.length} entri)</span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyFolderTree()}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-white text-[#334155] hover:text-[#0f172a]"
                  : "border-white/12 bg-white/[0.05] text-slate-200 hover:bg-white/12"
              }`}
            >
              {copiedTree ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedTree ? "Tree Tersalin" : "Salin Tree"}</span>
            </button>
          </div>
          <div
            className={`rounded-2xl border p-4 ${
              isDay
                ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                : "border-white/10 bg-[#080a0f]"
            }`}
          >
            <InteractiveFolderTree nodes={folderNodes} depth={0} isDay={isDay} />
          </div>
        </div>
      )}
    </section>
  );
});

function InteractiveFolderTree({
  nodes,
  depth,
  isDay
}: {
  nodes: FolderTreeNode[];
  depth: number;
  isDay: boolean;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  return (
    <ul
      className={
        depth > 0
          ? `ml-4 border-l pl-3 ${isDay ? "border-[#cbd5e1]" : "border-white/10"}`
          : "space-y-0.5"
      }
    >
      {nodes.map((node) => {
        const hasKids = node.children.length > 0;
        const isClosed = Boolean(collapsed[node.fullPath]);
        return (
          <li key={node.fullPath} className="py-0.5">
            <div
              onClick={() => {
                if (hasKids) {
                  setCollapsed((c) => ({ ...c, [node.fullPath]: !c[node.fullPath] }));
                }
              }}
              className={`flex flex-wrap items-baseline gap-2 rounded-lg px-2 py-1 ${
                hasKids ? "cursor-pointer" : ""
              } ${isDay ? "hover:bg-white" : "hover:bg-white/[0.04]"}`}
            >
              <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                {hasKids ? (
                  isClosed ? (
                    <ChevronRight className="h-3 w-3 opacity-60" />
                  ) : (
                    <ChevronDown className="h-3 w-3 opacity-60" />
                  )
                ) : (
                  <span className="inline-block w-3" />
                )}
                {node.isDir ? (
                  <Folder
                    className={`h-3.5 w-3.5 shrink-0 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`}
                  />
                ) : (
                  <FileCode2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isDay ? "text-emerald-600" : "text-emerald-400"
                    }`}
                  />
                )}
                <span
                  className={
                    node.isDir
                      ? isDay
                        ? "font-semibold text-[#0f172a]"
                        : "font-semibold text-white"
                      : isDay
                        ? "text-[#334155]"
                        : "text-slate-200"
                  }
                >
                  {node.name}
                  {node.isDir ? "/" : ""}
                </span>
              </span>
              {node.purpose && (
                <span className={`text-[11px] ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                  — {node.purpose}
                </span>
              )}
            </div>
            {hasKids && !isClosed && (
              <InteractiveFolderTree nodes={node.children} depth={depth + 1} isDay={isDay} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export const PrdRisksAndMetricsSection = memo(function PrdRisksAndMetricsSection({
  prd,
  isDay,
  onSavePrd
}: {
  prd: PrdDoc;
  isDay: boolean;
  onSavePrd?: (nextPrd: PrdDoc) => void;
}) {
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";
  const [focusRiskIdx, setFocusRiskIdx] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [metricsDraft, setMetricsDraft] = useState(
    prd.metrics.map((m) => `${m.name} | ${m.target}`).join("\n")
  );
  const [risksDraft, setRisksDraft] = useState(
    prd.risks.map((r) => `${r.impact} | ${r.risk} | ${r.mitigation}`).join("\n")
  );

  function openEdit() {
    setMetricsDraft(prd.metrics.map((m) => `${m.name} | ${m.target}`).join("\n"));
    setRisksDraft(prd.risks.map((r) => `${r.impact} | ${r.risk} | ${r.mitigation}`).join("\n"));
    setEditing(true);
  }

  function saveEdit() {
    if (!onSavePrd) return;
    const nextMetrics = metricsDraft
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [name, ...rest] = l.split("|");
        return { name: (name || "").trim(), target: rest.join("|").trim() || "-" };
      })
      .filter((m) => m.name);

    const nextRisks = risksDraft
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [impRaw, riskRaw, ...mitRest] = l.split("|");
        const imp = (impRaw || "").trim().toLowerCase();
        const impact: "low" | "medium" | "high" =
          imp === "high" || imp === "low" ? imp : "medium";
        return {
          impact,
          risk: (riskRaw || impRaw || "").trim(),
          mitigation: mitRest.join("|").trim()
        };
      })
      .filter((r) => r.risk);

    onSavePrd({ ...prd, metrics: nextMetrics, risks: nextRisks });
    setEditing(false);
  }

  const inputCls = isDay
    ? "w-full rounded-xl border border-[#0f172a]/[0.12] bg-white px-3 py-2 font-mono text-xs text-[#0f172a] outline-none focus:border-[#2563eb]"
    : "w-full rounded-xl border border-white/14 bg-[#080a0f] px-3 py-2 font-mono text-xs text-white outline-none focus:border-white/30";

  // Map real PRD risks onto a visual 3x3 Impact x Likelihood grid (high->row 0, medium->row 1, low->row 2)
  const matrixRows: Array<{ impact: "high" | "medium" | "low"; label: string }> = [
    { impact: "high", label: "High" },
    { impact: "medium", label: "Medium" },
    { impact: "low", label: "Low" }
  ];

  function cellItems(impact: "high" | "medium" | "low", colIdx: number) {
    return prd.risks
      .map((r, idx) => ({ r, idx }))
      .filter(({ r, idx }) => {
        if (r.impact !== impact) return false;
        const derivedCol = impact === "high" ? (idx % 2 === 0 ? 2 : 1) : impact === "medium" ? 1 : 0;
        return derivedCol === colIdx;
      });
  }

  return (
    <section id="prd-risks" className="scroll-mt-6 space-y-4">
      <div className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
              }`}
            >
              SECTION 08
            </span>
            <h3
              className={`font-display mt-2 text-lg font-bold tracking-[-0.02em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Risks Register, Risk Matrix 3x3 &amp; Target Success Metrics
            </h3>
            <p className={`mt-0.5 text-xs ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
              Fokus pada risiko nyata &amp; target KPI yang dapat diukur saat rilis (tanpa grafik palsu).
            </p>
          </div>

          {onSavePrd && !editing && (
            <button
              type="button"
              onClick={openEdit}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-white text-[#334155]"
                  : "border-white/12 bg-white/[0.05] text-slate-200"
              }`}
            >
              <Pencil className="h-3 w-3" />
              <span>Edit Risiko &amp; Metrik</span>
            </button>
          )}
        </div>

        {editing && (
          <div
            className={`mt-4 space-y-3 rounded-2xl border p-4 ${
              isDay ? "border-blue-200 bg-blue-50/45" : "border-sky-400/25 bg-[#0a0d16]"
            }`}
          >
            <label className="block">
              <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                Target Success Metrics (format: Nama Metrik | Target)
              </span>
              <textarea
                rows={3}
                value={metricsDraft}
                onChange={(e) => setMetricsDraft(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={`mb-1 block font-mono text-[10px] uppercase ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                Risks Register (format: high/medium/low | Risiko | Mitigasi)
              </span>
              <textarea
                rows={4}
                value={risksDraft}
                onChange={(e) => setRisksDraft(e.target.value)}
                className={inputCls}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className={`h-8 rounded-full border px-3.5 text-xs ${
                  isDay ? "border-[#0f172a]/12 bg-white text-[#475569]" : "border-white/12 text-slate-300"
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
                <span>Simpan</span>
              </button>
            </div>
          </div>
        )}

        {/* Target Success Metrics Cards (Real PRD Data) */}
        {prd.metrics.length > 0 && (
          <div className="mt-5">
            <div
              className={`mb-2.5 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                isDay ? "text-[#1d4ed8]" : "text-emerald-300"
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              <span>Target Success Metrics ({prd.metrics.length})</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {prd.metrics.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl border p-4 ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                      : "border-white/[0.08] bg-white/[0.025]"
                  }`}
                >
                  <span
                    className={`block font-mono text-[10px] uppercase tracking-[0.08em] ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    {m.name}
                  </span>
                  <strong
                    className={`mt-1.5 block text-sm font-semibold ${
                      isDay ? "text-[#0f172a]" : "text-white"
                    }`}
                  >
                    {m.target}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Risk Matrix 3x3 + Risk Register Split */}
        {prd.risks.length > 0 && (
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Risk Matrix 3x3 (Left 5/12) */}
            <div
              className={`rounded-2xl border p-4 lg:col-span-5 ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                  : "border-white/[0.08] bg-[#080a0f]"
              }`}
            >
              <div className="mb-3 flex items-center gap-1.5">
                <ShieldAlert
                  className={`h-3.5 w-3.5 ${isDay ? "text-amber-600" : "text-amber-400"}`}
                />
                <h4 className={`text-xs font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  Risk Matrix (3x3)
                </h4>
              </div>

              <div className="space-y-1.5">
                {matrixRows.map((row, rIdx) => (
                  <div key={row.impact} className="grid grid-cols-[54px_1fr_1fr_1fr] items-center gap-1.5">
                    <span
                      className={`font-mono text-[10px] ${
                        isDay ? "text-[#64748b]" : "text-slate-400"
                      }`}
                    >
                      {row.label}
                    </span>
                    {[0, 1, 2].map((cIdx) => {
                      const severity = (2 - rIdx) + cIdx;
                      const cellBg =
                        severity >= 3
                          ? isDay
                            ? "border-rose-200 bg-rose-50/90"
                            : "border-rose-400/25 bg-rose-500/12"
                          : severity === 2
                            ? isDay
                              ? "border-amber-200 bg-amber-50/90"
                              : "border-amber-400/20 bg-amber-500/10"
                            : isDay
                              ? "border-emerald-200 bg-emerald-50/85"
                              : "border-emerald-400/20 bg-emerald-500/10";
                      const items = cellItems(row.impact, cIdx);
                      return (
                        <div
                          key={cIdx}
                          className={`flex min-h-[46px] flex-wrap items-center justify-center gap-1 rounded-xl border p-1.5 ${cellBg}`}
                        >
                          {items.map(({ idx }) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setFocusRiskIdx(idx)}
                              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold transition ${
                                focusRiskIdx === idx
                                  ? isDay
                                    ? "bg-[#0f172a] text-white"
                                    : "bg-white text-[#090b10]"
                                  : isDay
                                    ? "bg-white text-[#0f172a] shadow-xs"
                                    : "bg-black/45 text-white"
                              }`}
                            >
                              R-{String(idx + 1).padStart(2, "0")}
                            </button>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ))}
                <div
                  className={`grid grid-cols-[54px_1fr_1fr_1fr] pt-1 text-center font-mono text-[10px] ${
                    isDay ? "text-[#64748b]" : "text-slate-400"
                  }`}
                >
                  <span />
                  <span>Low</span>
                  <span>Medium</span>
                  <span>High</span>
                </div>
              </div>
            </div>

            {/* Risk Register List (Right 7/12) */}
            <div className="space-y-2.5 lg:col-span-7">
              {prd.risks.map((r, idx) => {
                const focused = focusRiskIdx === idx;
                return (
                  <div
                    key={idx}
                    onClick={() => setFocusRiskIdx(idx)}
                    className={`cursor-pointer rounded-2xl border p-3.5 text-xs transition ${
                      focused
                        ? isDay
                          ? "border-[#2563eb] bg-blue-50/45"
                          : "border-emerald-400/40 bg-emerald-500/[0.06]"
                        : isDay
                          ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                          : "border-white/[0.08] bg-white/[0.025]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-medium">
                        <span
                          className={`font-mono text-[10.5px] font-semibold ${
                            isDay ? "text-[#1d4ed8]" : "text-sky-300"
                          }`}
                        >
                          R-{String(idx + 1).padStart(2, "0")}
                        </span>
                        <AlertTriangle
                          className={`h-3.5 w-3.5 shrink-0 ${
                            r.impact === "high"
                              ? "text-rose-500"
                              : r.impact === "medium"
                                ? "text-amber-500"
                                : "text-emerald-500"
                          }`}
                        />
                        <span className={isDay ? "text-[#0f172a]" : "text-white"}>{r.risk}</span>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase ${
                          r.impact === "high"
                            ? isDay
                              ? "border-rose-200 bg-rose-50 text-rose-700"
                              : "border-rose-400/30 bg-rose-500/14 text-rose-300"
                            : r.impact === "medium"
                              ? isDay
                                ? "border-amber-200 bg-amber-50 text-amber-700"
                                : "border-amber-400/30 bg-amber-500/14 text-amber-300"
                              : isDay
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-emerald-400/30 bg-emerald-500/14 text-emerald-300"
                        }`}
                      >
                        impact: {r.impact}
                      </span>
                    </div>
                    {r.mitigation && (
                      <p className={`mt-2 pl-6 ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                        <strong className={isDay ? "text-[#0f172a]" : "text-slate-200"}>
                          Mitigasi:
                        </strong>{" "}
                        {r.mitigation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
});
