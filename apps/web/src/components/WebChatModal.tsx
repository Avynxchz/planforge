"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTransientFlag } from "@/lib/use-transient-flag";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  HelpCircle,
  Loader2,
  MessageSquareText,
  Sparkles,
  UploadCloud,
  X
} from "lucide-react";
import { resolveProviderLogo } from "@/lib/ai/brand-logos";
import { detectDomainPack } from "@/lib/plan-engine/domains";
import { estimateScopeProfile } from "@/lib/plan-engine/prompts";
import type {
  DomainPackId,
  HealthReport,
  PlanBundle,
  PlanConfig
} from "@/lib/plan-engine/schema";
import {
  buildWebChatMegaPrompt,
  WEBCHAT_PROVIDERS
} from "@/lib/plan-engine/webchat-bridge";
import type { PlanForgeTheme } from "@/lib/theme-context";
import type { ActivePlanRecord } from "./types";

export interface WebChatImportedPayload {
  bundle: PlanBundle;
  health: HealthReport;
  domainPack: DomainPackId;
  autoFixes: string[];
  stats: {
    features: number;
    requirements: number;
    milestones: number;
    tasks: number;
    healthScore: number;
    blockers: number;
  };
}

interface WebChatModalProps {
  open: boolean;
  theme?: PlanForgeTheme;
  plan: ActivePlanRecord;
  includeDiscoveryDefault: boolean;
  onClose: () => void;
  onImported: (result: WebChatImportedPayload) => void;
  onToast: (msg: string) => void;
}

export const WebChatModal = memo(function WebChatModal({
  open,
  theme = "night",
  plan,
  includeDiscoveryDefault,
  onClose,
  onImported,
  onToast
}: WebChatModalProps) {
  const isDay = theme === "day";
  const [includeDiscovery, setIncludeDiscovery] = useState(includeDiscoveryDefault);
  const [copiedPrompt, triggerCopiedPrompt] = useTransientFlag(2000);
  const [launchedProvider, setLaunchedProvider] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const [rawText, setRawText] = useState("");
  const [droppedFileName, setDroppedFileName] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [continuationText, setContinuationText] = useState("");
  const [isTruncated, setIsTruncated] = useState(false);
  const [continuePrompt, setContinuePrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    if (open) {
      setIncludeDiscovery(includeDiscoveryDefault);
      setError(null);
      setIsTruncated(false);
      setContinuePrompt("");
      setIsDragging(false);
      dragDepthRef.current = 0;
    }
  }, [open, includeDiscoveryDefault]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const planConfig: PlanConfig = useMemo(
    () => ({
      idea: plan.idea || "",
      projectName: plan.title === "Sesi baru" ? "" : plan.title,
      audience: plan.audience || "",
      constraints: plan.constraints || "",
      language: plan.language || "Bahasa Indonesia",
      targetAgent: plan.targetAgent || "Antigravity",
      domainPack: plan.domainPack || "auto",
      starterId: plan.starterId || ""
    }),
    [plan]
  );

  const domainId = useMemo(
    () =>
      open
        ? detectDomainPack(planConfig.idea, planConfig.constraints, planConfig.domainPack)
        : "web-fullstack",
    [open, planConfig.idea, planConfig.constraints, planConfig.domainPack]
  );

  const scope = useMemo(
    () => (open ? estimateScopeProfile(domainId, planConfig) : null),
    [open, domainId, planConfig]
  );

  const megaPrompt = useMemo(
    () =>
      open && planConfig.idea.trim()
        ? buildWebChatMegaPrompt(planConfig, { includeDiscoveryInChat: includeDiscovery })
        : "",
    [open, planConfig, includeDiscovery]
  );

  if (!open || !scope) return null;

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function handleCopyOnly() {
    if (!megaPrompt) {
      onToast("Tulis ide proyek terlebih dahulu.");
      return;
    }
    const ok = await copyText(megaPrompt);
    if (ok) {
      triggerCopiedPrompt(2000);
      onToast("Prompt tersalin — tinggal Ctrl+V di chatweb AI pilihanmu.");
    } else {
      setShowPreview(true);
      onToast("Clipboard otomatis diblokir — salin manual dari kotak preview.");
    }
  }

  function handleDownloadPromptTxt() {
    if (!megaPrompt) {
      onToast("Tulis ide proyek terlebih dahulu.");
      return;
    }
    const slug = (planConfig.projectName || "planforge")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || "planforge";
    const blob = new Blob([megaPrompt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-prompt.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast(`Prompt diunduh (${slug}-prompt.txt) — siap lampirkan ke AI chatweb.`);
  }

  async function handleLaunchProvider(id: string, label: string, url: string) {
    if (!megaPrompt) {
      onToast("Tulis ide proyek terlebih dahulu.");
      return;
    }
    const ok = await copyText(megaPrompt);
    setLaunchedProvider(id);
    if (ok) {
      triggerCopiedPrompt(2000);
      onToast(`Prompt tersalin — tinggal Ctrl+V di ${label}.`);
    } else {
      setShowPreview(true);
      onToast(`Membuka ${label} — salin prompt dari preview lalu Ctrl+V.`);
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function submitImport(textToImport: string, contText = "") {
    const clean = textToImport.trim();
    if (!clean) {
      setError("Tempel balasan JSON atau seret file hasil AI terlebih dahulu.");
      return;
    }
    setImporting(true);
    setError(null);
    try {
      const res = await fetch("/api/plan/import-webchat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: clean,
          continuationText: contText.trim(),
          config: planConfig
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || "Gagal memproses balasan Web Chat.");
        if (json.isTruncated) {
          setIsTruncated(true);
          setContinuePrompt(json.continuePrompt || "");
        }
        return;
      }
      setIsTruncated(false);
      setContinuePrompt("");
      setRawText("");
      setDroppedFileName("");
      setContinuationText("");
      onImported({
        bundle: json.bundle as PlanBundle,
        health: json.health as HealthReport,
        domainPack: json.domainPack as DomainPackId,
        autoFixes: Array.isArray(json.autoFixes) ? json.autoFixes : [],
        stats: json.stats
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  }

  async function handlePasteFromClipboardAndImport() {
    setError(null);
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError("Clipboard masih kosong. Salin balasan AI chatweb dulu.");
        return;
      }
      setRawText(clip);
      setDroppedFileName("");
      await submitImport(clip, continuationText);
    } catch {
      setError("Akses clipboard diblokir — klik kotak di bawah lalu tekan Ctrl+V.");
    }
  }

  async function handleReadFile(file: File | null) {
    if (!file) return;
    setError(null);
    try {
      const content = await file.text();
      if (!content.trim()) {
        setError("File yang dipilih kosong.");
        return;
      }
      setDroppedFileName(file.name);
      setRawText(content);
      await submitImport(content, "");
    } catch {
      setError("Gagal membaca file. Pastikan format .json atau .txt.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const secondaryBtnCls = isDay
    ? "border-[#0f172a]/[0.11] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
    : "border-white/14 bg-white/[0.05] text-slate-200 hover:bg-white/10 hover:text-white";

  const primaryBtnCls = isDay
    ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
    : "bg-white text-[#090b10] hover:bg-slate-100";

  const textareaCls = isDay
    ? "w-full rounded-xl border border-[#0f172a]/[0.10] bg-[#f8fafc] p-3 font-mono text-xs text-[#0f172a] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] focus:bg-white"
    : "w-full rounded-xl border border-white/12 bg-[#080a0f] p-3 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-white/30";

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 ${
        isDay ? "bg-[#0f172a]/35" : "bg-black/75"
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mode Web Chat Gratis"
        className={`max-h-[92vh] w-full max-w-[760px] overflow-y-auto rounded-[24px] border p-5 sm:p-6 shadow-2xl ${
          isDay ? "border-[#0f172a]/[0.10] bg-white" : "border-white/12 bg-[#0c0e14]"
        }`}
        style={{ contain: "layout style" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Clean Header */}
        <div
          className={`flex items-center justify-between gap-3 border-b pb-3.5 ${
            isDay ? "border-[#0f172a]/[0.08]" : "border-white/[0.08]"
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className={`font-display text-[17px] font-bold tracking-[-0.02em] ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
              >
                Mode Web Chat Gratis
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                  isDay
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                }`}
              >
                <MessageSquareText className="h-3 w-3" />
                <span>Tanpa API Key</span>
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${
                  isDay
                    ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]"
                    : "border-white/10 bg-white/[0.05] text-slate-300"
                }`}
              >
                {scope.label}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal Web Chat"
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#64748b] hover:text-[#0f172a]"
                : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step 1: Official WebP AI Brand Cards + Copy / Download .txt */}
        <section className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`grid h-5 w-5 place-items-center rounded-full font-mono text-[10.5px] font-bold ${
                  isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
                }`}
              >
                1
              </span>
              <h3 className={`text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                Pilih AI &amp; kirim prompt
              </h3>
            </div>

            <button
              type="button"
              onClick={() => setIncludeDiscovery((v) => !v)}
              aria-pressed={includeDiscovery}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition ${
                includeDiscovery
                  ? isDay
                    ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                    : "border-emerald-400/35 bg-emerald-500/12 text-emerald-300"
                  : isDay
                    ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]"
                    : "border-white/12 bg-white/[0.04] text-slate-400 hover:text-white"
              }`}
            >
              <HelpCircle className="h-3 w-3" />
              <span>Tanya 5x: {includeDiscovery ? "ON" : "OFF"}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {WEBCHAT_PROVIDERS.map((p) => {
              const active = launchedProvider === p.id;
              const logo = resolveProviderLogo(p.id, isDay);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void handleLaunchProvider(p.id, p.label, p.url)}
                  title={`${p.label} — ${p.note}`}
                  className={`group flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                    active
                      ? isDay
                        ? "border-[#2563eb] bg-blue-50/75 text-[#0f172a]"
                        : "border-emerald-400/45 bg-emerald-500/10 text-white"
                      : isDay
                        ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#0f172a] hover:border-[#0f172a]/22 hover:bg-white"
                        : "border-white/10 bg-white/[0.03] text-slate-200 hover:border-white/25 hover:bg-white/[0.06]"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border p-1.5 ${
                      isDay
                        ? "border-[#0f172a]/[0.08] bg-white"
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
                      <Sparkles className="h-3.5 w-3.5 opacity-60" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-bold">{p.label}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 opacity-45 transition group-hover:opacity-100" />
                    </div>
                    <span
                      className={`block truncate font-mono text-[10px] ${
                        isDay ? "text-[#64748b]" : "text-slate-400"
                      }`}
                    >
                      {p.badge}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 2 Prompt Modes: Copy Text OR Download .txt File + Optional Preview */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyOnly()}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${secondaryBtnCls}`}
              >
                {copiedPrompt ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedPrompt ? "Tersalin" : "Salin Prompt"}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPromptTxt}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${secondaryBtnCls}`}
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh .txt</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className={`inline-flex items-center gap-1 font-mono text-[11px] transition ${
                isDay ? "text-[#64748b] hover:text-[#0f172a]" : "text-slate-400 hover:text-white"
              }`}
            >
              {showPreview ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <span>Preview ({megaPrompt.length.toLocaleString("id-ID")} kar)</span>
            </button>
          </div>

          {showPreview && (
            <textarea
              readOnly
              rows={6}
              value={megaPrompt}
              onFocus={(e) => e.currentTarget.select()}
              className={textareaCls}
            />
          )}
        </section>

        {/* Step 2: Drag & Drop File Zone + Clipboard Paste */}
        <section
          className={`mt-4 space-y-3 border-t pt-4 ${
            isDay ? "border-[#0f172a]/[0.08]" : "border-white/[0.08]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`grid h-5 w-5 place-items-center rounded-full font-mono text-[10.5px] font-bold ${
                  isDay ? "bg-emerald-600 text-white" : "bg-emerald-500/20 text-emerald-300"
                }`}
              >
                2
              </span>
              <h3 className={`text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                Masukkan hasil AI
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.txt,application/json,text/plain"
                className="hidden"
                onChange={(e) => void handleReadFile(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition disabled:opacity-50 ${secondaryBtnCls}`}
              >
                <FileUp className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
                <span>Unggah File</span>
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handlePasteFromClipboardAndImport()}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold shadow-sm transition disabled:opacity-50 ${primaryBtnCls}`}
              >
                {importing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ClipboardPaste className="h-3.5 w-3.5" />
                )}
                <span>Tempel Clipboard</span>
              </button>
            </div>
          </div>

          {/* Interactive Drag & Drop Wrapper */}
          <div
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragDepthRef.current += 1;
              setIsDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
              if (dragDepthRef.current === 0) setIsDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragDepthRef.current = 0;
              setIsDragging(false);
              const file = e.dataTransfer?.files?.[0] || null;
              if (file) {
                void handleReadFile(file);
              }
            }}
            className={`relative rounded-2xl border-2 border-dashed p-1.5 transition ${
              isDragging
                ? isDay
                  ? "border-[#2563eb] bg-blue-50/75"
                  : "border-emerald-400 bg-emerald-500/10"
                : isDay
                  ? "border-[#0f172a]/[0.10] bg-[#f8fafc]/70"
                  : "border-white/12 bg-white/[0.02]"
            }`}
          >
            {isDragging && (
              <div
                className={`pointer-events-none absolute inset-1.5 z-10 flex flex-col items-center justify-center gap-1.5 rounded-xl ${
                  isDay ? "bg-white/95 text-[#1d4ed8]" : "bg-[#0c0e14]/95 text-emerald-300"
                }`}
              >
                <UploadCloud className="h-6 w-6" />
                <span className="text-xs font-semibold">
                  Lepas file .json atau .txt di sini
                </span>
              </div>
            )}

            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (droppedFileName) setDroppedFileName("");
                if (error) setError(null);
              }}
              placeholder="Tempel balasan AI (Ctrl+V) atau seret file .json / .txt ke kotak ini..."
              className={`w-full rounded-xl border-0 bg-transparent p-2.5 font-mono text-xs outline-none ${
                isDay
                  ? "text-[#0f172a] placeholder-[#94a3b8]"
                  : "text-white placeholder-slate-500"
              }`}
            />

            <div
              className={`flex items-center justify-between gap-2 border-t px-2.5 py-1.5 font-mono text-[10.5px] ${
                isDay
                  ? "border-[#0f172a]/[0.06] text-[#64748b]"
                  : "border-white/[0.06] text-slate-500"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <UploadCloud className="h-3 w-3 shrink-0 opacity-70" />
                <span>
                  {droppedFileName
                    ? `File dimuat: ${droppedFileName}`
                    : "Mendukung Drag & Drop file .json / .txt"}
                </span>
              </span>
              {rawText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setRawText("");
                    setDroppedFileName("");
                    setError(null);
                  }}
                  className={isDay ? "hover:text-[#0f172a]" : "hover:text-white"}
                >
                  Bersihkan
                </button>
              )}
            </div>
          </div>

          {error && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                isDay
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-amber-400/30 bg-amber-500/10 text-amber-200"
              }`}
            >
              <AlertTriangle
                className={`mt-0.5 h-4 w-4 shrink-0 ${isDay ? "text-amber-600" : "text-amber-400"}`}
              />
              <span>{error}</span>
            </div>
          )}

          {/* Truncated JSON Auto-Continuation Recovery */}
          {isTruncated && (
            <div
              className={`space-y-2.5 rounded-xl border p-3.5 ${
                isDay
                  ? "border-amber-200 bg-amber-50/70"
                  : "border-amber-400/30 bg-amber-950/25"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong
                  className={`text-xs font-semibold ${isDay ? "text-amber-900" : "text-amber-200"}`}
                >
                  JSON terpotong? Sambungkan Bagian 2:
                </strong>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyText(continuePrompt);
                    onToast(
                      ok
                        ? "Prompt 'Lanjutkan' tersalin! Tempel ke chatweb lalu salin sambungannya ke sini."
                        : "Gagal menyalin otomatis."
                    );
                  }}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium ${
                    isDay
                      ? "border-amber-300 bg-white text-amber-900 hover:bg-amber-50"
                      : "border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                  }`}
                >
                  <Copy className="h-3 w-3" />
                  <span>Salin Prompt Lanjutkan</span>
                </button>
              </div>
              <textarea
                rows={4}
                value={continuationText}
                onChange={(e) => setContinuationText(e.target.value)}
                placeholder="Tempel sambungan JSON (Bagian 2) di sini..."
                className={textareaCls}
              />
            </div>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="button"
              disabled={importing || !rawText.trim()}
              onClick={() => void submitImport(rawText, continuationText)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold transition disabled:opacity-40 ${
                isDay
                  ? "bg-[#2563eb] text-white hover:bg-[#1d4ed8]"
                  : "bg-emerald-500 text-[#052e16] hover:bg-emerald-400"
              }`}
            >
              {importing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {continuationText.trim() ? "Gabungkan & Bangun Studio" : "Bangun Plan Studio"}
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
});
