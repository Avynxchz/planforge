"use client";

import { memo, useState } from "react";
import {
  Clock,
  Loader2,
  Play,
  Radar,
  RotateCcw,
  ScanSearch,
  Search,
  Square,
  Terminal,
  Zap
} from "lucide-react";
import {
  formatContextLabel,
  getVendorMonogram,
  resolveModelLogo
} from "@/lib/ai/brand-logos";
import { formatModelName, type ModelCatalogItem, type ProviderId } from "@/lib/ai/providers";
import type { StageKey } from "../types";

export interface ProbeEntry {
  state: "pending" | "ok" | "err";
  latencyMs?: number;
  reason?: string;
}

interface ByokModelCatalogProps {
  isDay: boolean;
  provider: ProviderId;
  activeStage: StageKey;
  activeModel: string;
  search: string;
  freeOnly: boolean;
  statusFilter: "all" | "active" | "failed";
  manualModel: string;
  displayedModels: ModelCatalogItem[];
  gatewayCombos: ModelCatalogItem[];
  gatewayLoaded: boolean;
  totalMatched: number;
  probes: Record<string, ProbeEntry>;
  probeStats: { ok: number; err: number; fastestModel: string; fastestMs: number };
  allChatCount: number;
  uncheckedCount: number;
  scanning: boolean;
  scanModeLabel: string;
  scanPct: number;
  scanProgress: { done: number; total: number; batch: number; totalBatches: number };
  currentlyTesting: string[];
  scanNotice: string;
  onSearchChange: (v: string) => void;
  onStatusFilterChange: (v: "all" | "active" | "failed") => void;
  onFreeOnlyChange: (v: boolean) => void;
  onManualModelChange: (v: string) => void;
  onAssignModel: (modelId: string, applyAll: boolean) => void;
  onTestModel: (modelId: string) => void;
  onApplyFastest: () => void;
  onScanVisible: () => void;
  onScanRemaining: () => void;
  onScanAll: () => void;
  onStopScan: () => void;
  onShowMore: () => void;
}

export const ByokModelCatalog = memo(function ByokModelCatalog({
  isDay,
  provider,
  activeStage,
  activeModel,
  search,
  freeOnly,
  statusFilter,
  manualModel,
  displayedModels,
  gatewayCombos,
  gatewayLoaded,
  totalMatched,
  probes,
  probeStats,
  allChatCount,
  uncheckedCount,
  scanning,
  scanModeLabel,
  scanPct,
  scanProgress,
  currentlyTesting,
  scanNotice,
  onSearchChange,
  onStatusFilterChange,
  onFreeOnlyChange,
  onManualModelChange,
  onAssignModel,
  onTestModel,
  onApplyFastest,
  onScanVisible,
  onScanRemaining,
  onScanAll,
  onStopScan,
  onShowMore
}: ByokModelCatalogProps) {
  const [brokenUrls, setBrokenUrls] = useState<Record<string, true>>({});
  const checkedCount = Math.max(0, allChatCount - uncheckedCount);
  const hasPartialScan = checkedCount > 0 && uncheckedCount > 0;
  const allScanned = allChatCount > 0 && uncheckedCount === 0;
  const inputCls = isDay
    ? "rounded-xl border border-[#0f172a]/[0.10] bg-white text-[#0f172a] placeholder-[#94a3b8] outline-none focus:border-[#2563eb]"
    : "rounded-xl border border-white/12 bg-[#080a0f] text-white placeholder-slate-500 outline-none focus:border-white/30";
  const primaryBtnCls = isDay
    ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
    : "bg-white text-[#090b10] hover:bg-slate-100";
  const secondaryBtnCls = isDay
    ? "border-[#0f172a]/[0.11] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
    : "border-white/14 bg-white/[0.05] text-slate-200 hover:bg-white/10 hover:text-white";

  return (
    <div className="space-y-3">
      {gatewayLoaded && (
        <div className="grid gap-2 rounded-xl border border-current/15 p-3">
          {gatewayCombos.length ? (
            <div className="grid gap-2">
              <div className="flex flex-wrap items-end gap-2">
                <label className="grid min-w-[200px] flex-1 gap-1.5 text-xs font-semibold">
                  Combo 9Router (tahap aktif: {activeStage.toUpperCase()})
                  <select aria-label="Combo 9Router" className={`h-9 w-full px-2 font-mono text-xs ${inputCls}`}
                    value={gatewayCombos.some(combo => combo.id === activeModel) ? activeModel : ""}
                    onChange={e => onAssignModel(e.target.value, false)}>
                    <option value="" disabled>Pilih combo untuk tahap {activeStage}</option>
                    {gatewayCombos.map(combo => <option key={combo.id} value={combo.id}>{combo.id}</option>)}
                  </select>
                </label>
                {gatewayCombos.some(combo => combo.id === activeModel) && (
                  <button type="button" onClick={() => onAssignModel(activeModel, true)}
                    className={`h-9 rounded-full border px-3 text-xs font-semibold transition ${secondaryBtnCls}`}>
                    Pasang combo ke semua tahap
                  </button>
                )}
              </div>
              <p className={`text-[11px] ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                Tips: jika PRD gagal saat memakai combo round-robin, uji satu model langsung dari daftar di bawah dulu agar penyebabnya mudah dilacak.
              </p>
            </div>
          ) : (
            <p className="text-xs">Gateway belum mencantumkan combo di katalog. Masukkan nama combo di kolom ID manual jika tersedia.</p>
          )}
        </div>
      )}
      {/* Radar Availability Bar (Image 1 streamlined horizontal bar) */}
      {provider !== "demo" && (
        <div
          className={`rounded-2xl border px-3.5 py-2.5 ${
            isDay
              ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
              : "border-white/10 bg-white/[0.025]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full border ${
                  isDay
                    ? "border-blue-200 bg-blue-50 text-[#2563eb]"
                    : "border-emerald-400/25 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                {scanning && (
                  <>
                    <span
                      className={`pf-pulse-ring pointer-events-none absolute inset-0.5 rounded-full border ${
                        isDay ? "border-[#2563eb]" : "border-emerald-400"
                      }`}
                    />
                    <span
                      className="pf-radar-sweep pointer-events-none absolute inset-0 rounded-full"
                      style={{
                        background: isDay
                          ? "conic-gradient(from 0deg, transparent 62%, rgba(37,99,235,0.38) 100%)"
                          : "conic-gradient(from 0deg, transparent 62%, rgba(52,211,153,0.45) 100%)"
                      }}
                    />
                  </>
                )}
                <Radar className="relative z-10 h-4 w-4" />
              </span>

              <span className={`text-xs font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                {scanning ? scanModeLabel : "Radar Ketersediaan Model"}
              </span>

              {scanning && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                    isDay ? "bg-blue-50 text-[#1d4ed8]" : "bg-sky-500/15 text-sky-300"
                  }`}
                >
                  {scanProgress.done}/{scanProgress.total} ({scanPct}%)
                  {scanProgress.totalBatches > 1
                    ? ` · B${scanProgress.batch}/${scanProgress.totalBatches}`
                    : ""}
                </span>
              )}

              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                  isDay
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span>Aktif: {probeStats.ok}</span>
              </span>

              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                  isDay
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-rose-400/25 bg-rose-500/12 text-rose-300"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                <span>Gagal: {probeStats.err}</span>
              </span>

              {hasPartialScan && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                    isDay
                      ? "border-[#0f172a]/[0.10] bg-white text-[#475569]"
                      : "border-white/12 bg-white/[0.04] text-slate-300"
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                  <span>Sisa: {uncheckedCount}</span>
                </span>
              )}

              {probeStats.fastestModel && (
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[10.5px] ${
                    isDay ? "text-[#475569]" : "text-slate-400"
                  }`}
                >
                  <Clock className="h-3 w-3 opacity-70" />
                  <span>
                    Tercepat:{" "}
                    <strong className={isDay ? "text-[#0f172a]" : "text-white"}>
                      {probeStats.fastestMs} ms
                    </strong>
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {probeStats.fastestModel && !scanning && (
                <button
                  type="button"
                  onClick={onApplyFastest}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
                    isDay
                      ? "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                      : "border-emerald-400/30 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20"
                  }`}
                >
                  <Play className="h-3 w-3" />
                  <span>Pakai Tercepat</span>
                </button>
              )}

              {scanning ? (
                <button
                  type="button"
                  onClick={onStopScan}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-rose-600 px-3.5 text-[11px] font-semibold text-white transition hover:bg-rose-500"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop Scan</span>
                </button>
              ) : hasPartialScan ? (
                <>
                  <button
                    type="button"
                    onClick={onScanAll}
                    title="Pindai ulang seluruh model chat dari awal (hasil sebelumnya tetap aman jika dihentikan)"
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium transition ${secondaryBtnCls}`}
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Scan Ulang ({allChatCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={onScanRemaining}
                    title="Pindai sisa model yang belum dicek lalu gabungkan ke hasil Aktif & Gagal saat ini"
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[11px] font-semibold transition ${primaryBtnCls}`}
                  >
                    <ScanSearch className="h-3.5 w-3.5" />
                    <span>Scan Sisa ({uncheckedCount})</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onScanVisible}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium transition ${secondaryBtnCls}`}
                  >
                    <Radar className="h-3.5 w-3.5" />
                    <span>Scan Tampil</span>
                  </button>
                  <button
                    type="button"
                    onClick={onScanAll}
                    title={
                      allScanned
                        ? "Pindai ulang seluruh model chat di katalog"
                        : "Pindai seluruh model chat di katalog secara bertahap (aman dari rate-limit)"
                    }
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[11px] font-semibold transition ${primaryBtnCls}`}
                  >
                    {allScanned ? (
                      <RotateCcw className="h-3.5 w-3.5" />
                    ) : (
                      <ScanSearch className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {allScanned ? `Scan Ulang (${allChatCount})` : `Scan Semua (${allChatCount})`}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>

          {scanning && (
            <div className="mt-2.5 space-y-2">
              <div
                className={`relative h-1.5 w-full overflow-hidden rounded-full ${
                  isDay ? "bg-[#e2e8f0]" : "bg-white/10"
                }`}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-emerald-400 transition-[width] duration-300"
                  style={{ width: `${Math.max(4, scanPct)}%` }}
                />
                <div className="pf-shimmer-bar pointer-events-none absolute inset-y-0 left-0 w-1/3" />
              </div>

              {currentlyTesting.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`font-mono text-[10px] uppercase tracking-wider ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    Sedang ping:
                  </span>
                  {currentlyTesting.map((m) => (
                    <span
                      key={m}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                        isDay
                          ? "border-blue-200 bg-white text-[#0f172a]"
                          : "border-white/12 bg-black/40 text-slate-200"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      <span className="max-w-[140px] truncate">{formatModelName(m)}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {scanNotice && (
            <p
              className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                isDay
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-amber-400/25 bg-amber-500/10 text-amber-200"
              }`}
            >
              {scanNotice}
            </p>
          )}
        </div>
      )}

      {/* Search + Status Filter + Catalog Card */}
      <div
        className={`rounded-2xl border p-3 ${
          isDay ? "border-[#0f172a]/[0.08] bg-[#f8fafc]/70" : "border-white/10 bg-white/[0.02]"
        }`}
      >
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search
              className={`pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 ${
                isDay ? "text-[#64748b]" : "text-slate-500"
              }`}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={`Cari model untuk ${activeStage}...`}
              className={`h-9 w-full pl-8 pr-3 text-xs ${inputCls}`}
            />
          </div>

          <div
            className={`inline-flex rounded-full border p-0.5 text-[11px] ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-white"
                : "border-white/10 bg-[#080a0f]"
            }`}
          >
            {(
              [
                { id: "all", label: "Semua" },
                { id: "active", label: `Aktif (${probeStats.ok})` },
                { id: "failed", label: `Gagal (${probeStats.err})` }
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onStatusFilterChange(t.id)}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  statusFilter === t.id
                    ? isDay
                      ? "bg-blue-50 font-semibold text-[#1d4ed8] ring-1 ring-inset ring-blue-200"
                      : "bg-white font-semibold text-[#090b10]"
                    : isDay
                      ? "text-[#475569] hover:text-[#0f172a]"
                      : "text-slate-400 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <label
            className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-white text-[#334155]"
                : "border-white/10 bg-[#080a0f] text-slate-300"
            }`}
          >
            <input
              type="checkbox"
              checked={freeOnly}
              style={{ colorScheme: isDay ? "light" : "dark" }}
              onChange={(e) => onFreeOnlyChange(e.target.checked)}
              className={isDay ? "accent-[#2563eb]" : "accent-emerald-400"}
            />
            <span>Gratis</span>
          </label>
        </div>

        {/* Model List with Official WebP Logos */}
        <div
          className={`max-h-[212px] divide-y overflow-y-auto rounded-xl border ${
            isDay
              ? "divide-[#0f172a]/[0.06] border-[#0f172a]/[0.08] bg-white"
              : "divide-white/[0.06] border-white/[0.08] bg-[#080a0f]"
          }`}
          style={{ contain: "content" }}
        >
          {displayedModels.length === 0 ? (
            <p
              className={`p-5 text-center font-mono text-xs ${
                isDay ? "text-[#64748b]" : "text-slate-500"
              }`}
            >
              {statusFilter === "active"
                ? 'Belum ada model berstatus Aktif di filter ini. Klik "Hubungkan & Scan" atau "Scan Semua".'
                : statusFilter === "failed"
                  ? "Tidak ada model gagal di filter ini."
                  : 'Tidak ada model cocok. Klik "Hubungkan & Scan" atau tempel ID manual di bawah.'}
            </p>
          ) : (
            <>
              {displayedModels.map((m) => {
                const isCur = activeModel === m.id;
                const probe = probes[m.id];
                const isFailed = probe?.state === "err";
                const logo = resolveModelLogo(m, provider, isDay);
                const validLogo = logo && !brokenUrls[logo.src] ? logo : null;
                const monogram = !validLogo ? getVendorMonogram(m.id, m.ownedBy) : null;
                const ctxLabel = formatContextLabel(m.contextLength);

                return (
                  <div
                    key={m.id}
                    onClick={(e) => onAssignModel(m.id, e.ctrlKey || e.metaKey)}
                    className={`group flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
                      isCur
                        ? isDay
                          ? "bg-blue-50/80"
                          : "bg-emerald-500/10"
                        : isFailed
                          ? "opacity-70 hover:opacity-100"
                          : isDay
                            ? "hover:bg-[#f8fafc]"
                            : "hover:bg-white/[0.04]"
                    }`}
                  >
                    {/* Left: Official WebP Brand Logo + Name + Monospace ID */}
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        title={validLogo ? validLogo.brand : monogram?.label}
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border p-1 ${
                          isDay
                            ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                            : "border-white/10 bg-white/[0.05]"
                        }`}
                      >
                        {validLogo ? (
                          <img
                            src={validLogo.src}
                            alt={validLogo.brand}
                            width={18}
                            height={18}
                            decoding="async"
                            onError={() =>
                              setBrokenUrls((prev) =>
                                prev[validLogo.src] ? prev : { ...prev, [validLogo.src]: true }
                              )
                            }
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span
                            className={`font-mono text-[9.5px] font-bold tracking-tight ${
                              isDay ? "text-[#475569]" : "text-slate-300"
                            }`}
                          >
                            {monogram?.code || "AI"}
                          </span>
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`truncate text-xs font-bold tracking-[-0.01em] ${
                              isCur
                                ? isDay
                                  ? "text-[#1d4ed8]"
                                  : "text-emerald-300"
                                : isDay
                                  ? "text-[#0f172a]"
                                  : "text-white"
                            }`}
                          >
                            {m.name}
                          </span>
                          {m.isCombo && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                                isDay
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-sky-400/15 text-sky-300"
                              }`}
                            >
                              COMBO
                            </span>
                          )}
                          {m.free && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                                isDay
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-emerald-400/15 text-emerald-300"
                              }`}
                            >
                              FREE
                            </span>
                          )}
                          {m.contextLength && (
                            <span
                              className={`font-mono text-[10px] sm:hidden ${
                                isDay ? "text-[#64748b]" : "text-slate-500"
                              }`}
                            >
                              {Math.round(m.contextLength / 1000)}K
                            </span>
                          )}
                        </div>
                        <span
                          className={`block truncate font-mono text-[10.5px] ${
                            isDay ? "text-[#64748b]" : "text-slate-500"
                          }`}
                        >
                          {m.id}
                        </span>
                      </div>
                    </div>

                    {/* Center: Status Pill */}
                    <div className="flex shrink-0 items-center gap-3">
                      {probe?.state === "ok" ? (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${
                            isDay
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          <span>Aktif · {probe.latencyMs} ms</span>
                        </span>
                      ) : probe?.state === "err" ? (
                        <span
                          title={probe.reason}
                          className={`inline-flex max-w-[168px] items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${
                            isDay
                              ? "border-rose-200 bg-rose-50 text-rose-700"
                              : "border-rose-400/30 bg-rose-500/12 text-rose-300"
                          }`}
                        >
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                          <span className="truncate">{probe.reason || "Tidak bisa"}</span>
                        </span>
                      ) : probe?.state === "pending" ? (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] ${
                            isDay
                              ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                              : "border-sky-400/30 bg-sky-500/12 text-sky-300"
                          }`}
                        >
                          <Loader2 className="h-3 w-3 animate-spin" />
                          <span>Cek...</span>
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] ${
                            isDay
                              ? "border-[#0f172a]/[0.07] bg-[#f8fafc] text-[#64748b]"
                              : "border-white/10 bg-white/[0.04] text-slate-400"
                          }`}
                        >
                          Belum dicek
                        </span>
                      )}

                      {/* Context Length Column (Desktop) */}
                      {ctxLabel && (
                        <span
                          className={`hidden w-[104px] whitespace-nowrap border-l pl-3 font-mono text-[10.5px] sm:inline-block ${
                            isDay
                              ? "border-[#0f172a]/[0.08] text-[#64748b]"
                              : "border-white/10 text-slate-500"
                          }`}
                        >
                          {ctxLabel}
                        </span>
                      )}

                      {/* Quick Test Pill Button */}
                      {provider !== "demo" && (
                        <button
                          type="button"
                          title={`Tes cepat ${m.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onTestModel(m.id);
                          }}
                          className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition ${secondaryBtnCls}`}
                        >
                          <Zap className="h-3 w-3" />
                          <span>Test</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {totalMatched > displayedModels.length && (
                <div className="p-2">
                  <button
                    type="button"
                    onClick={onShowMore}
                    className={`w-full rounded-lg border py-1.5 text-center font-mono text-[11px] transition ${secondaryBtnCls}`}
                  >
                    Tampilkan lebih banyak ({totalMatched - displayedModels.length} tersisa)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Manual Model ID Entry Bar */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1">
            <Terminal
              className={`pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 ${
                isDay ? "text-[#64748b]" : "text-slate-500"
              }`}
            />
            <input
              type="text"
              value={manualModel}
              onChange={(e) => onManualModelChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && manualModel.trim()) {
                  e.preventDefault();
                  onAssignModel(manualModel, false);
                }
              }}
              placeholder={provider === "custom" ? "ID model atau nama combo 9Router" : "Atau tempel ID model manual, mis. nvidia/llama-3.3-nemotron-super-49b-v1"}
              className={`h-9 w-full pl-8 pr-3 font-mono text-xs ${inputCls}`}
            />
          </div>
          <button
            type="button"
            onClick={() => onAssignModel(manualModel, false)}
            className={`h-9 rounded-full border px-4 text-xs font-medium transition ${secondaryBtnCls}`}
          >
            Pasang
          </button>
          <button
            type="button"
            onClick={() => onAssignModel(manualModel || activeModel, true)}
            className={`h-9 rounded-full px-4 text-xs font-semibold transition ${primaryBtnCls}`}
          >
            Semua tahap
          </button>
        </div>
      </div>
    </div>
  );
});
