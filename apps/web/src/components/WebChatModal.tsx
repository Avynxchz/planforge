"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTransientFlag } from "@/lib/use-transient-flag";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  HelpCircle,
  Layers,
  Loader2,
  MessageSquareText,
  Sparkles,
  UploadCloud,
  X,
  Zap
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
  buildWebChatStep1SpecPrompt,
  buildWebChatStep2TasksPrompt,
  parseWebChatBundleText,
  WEBCHAT_PROVIDERS
} from "@/lib/plan-engine/webchat-bridge";
import type { PlanForgeTheme } from "@/lib/theme-context";
import type { ActivePlanRecord, ChatMessageItem, RevisionItem } from "./types";

export interface WebChatImportedPayload {
  revision?: string;
  planId?: string | null;
  title?: string;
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
  messages?: ChatMessageItem[];
  revisions?: RevisionItem[];
}

interface WebChatModalProps {
  revision?: string;
  open: boolean;
  theme?: PlanForgeTheme;
  plan: ActivePlanRecord;
  includeDiscoveryDefault: boolean;
  onClose: () => void;
  onImported: (result: WebChatImportedPayload) => void;
  onToast: (msg: string) => void;
}

type WebChatFlowMode = "two-step" | "one-shot";

export const WebChatModal = memo(function WebChatModal({
  open,
  theme = "night",
  plan,
  includeDiscoveryDefault,
  onClose,
  revision,
  onImported,
  onToast
}: WebChatModalProps) {
  const isDay = theme === "day";
  const [includeDiscovery, setIncludeDiscovery] = useState(includeDiscoveryDefault);
  const [flowMode, setFlowMode] = useState<WebChatFlowMode>("two-step");
  const [copiedPrompt1, triggerCopiedPrompt1] = useTransientFlag(2000);
  const [copiedPrompt2, triggerCopiedPrompt2] = useTransientFlag(2000);
  const [launchedProvider, setLaunchedProvider] = useState<string | null>(null);
  const [showPreview1, setShowPreview1] = useState(false);
  const [showPreview2, setShowPreview2] = useState(false);

  const [rawText, setRawText] = useState("");
  const [droppedFileName1, setDroppedFileName1] = useState("");
  const [isDragging1, setIsDragging1] = useState(false);

  const [continuationText, setContinuationText] = useState("");
  const [droppedFileName2, setDroppedFileName2] = useState("");
  const [isDragging2, setIsDragging2] = useState(false);

  const [isTruncated, setIsTruncated] = useState(false);
  const [continuePrompt, setContinuePrompt] = useState("");
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const fileInput1Ref = useRef<HTMLInputElement | null>(null);
  const fileInput2Ref = useRef<HTMLInputElement | null>(null);
  const dragDepth1Ref = useRef(0);
  const dragDepth2Ref = useRef(0);
  const wasOpenRef = useRef(false);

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

  const scopeTier = scope?.tier || "standard";

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (justOpened) {
      setIncludeDiscovery(includeDiscoveryDefault);
      setFlowMode(scopeTier === "lean" ? "one-shot" : "two-step");
      setError(null);
      setInfoNotice(null);
      setIsTruncated(false);
      setContinuePrompt("");
      setIsDragging1(false);
      setIsDragging2(false);
      dragDepth1Ref.current = 0;
      dragDepth2Ref.current = 0;
    }
  }, [open, includeDiscoveryDefault, scopeTier]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Live lightweight inspection of Box 1 so Step 2 prompt automatically locks exact M-001/F-001/R-001 IDs!
  const step1Inspection = useMemo(() => {
    if (!open || !rawText.trim()) return null;
    const res = parseWebChatBundleText(rawText, planConfig);
    if (!res.ok || !res.bundle) return null;
    return res;
  }, [open, rawText, planConfig]);

  const step1PartialBundle = step1Inspection?.bundle || null;

  const prompt1Text = useMemo(() => {
    if (!open || !planConfig.idea.trim()) return "";
    if (flowMode === "two-step") {
      return buildWebChatStep1SpecPrompt(planConfig, { includeDiscoveryInChat: includeDiscovery });
    }
    return buildWebChatMegaPrompt(planConfig, { includeDiscoveryInChat: includeDiscovery });
  }, [open, flowMode, planConfig, includeDiscovery]);

  const prompt2Text = useMemo(() => {
    if (!open || flowMode !== "two-step") return "";
    const effectiveIdea =
      planConfig.idea.trim() ||
      step1PartialBundle?.prd?.one_liner?.trim() ||
      step1PartialBundle?.prd?.project_name?.trim() ||
      step1PartialBundle?.brief?.project_name?.trim() ||
      "";
    if (!effectiveIdea) return "";
    return buildWebChatStep2TasksPrompt(
      { ...planConfig, idea: effectiveIdea },
      step1PartialBundle
    );
  }, [open, flowMode, planConfig, step1PartialBundle]);

  if (!open || !scope) return null;

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  function downloadTxtFile(content: string, suffix: string) {
    if (!content) {
      onToast("Isi ide di Home untuk mengunduh prompt, atau langsung unggah file JSON.");
      return;
    }
    const slug =
      (planConfig.projectName || "planforge")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 32) || "planforge";
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-${suffix}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast(`Prompt diunduh (${slug}-${suffix}.txt) — siap tempel ke AI chatweb.`);
  }

  async function handleCopyPrompt1() {
    if (!prompt1Text) {
      onToast("Isi ide di Home untuk membuat prompt baru, atau langsung unggah file JSON di bawah.");
      return;
    }
    const ok = await copyText(prompt1Text);
    if (ok) {
      triggerCopiedPrompt1(2000);
      onToast(
        flowMode === "two-step"
          ? "Prompt 1 (Arsitektur, SOP & Roadmap) tersalin — tempel di chatweb AI!"
          : "Mega-Prompt 1-Shot tersalin — tempel di chatweb AI!"
      );
    } else {
      setShowPreview1(true);
      onToast("Clipboard otomatis diblokir — salin manual dari kotak preview.");
    }
  }

  async function handleCopyPrompt2() {
    if (!prompt2Text) {
      onToast("Isi ide di Home terlebih dahulu untuk membuat Prompt Langkah 2.");
      return;
    }
    const ok = await copyText(prompt2Text);
    if (ok) {
      triggerCopiedPrompt2(2000);
      onToast("Prompt Langkah 2 (Bedah Tasks Fokus Penuh) tersalin — kirim di ruang chat yang sama!");
    } else {
      setShowPreview2(true);
      onToast("Clipboard otomatis diblokir — salin manual dari kotak preview.");
    }
  }

  async function handleLaunchProvider(id: string, label: string, url: string) {
    if (!prompt1Text) {
      window.open(url, "_blank", "noopener,noreferrer");
      onToast(`Membuka ${label}. Isi ide di Home jika ingin prompt otomatis.`);
      return;
    }
    const ok = await copyText(prompt1Text);
    setLaunchedProvider(id);
    if (ok) {
      triggerCopiedPrompt1(2000);
      onToast(
        flowMode === "two-step"
          ? `Prompt Langkah 1 tersalin — tinggal Ctrl+V di ${label}.`
          : `Prompt tersalin — tinggal Ctrl+V di ${label}.`
      );
    } else {
      setShowPreview1(true);
      onToast(`Membuka ${label} — salin prompt dari preview lalu Ctrl+V.`);
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function submitImport(text1: string, text2 = "", fileLabel = "") {
    const clean1 = text1.trim();
    if (!clean1) {
      setError("Tempel balasan JSON atau unggah file hasil AI terlebih dahulu.");
      return;
    }
    setImporting(true);
    setError(null);
    setInfoNotice(null);
    try {
      const effectiveSource =
        fileLabel ||
        droppedFileName1 ||
        (launchedProvider
          ? WEBCHAT_PROVIDERS.find((p) => p.id === launchedProvider)?.label || launchedProvider
          : flowMode === "two-step"
            ? "Web Chat 2-Langkah"
            : "Web Chat / Paste");
      const res = await fetch("/api/plan/import-webchat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          revision,
          planId: plan.id || "",
          sourceLabel: effectiveSource,
          persistSession: true,
          rawText: clean1,
          continuationText: text2.trim(),
          config: planConfig
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        if (json.isStep1Only) {
          setFlowMode("two-step");
          setInfoNotice(
            json.step1Notice ||
              "Bagian 1 (Brief, PRD, Blueprint SOP & Roadmap) berhasil terbaca! Sekarang salin Prompt Langkah 2 untuk menghasilkan daftar Tasks mendalam, lalu tempel di Kotak Bagian 2."
          );
          return;
        }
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
      setDroppedFileName1("");
      setContinuationText("");
      setDroppedFileName2("");
      setInfoNotice(null);
      onImported({
        revision: json.revision,
        planId: json.planId || null,
        title: json.title,
        bundle: json.bundle as PlanBundle,
        health: json.health as HealthReport,
        domainPack: json.domainPack as DomainPackId,
        autoFixes: Array.isArray(json.autoFixes) ? json.autoFixes : [],
        stats: json.stats,
        messages: Array.isArray(json.messages) ? json.messages : undefined,
        revisions: Array.isArray(json.revisions) ? json.revisions : undefined
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  }

  async function handlePasteIntoBox(box: 1 | 2) {
    setError(null);
    setInfoNotice(null);
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError("Clipboard masih kosong. Salin balasan AI chatweb dulu.");
        return;
      }
      if (box === 1) {
        setRawText(clip);
        setDroppedFileName1("");
        if (flowMode === "one-shot") {
          await submitImport(clip, continuationText);
        } else {
          const check = parseWebChatBundleText(clip, planConfig);
          if (check.ok && check.isStep1Only) {
            setInfoNotice(
              check.step1Notice ||
                "Bagian 1 (Brief, PRD, Blueprint SOP & Roadmap) berhasil terbaca! Sekarang salin Prompt Langkah 2 untuk menghasilkan daftar Tasks mendalam, lalu tempel di Kotak Bagian 2."
            );
          } else if (check.ok && (check.stats?.tasks || 0) > 0) {
            onToast("JSON lengkap (termasuk Tasks) terbaca di Kotak 1! Klik Gabungkan & Impor Rencana.");
          }
        }
      } else {
        setContinuationText(clip);
        setDroppedFileName2("");
        if (rawText.trim()) {
          await submitImport(rawText, clip);
        }
      }
    } catch {
      setError("Akses clipboard diblokir — klik kotak teks lalu tekan Ctrl+V.");
    }
  }

  async function handleReadFile(file: File | null, box: 1 | 2) {
    if (!file) return;
    setError(null);
    setInfoNotice(null);
    try {
      const content = await file.text();
      if (!content.trim()) {
        setError("File yang dipilih kosong.");
        return;
      }
      if (box === 1) {
        setDroppedFileName1(file.name);
        setRawText(content);
        if (flowMode === "one-shot") {
          await submitImport(content, "", `File: ${file.name}`);
        } else {
          const check = parseWebChatBundleText(content, planConfig);
          if (check.ok && check.isStep1Only) {
            setInfoNotice(
              check.step1Notice ||
                "Bagian 1 (Brief, PRD, Blueprint SOP & Roadmap) berhasil terbaca! Sekarang salin Prompt Langkah 2 untuk menghasilkan daftar Tasks mendalam, lalu tempel di Kotak Bagian 2."
            );
          }
        }
      } else {
        setDroppedFileName2(file.name);
        setContinuationText(content);
        if (rawText.trim()) {
          await submitImport(rawText, content, `File: ${file.name}`);
        }
      }
    } catch {
      setError("Gagal membaca file. Pastikan format .json, .txt, atau .md.");
    } finally {
      if (box === 1 && fileInput1Ref.current) fileInput1Ref.current.value = "";
      if (box === 2 && fileInput2Ref.current) fileInput2Ref.current.value = "";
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

  const activeStep1Banner =
    infoNotice ||
    (flowMode === "two-step" && step1Inspection?.isStep1Only
      ? step1Inspection.step1Notice ||
        "Bagian 1 (Brief, PRD, Blueprint SOP & Roadmap) berhasil terbaca! Sekarang salin Prompt Langkah 2 untuk menghasilkan daftar Tasks mendalam, lalu tempel di Kotak Bagian 2."
      : null);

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
        className={`max-h-[92vh] w-full max-w-[820px] overflow-y-auto rounded-[24px] border p-5 sm:p-6 shadow-2xl ${
          isDay ? "border-[#0f172a]/[0.10] bg-white" : "border-white/12 bg-[#0c0e14]"
        }`}
        style={{ contain: "layout style" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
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
                Mode Web Chat Gratis (V3)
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

        {/* Smart Mode Selector: 2-Step Anti-Loyo vs 1-Shot Cepat */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setFlowMode("two-step");
              setError(null);
            }}
            className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
              flowMode === "two-step"
                ? isDay
                  ? "border-[#2563eb] bg-blue-50/75 ring-1 ring-[#2563eb]/20"
                  : "border-emerald-400/45 bg-emerald-500/10 ring-1 ring-emerald-400/20"
                : isDay
                  ? "border-[#0f172a]/[0.09] bg-[#f8fafc] hover:border-[#0f172a]/20"
                  : "border-white/10 bg-white/[0.025] hover:border-white/20"
            }`}
          >
            <span
              className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl ${
                flowMode === "two-step"
                  ? isDay
                    ? "bg-[#2563eb] text-white"
                    : "bg-emerald-400 text-[#052e16]"
                  : isDay
                    ? "bg-white text-[#475569]"
                    : "bg-white/[0.06] text-slate-300"
              }`}
            >
              <Layers className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className={`text-xs font-bold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  Mode 2-Langkah Anti-Loyo
                </strong>
                {scope.tier !== "lean" && (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
                      isDay ? "bg-blue-100 text-[#1d4ed8]" : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    Otomatis ({scope.tier})
                  </span>
                )}
              </div>
              <p className={`mt-1 text-[11px] leading-relaxed ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                Pesan 1 fokus penuh 7-Pilar SOP &amp; Roadmap; Pesan 2 fokus penuh Resep Tasks 4-8 kalimat (0% terpotong).
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setFlowMode("one-shot");
              setError(null);
            }}
            className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
              flowMode === "one-shot"
                ? isDay
                  ? "border-[#2563eb] bg-blue-50/75 ring-1 ring-[#2563eb]/20"
                  : "border-emerald-400/45 bg-emerald-500/10 ring-1 ring-emerald-400/20"
                : isDay
                  ? "border-[#0f172a]/[0.09] bg-[#f8fafc] hover:border-[#0f172a]/20"
                  : "border-white/10 bg-white/[0.025] hover:border-white/20"
            }`}
          >
            <span
              className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl ${
                flowMode === "one-shot"
                  ? isDay
                    ? "bg-[#2563eb] text-white"
                    : "bg-emerald-400 text-[#052e16]"
                  : isDay
                    ? "bg-white text-[#475569]"
                    : "bg-white/[0.06] text-slate-300"
              }`}
            >
              <Zap className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className={`text-xs font-bold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  Mode 1-Langkah Cepat
                </strong>
                {scope.tier === "lean" && (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
                      isDay ? "bg-blue-100 text-[#1d4ed8]" : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    Otomatis (Ringkas)
                  </span>
                )}
              </div>
              <p className={`mt-1 text-[11px] leading-relaxed ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
                1x Salin Mega-Prompt -&gt; 1x Tempel/Upload langsung jadi. Ideal untuk landing page &amp; proyek ringkas.
              </p>
            </div>
          </button>
        </div>

        {/* Step 1: Choose AI & Send Prompt 1 */}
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
                {flowMode === "two-step"
                  ? "Pilih AI & kirim Prompt 1 (Arsitektur, SOP 7 Pilar & Roadmap)"
                  : "Pilih AI & kirim Mega-Prompt 1-Shot"}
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
              <span>Discovery di Chat: {includeDiscovery ? "ON" : "OFF"}</span>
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

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyPrompt1()}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${secondaryBtnCls}`}
              >
                {copiedPrompt1 ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {copiedPrompt1
                    ? "Tersalin"
                    : flowMode === "two-step"
                      ? "Salin Prompt 1 (Arsitektur, SOP & Roadmap)"
                      : "Salin Mega-Prompt"}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadTxtFile(prompt1Text, flowMode === "two-step" ? "prompt-1-spec" : "prompt-1shot")
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${secondaryBtnCls}`}
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh .txt</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowPreview1((v) => !v)}
              className={`inline-flex items-center gap-1 font-mono text-[11px] transition ${
                isDay ? "text-[#64748b] hover:text-[#0f172a]" : "text-slate-400 hover:text-white"
              }`}
            >
              {showPreview1 ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <span>Preview ({prompt1Text.length.toLocaleString("id-ID")} kar)</span>
            </button>
          </div>

          {showPreview1 && (
            <textarea
              readOnly
              rows={6}
              value={prompt1Text}
              onFocus={(e) => e.currentTarget.select()}
              className={textareaCls}
            />
          )}
        </section>

        {/* Box 1: Paste / Upload AI Reply 1 */}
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
                {flowMode === "two-step"
                  ? "Kotak 1: Tempel / Upload Hasil Bagian 1 (Brief, PRD, SOP & Roadmap)"
                  : "Masukkan hasil AI"}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInput1Ref}
                type="file"
                accept=".json,.txt,.md,application/json,text/plain,text/markdown"
                className="hidden"
                onChange={(e) => void handleReadFile(e.target.files?.[0] || null, 1)}
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInput1Ref.current?.click()}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition disabled:opacity-50 ${secondaryBtnCls}`}
              >
                <FileUp className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
                <span>Unggah File</span>
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handlePasteIntoBox(1)}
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

          <div
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragDepth1Ref.current += 1;
              setIsDragging1(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragDepth1Ref.current = Math.max(0, dragDepth1Ref.current - 1);
              if (dragDepth1Ref.current === 0) setIsDragging1(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragDepth1Ref.current = 0;
              setIsDragging1(false);
              const file = e.dataTransfer?.files?.[0] || null;
              if (file) void handleReadFile(file, 1);
            }}
            className={`relative rounded-2xl border-2 border-dashed p-1.5 transition ${
              isDragging1
                ? isDay
                  ? "border-[#2563eb] bg-blue-50/75"
                  : "border-emerald-400 bg-emerald-500/10"
                : isDay
                  ? "border-[#0f172a]/[0.10] bg-[#f8fafc]/70"
                  : "border-white/12 bg-white/[0.02]"
            }`}
          >
            {isDragging1 && (
              <div
                className={`pointer-events-none absolute inset-1.5 z-10 flex flex-col items-center justify-center gap-1.5 rounded-xl ${
                  isDay ? "bg-white/95 text-[#1d4ed8]" : "bg-[#0c0e14]/95 text-emerald-300"
                }`}
              >
                <UploadCloud className="h-6 w-6" />
                <span className="text-xs font-semibold">Lepas file .json, .txt, atau .md di sini</span>
              </div>
            )}

            <textarea
              rows={flowMode === "two-step" ? 4 : 5}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (droppedFileName1) setDroppedFileName1("");
                if (error) setError(null);
              }}
              placeholder={
                flowMode === "two-step"
                  ? "Tempel balasan JSON Bagian 1 ({ brief, prd, roadmap }) atau seret file .json / .txt / .md ke sini..."
                  : "Tempel balasan AI (Ctrl+V) atau seret file .json / .txt / .md ke kotak ini..."
              }
              className={`w-full rounded-xl border-0 bg-transparent p-2.5 font-mono text-xs outline-none ${
                isDay ? "text-[#0f172a] placeholder-[#94a3b8]" : "text-white placeholder-slate-500"
              }`}
            />

            <div
              className={`flex items-center justify-between gap-2 border-t px-2.5 py-1.5 font-mono text-[10.5px] ${
                isDay ? "border-[#0f172a]/[0.06] text-[#64748b]" : "border-white/[0.06] text-slate-500"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <UploadCloud className="h-3 w-3 shrink-0 opacity-70" />
                <span>
                  {droppedFileName1
                    ? `File dimuat: ${droppedFileName1}`
                    : "Mendukung Drag & Drop file .json / .txt / .md"}
                </span>
              </span>
              {rawText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setRawText("");
                    setDroppedFileName1("");
                    setError(null);
                    setInfoNotice(null);
                  }}
                  className={isDay ? "hover:text-[#0f172a]" : "hover:text-white"}
                >
                  Bersihkan
                </button>
              )}
            </div>
          </div>

          {/* Friendly Step 1 Success Banner (NEVER scary red error!) */}
          {activeStep1Banner && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                isDay
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
              }`}
            >
              <CheckCircle2
                className={`mt-0.5 h-4 w-4 shrink-0 ${isDay ? "text-emerald-600" : "text-emerald-400"}`}
              />
              <div>
                <p className="font-medium leading-relaxed">{activeStep1Banner}</p>
                {step1Inspection?.stats && (
                  <p className={`mt-1 font-mono text-[10.5px] ${isDay ? "text-emerald-700" : "text-emerald-300/80"}`}>
                    Terbaca: {step1Inspection.stats.features} fitur · {step1Inspection.stats.requirements} req ·{" "}
                    {step1Inspection.stats.milestones} milestone — ID resmi otomatis terkunci di Prompt 2.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Step 2 (Only in 2-Step Anti-Loyo Mode): Copy Prompt 2 + Paste/Upload Box 2 */}
        {flowMode === "two-step" && (
          <section
            className={`mt-4 space-y-3 border-t pt-4 ${
              isDay ? "border-[#0f172a]/[0.08]" : "border-white/[0.08]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`grid h-5 w-5 place-items-center rounded-full font-mono text-[10.5px] font-bold ${
                    isDay ? "bg-[#2563eb] text-white" : "bg-sky-500/20 text-sky-300"
                  }`}
                >
                  3
                </span>
                <h3 className={`text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  Salin Prompt 2 (Bedah Tasks Fokus Penuh) &amp; tempel hasilnya di Kotak 2
                </h3>
              </div>

              {step1PartialBundle?.roadmap?.milestones?.length ? (
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                  }`}
                >
                  ID M/F/R Terkunci
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt2()}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition ${primaryBtnCls}`}
                >
                  {copiedPrompt2 ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedPrompt2 ? "Prompt 2 Tersalin!" : "Salin Prompt 2 (Bedah Tasks Fokus Penuh)"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => downloadTxtFile(prompt2Text, "prompt-2-tasks")}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${secondaryBtnCls}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh .txt</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowPreview2((v) => !v)}
                className={`inline-flex items-center gap-1 font-mono text-[11px] transition ${
                  isDay ? "text-[#64748b] hover:text-[#0f172a]" : "text-slate-400 hover:text-white"
                }`}
              >
                {showPreview2 ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                <span>Preview Prompt 2 ({prompt2Text.length.toLocaleString("id-ID")} kar)</span>
              </button>
            </div>

            {showPreview2 && (
              <textarea
                readOnly
                rows={5}
                value={prompt2Text}
                onFocus={(e) => e.currentTarget.select()}
                className={textareaCls}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className={`text-xs font-semibold ${isDay ? "text-[#334155]" : "text-slate-300"}`}>
                Kotak 2: Hasil Bagian 2 (Daftar Tasks JSON)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInput2Ref}
                  type="file"
                  accept=".json,.txt,.md,application/json,text/plain,text/markdown"
                  className="hidden"
                  onChange={(e) => void handleReadFile(e.target.files?.[0] || null, 2)}
                />
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => fileInput2Ref.current?.click()}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition disabled:opacity-50 ${secondaryBtnCls}`}
                >
                  <FileUp className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
                  <span>Unggah File</span>
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handlePasteIntoBox(2)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition disabled:opacity-50 ${secondaryBtnCls}`}
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span>Tempel Clipboard</span>
                </button>
              </div>
            </div>

            <div
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                dragDepth2Ref.current += 1;
                setIsDragging2(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                dragDepth2Ref.current = Math.max(0, dragDepth2Ref.current - 1);
                if (dragDepth2Ref.current === 0) setIsDragging2(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                dragDepth2Ref.current = 0;
                setIsDragging2(false);
                const file = e.dataTransfer?.files?.[0] || null;
                if (file) void handleReadFile(file, 2);
              }}
              className={`relative rounded-2xl border-2 border-dashed p-1.5 transition ${
                isDragging2
                  ? isDay
                    ? "border-[#2563eb] bg-blue-50/75"
                    : "border-emerald-400 bg-emerald-500/10"
                  : isDay
                    ? "border-[#0f172a]/[0.10] bg-[#f8fafc]/70"
                    : "border-white/12 bg-white/[0.02]"
              }`}
            >
              {isDragging2 && (
                <div
                  className={`pointer-events-none absolute inset-1.5 z-10 flex flex-col items-center justify-center gap-1.5 rounded-xl ${
                    isDay ? "bg-white/95 text-[#1d4ed8]" : "bg-[#0c0e14]/95 text-emerald-300"
                  }`}
                >
                  <UploadCloud className="h-6 w-6" />
                  <span className="text-xs font-semibold">Lepas file Tasks (.json / .txt / .md) di sini</span>
                </div>
              )}

              <textarea
                rows={4}
                value={continuationText}
                onChange={(e) => {
                  setContinuationText(e.target.value);
                  if (droppedFileName2) setDroppedFileName2("");
                  if (error) setError(null);
                }}
                placeholder='Tempel balasan JSON Bagian 2 ({ "tasks": { "tasks": [...] } }) atau seret file .json / .txt / .md ke sini...'
                className={`w-full rounded-xl border-0 bg-transparent p-2.5 font-mono text-xs outline-none ${
                  isDay ? "text-[#0f172a] placeholder-[#94a3b8]" : "text-white placeholder-slate-500"
                }`}
              />

              <div
                className={`flex items-center justify-between gap-2 border-t px-2.5 py-1.5 font-mono text-[10.5px] ${
                  isDay ? "border-[#0f172a]/[0.06] text-[#64748b]" : "border-white/[0.06] text-slate-500"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <UploadCloud className="h-3 w-3 shrink-0 opacity-70" />
                  <span>
                    {droppedFileName2
                      ? `File dimuat: ${droppedFileName2}`
                      : "Mendukung Drag & Drop file .json / .txt / .md"}
                  </span>
                </span>
                {continuationText.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setContinuationText("");
                      setDroppedFileName2("");
                      setError(null);
                    }}
                    className={isDay ? "hover:text-[#0f172a]" : "hover:text-white"}
                  >
                    Bersihkan
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Error & Truncated JSON Recovery */}
        <div className="mt-4 space-y-3">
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

          {isTruncated && continuePrompt && (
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
                  {flowMode === "two-step"
                    ? "JSON Bagian 2 terpotong? Salin prompt lanjutkan lalu gabungkan kembali ke Kotak 2:"
                    : "JSON terpotong? Sambungkan Bagian 2:"}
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
              {flowMode === "one-shot" && (
                <textarea
                  rows={4}
                  value={continuationText}
                  onChange={(e) => setContinuationText(e.target.value)}
                  placeholder="Tempel sambungan JSON (Bagian 2) di sini..."
                  className={textareaCls}
                />
              )}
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
                {flowMode === "two-step" || continuationText.trim()
                  ? "Gabungkan & Impor Rencana"
                  : "Bangun Plan Studio"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
