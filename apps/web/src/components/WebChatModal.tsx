"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTransientFlag } from "@/lib/use-transient-flag";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileUp,
  HelpCircle,
  Loader2,
  MessageSquareText,
  Sparkles,
  X
} from "lucide-react";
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
  plan: ActivePlanRecord;
  includeDiscoveryDefault: boolean;
  onClose: () => void;
  onImported: (result: WebChatImportedPayload) => void;
  onToast: (msg: string) => void;
}

export function WebChatModal({
  open,
  plan,
  includeDiscoveryDefault,
  onClose,
  onImported,
  onToast
}: WebChatModalProps) {
  const [includeDiscovery, setIncludeDiscovery] = useState(includeDiscoveryDefault);
  const [copiedPrompt, triggerCopiedPrompt] = useTransientFlag(2000);
  const [launchedProvider, setLaunchedProvider] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const [rawText, setRawText] = useState("");
  const [continuationText, setContinuationText] = useState("");
  const [isTruncated, setIsTruncated] = useState(false);
  const [continuePrompt, setContinuePrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setIncludeDiscovery(includeDiscoveryDefault);
      setError(null);
      setIsTruncated(false);
      setContinuePrompt("");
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
    () => detectDomainPack(planConfig.idea, planConfig.constraints, planConfig.domainPack),
    [planConfig.idea, planConfig.constraints, planConfig.domainPack]
  );

  const scope = useMemo(() => estimateScopeProfile(domainId, planConfig), [domainId, planConfig]);

  const megaPrompt = useMemo(
    () =>
      planConfig.idea.trim()
        ? buildWebChatMegaPrompt(planConfig, { includeDiscoveryInChat: includeDiscovery })
        : "",
    [planConfig, includeDiscovery]
  );

  if (!open) return null;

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
      onToast("Mega-Prompt tersalin! Tinggal Ctrl+V di chatweb AI pilihanmu.");
    } else {
      setShowPreview(true);
      onToast("Browser memblokir clipboard otomatis — salin manual dari kotak preview di bawah.");
    }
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
      onToast(`Mega-Prompt tersalin! Tinggal Ctrl+V di ${label}.`);
    } else {
      setShowPreview(true);
      onToast(`Membuka ${label} — salin Mega-Prompt dari preview lalu Ctrl+V.`);
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function submitImport(textToImport: string, contText = "") {
    const clean = textToImport.trim();
    if (!clean) {
      setError("Tempel balasan JSON dari chatweb terlebih dahulu.");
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
        setError("Clipboard masih kosong. Klik Copy pada balasan AI chatweb dulu.");
        return;
      }
      setRawText(clip);
      await submitImport(clip, continuationText);
    } catch {
      setError(
        "Browser belum mengizinkan baca clipboard otomatis — silakan klik kotak teks di bawah lalu tekan Ctrl+V."
      );
    }
  }

  async function handleUploadJsonFile(file: File | null) {
    if (!file) return;
    setError(null);
    try {
      const content = await file.text();
      if (!content.trim()) {
        setError("File yang dipilih kosong.");
        return;
      }
      setRawText(content);
      await submitImport(content, "");
    } catch {
      setError("Gagal membaca file JSON.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mode Web Chat Gratis 1-Shot"
        className="glass-strong max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-300">
                <MessageSquareText className="h-3 w-3" />
                <span>GRATIS · TANPA API KEY</span>
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10.5px] text-[#cfd4e6]">
                Skala: {scope.label}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-semibold text-white">
              Mode Web Chat (1-Shot Model Flagship)
            </h2>
            <p className="mt-0.5 text-xs text-[#a5a8b8]">
              Pakai model tier tertinggi gratis di Claude.ai, DeepSeek, Kimi, Qwen, ChatGPT, Gemini, atau GLM — cukup 1x kirim prompt lalu 1x tempel hasil JSON-nya.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal Web Chat"
            className="rounded-lg p-1.5 text-[#a5a8b8] transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step 1: Copy & Open Web Chat */}
        <section className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-[var(--accent-soft)] font-mono text-[11px] font-semibold text-[var(--accent)]">
                1
              </span>
              <h3 className="text-sm font-semibold text-white">
                Pilih Chatweb (otomatis salin Mega-Prompt &amp; buka tab)
              </h3>
            </div>

            <button
              type="button"
              onClick={() => setIncludeDiscovery((v) => !v)}
              aria-pressed={includeDiscovery}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] transition ${
                includeDiscovery
                  ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-white/12 bg-white/[0.04] text-[#a5a8b8] hover:text-white"
              }`}
            >
              <HelpCircle className="h-3 w-3" />
              <span>Tanya 5x dulu di Chatweb: {includeDiscovery ? "ON" : "OFF"}</span>
            </button>
          </div>

          <p className="text-[11.5px] text-[#8d92a6]">
            {includeDiscovery
              ? "AI chatweb akan menanyakan 5 pilihan ganda singkat (1A/2B/...) dulu di sana; setelah kamu balas singkat, AI langsung keluarkan 1 JSON lengkap."
              : "AI chatweb langsung mengeluarkan 1 objek JSON lengkap (Brief + PRD + Roadmap + Tasks) dalam 1 balasan tanpa bolak-balik."}
          </p>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {WEBCHAT_PROVIDERS.map((p) => {
              const active = launchedProvider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void handleLaunchProvider(p.id, p.label, p.url)}
                  title={`${p.label} — ${p.note}`}
                  className={`group flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                    active
                      ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-white"
                      : "border-white/10 bg-white/[0.03] text-[#cfd4e6] hover:border-white/25 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span className="text-xs font-semibold">{p.label}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100" />
                  </div>
                  <span className="mt-0.5 font-mono text-[10px] text-[var(--accent)]">
                    {p.badge}
                  </span>
                  <span className="mt-1 line-clamp-1 text-[10px] text-[#8d92a6]">{p.note}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleCopyOnly()}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/14 bg-white/[0.06] px-3 text-xs font-medium text-white transition hover:bg-white/12"
            >
              {copiedPrompt ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedPrompt ? "Mega-Prompt Tersalin!" : "Salin Mega-Prompt Saja"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-[#8d92a6] hover:text-white"
            >
              {showPreview ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              <span>
                Lihat Mega-Prompt ({megaPrompt.length.toLocaleString("id-ID")} karakter)
              </span>
            </button>
          </div>

          {showPreview && (
            <textarea
              readOnly
              rows={7}
              value={megaPrompt}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-xl border border-white/10 bg-black/45 p-3 font-mono text-[11px] leading-relaxed text-[#cfd4e6] outline-none"
            />
          )}
        </section>

        {/* Step 2: Paste Reply & Build Plan Studio */}
        <section className="mt-5 space-y-3 border-t border-white/10 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-500/15 font-mono text-[11px] font-semibold text-emerald-300">
                2
              </span>
              <h3 className="text-sm font-semibold text-white">
                Setelah AI selesai, klik Copy di chatweb lalu masukkan ke sini
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.txt,application/json,text/plain"
                className="hidden"
                onChange={(e) => void handleUploadJsonFile(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/14 bg-white/[0.06] px-3 text-xs font-medium text-white transition hover:bg-white/12 disabled:opacity-50"
              >
                <FileUp className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Unggah .json</span>
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handlePasteFromClipboardAndImport()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-[#0e0f15] shadow-sm transition hover:bg-[#e3e6f2] disabled:opacity-50"
              >
                {importing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ClipboardPaste className="h-3.5 w-3.5" />
                )}
                <span>Tempel dari Clipboard &amp; Bangun Studio</span>
              </button>
            </div>
          </div>

          <textarea
            rows={6}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Atau klik di sini lalu Ctrl+V balasan lengkap dari Claude.ai / DeepSeek / Kimi / Qwen / ChatGPT... (basa-basi & blok <think> akan dibersihkan otomatis)"
            className="w-full rounded-xl border border-white/12 bg-black/40 p-3 font-mono text-xs text-white placeholder-[#6e7285] outline-none focus:border-[var(--accent-border)]"
          />

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Truncated JSON Auto-Continuation Recovery */}
          {isTruncated && (
            <div className="space-y-2.5 rounded-xl border border-amber-400/30 bg-amber-950/25 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-xs font-semibold text-amber-200">
                  JSON terpotong? Sambungkan Bagian 2 otomatis:
                </strong>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyText(continuePrompt);
                    onToast(
                      ok
                        ? "Prompt 'Lanjutkan' tersalin! Tempel ke chatweb lalu salin sambungannya ke kotak bawah."
                        : "Gagal menyalin otomatis."
                    );
                  }}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25"
                >
                  <Copy className="h-3 w-3" />
                  <span>1-Klik Salin Prompt Lanjutkan</span>
                </button>
              </div>
              <textarea
                rows={4}
                value={continuationText}
                onChange={(e) => setContinuationText(e.target.value)}
                placeholder="Tempel sambungan JSON (Bagian 2) dari chatweb di sini..."
                className="w-full rounded-xl border border-amber-400/20 bg-black/45 p-2.5 font-mono text-xs text-white placeholder-[#6e7285] outline-none focus:border-amber-400/50"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-[#6e7285]">
              Otomatis divalidasi oleh Smart Health v2, auto-heal `behavior` UI &amp; Shell Safety Guard.
            </span>

            <button
              type="button"
              disabled={importing || !rawText.trim()}
              onClick={() => void submitImport(rawText, continuationText)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
            >
              {importing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              )}
              <span>
                {continuationText.trim()
                  ? "Gabungkan & Bangun Plan Studio"
                  : "Bangun Plan Studio dari Teks Ini"}
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
