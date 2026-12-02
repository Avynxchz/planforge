"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  GitBranch,
  History,
  KeyRound,
  ListChecks,
  MessageSquareText,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X
} from "lucide-react";
import type { BriefDoc, PrdDoc, RoadmapDoc, TasksDoc } from "@/lib/plan-engine/schema";
import { buildWebChatRevisionPrompt } from "@/lib/plan-engine/webchat-bridge";
import type { ChatMessageItem, RevisionItem, StudioTab } from "../types";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";

function formatTimeWib(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "short"
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

const SYNC_DISCS: Array<{ key: string; label: string; icon: typeof FileText }> = [
  { key: "prd", label: "PRD", icon: FileText },
  { key: "roadmap", label: "Roadmap", icon: GitBranch },
  { key: "tasks", label: "Tasks", icon: ListChecks },
  { key: "health", label: "Health", icon: ShieldCheck }
];

/**
 * [C6] Chat & Revision Workspace — inspired by uberdesigner agent-thinking & kiln-workspace.
 * Liquid-glass chat card with pearl orb & 4 sync discs while thinking, 3-tile Patch Summary
 * receipt cards, pill input bar with circular send arrow, and vertical Version Timeline rail.
 */
export const ChatRefineView = memo(function ChatRefineView({
  brief,
  prd,
  roadmap,
  tasksDoc,
  modelLabel,
  hasByokKey = true,
  messages,
  revisions,
  sending,
  restoringId,
  surfaceTone = "night",
  onSendMessage,
  onWebChatRevise,
  onRestoreRevision,
  onSaveManualSnapshot,
  onOpenByok,
  onJumpTab
}: {
  brief?: BriefDoc | null;
  prd: PrdDoc;
  roadmap?: RoadmapDoc | null;
  tasksDoc?: TasksDoc | null;
  modelLabel: string;
  hasByokKey?: boolean;
  messages: ChatMessageItem[];
  revisions: RevisionItem[];
  sending: boolean;
  restoringId: string | null;
  surfaceTone?: StudioSurfaceTone;
  onSendMessage: (message: string) => void;
  onWebChatRevise?: (instruction: string, rawJsonText: string) => Promise<boolean>;
  onRestoreRevision: (revisionId: string) => void;
  onSaveManualSnapshot: () => void;
  onOpenByok: () => void;
  onJumpTab: (tab: StudioTab) => void;
}) {
  const isDay = surfaceTone === "day";

  const [draft, setDraft] = useState("");
  const [webChatMode, setWebChatMode] = useState(!hasByokKey);
  const [pendingInstruction, setPendingInstruction] = useState("");
  const [webChatPrompt, setWebChatPrompt] = useState("");
  const [webChatJson, setWebChatJson] = useState("");
  const [copiedWcPrompt, setCopiedWcPrompt] = useState(false);
  const [applyingWc, setApplyingWc] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending, webChatPrompt]);

  const quickPrompts = useMemo(() => {
    const list: string[] = [];
    if (prd.storage_mode !== "local_storage") {
      list.push("Ubah jadi client-side saja pakai localStorage tanpa backend dan database");
    } else {
      list.push("Tambahkan fitur Ekspor & Impor Backup JSON untuk data lokal");
    }
    list.push("Tambahkan fitur Export PDF Ringkasan & Share WhatsApp");
    list.push("Tambahkan fitur Pintasan Keyboard & Mode Fokus Cepat");
    if (prd.features.length >= 2) {
      const lastFeat = prd.features[prd.features.length - 1];
      list.push(`Hapus fitur ${lastFeat.name}`);
    }
    return list;
  }, [prd]);

  async function startWebChatRevision(instruction: string) {
    const prompt = buildWebChatRevisionPrompt({
      instruction,
      bundle: {
        brief: brief || undefined,
        prd,
        roadmap: roadmap || undefined,
        tasks: tasksDoc || undefined
      }
    });
    setPendingInstruction(instruction);
    setWebChatPrompt(prompt);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedWcPrompt(true);
      setTimeout(() => setCopiedWcPrompt(false), 2000);
    } catch {
      setCopiedWcPrompt(false);
    }
  }

  async function handleApplyWebChatJson() {
    if (!onWebChatRevise || !webChatJson.trim() || applyingWc) return;
    setApplyingWc(true);
    try {
      const ok = await onWebChatRevise(
        pendingInstruction || "Pembaruan rencana lewat Web Chat",
        webChatJson
      );
      if (ok) {
        setPendingInstruction("");
        setWebChatPrompt("");
        setWebChatJson("");
      }
    } finally {
      setApplyingWc(false);
    }
  }

  function triggerPrompt(promptText: string) {
    const clean = promptText.trim();
    if (!clean || sending) return;
    if (webChatMode && onWebChatRevise) {
      void startWebChatRevision(clean);
      return;
    }
    onSendMessage(clean);
  }

  function handleSubmit() {
    const clean = draft.trim();
    if (!clean || sending) return;
    setDraft("");
    triggerPrompt(clean);
  }

  // Dual-Theme Surface Tokens (60 FPS zero heavy backdrop-filter)
  const cardCls = isDay ? "pf-kiln-card-day text-[#0f172a]" : "pf-kiln-card-night text-white";
  const dividerCls = isDay ? "border-[#0f172a]/[0.075]" : "border-white/[0.075]";
  const headingCls = isDay ? "text-[#0f172a]" : "text-white";
  const mutedCls = isDay ? "text-[#475569]" : "text-slate-400";
  const subtleCls = isDay ? "text-[#64748b]" : "text-slate-500";
  const pillBtnCls = isDay
    ? "border-slate-200 bg-white text-[#334155] hover:border-slate-300 hover:bg-slate-50 hover:text-[#0f172a]"
    : "border-white/14 bg-white/[0.05] text-slate-200 hover:border-white/25 hover:bg-white/[0.11] hover:text-white";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* Left: Agent-Thinking Liquid-Glass Chat Workspace */}
      <section
        className={`relative flex min-h-[480px] flex-col overflow-hidden rounded-[24px] lg:max-h-[76vh] lg:min-h-[600px] ${cardCls}`}
      >
        {/* Subtle top atmospheric wash (zero-blur radial gradient) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44"
          style={{
            background: isDay
              ? "radial-gradient(ellipse 64% 85% at 50% 0%, rgba(59, 130, 246, 0.08), transparent 72%)"
              : "radial-gradient(ellipse 64% 85% at 50% 0%, rgba(255, 255, 255, 0.065), transparent 72%)"
          }}
        />

        {/* Minimalist Agent-Thinking Header Bar */}
        <div
          className={`relative z-10 flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5 ${dividerCls}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${
                isDay
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>Auto-Sync Cascade</span>
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] ${
                isDay
                  ? "border-slate-200 bg-slate-50 text-[#475569]"
                  : "border-white/10 bg-white/[0.04] text-slate-300"
              }`}
            >
              storage: {prd.storage_mode}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onWebChatRevise && (
              <div
                className={`inline-flex rounded-full border p-0.5 ${
                  isDay
                    ? "border-slate-200 bg-slate-100"
                    : "border-white/12 bg-white/[0.04]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setWebChatMode(false)}
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] transition ${
                    !webChatMode
                      ? isDay
                        ? "bg-[#0f172a] font-semibold text-white"
                        : "bg-white font-semibold text-[#090b10]"
                      : mutedCls
                  }`}
                >
                  BYOK
                </button>
                <button
                  type="button"
                  onClick={() => setWebChatMode(true)}
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] transition ${
                    webChatMode
                      ? "bg-[#16a34a] font-semibold text-white"
                      : mutedCls
                  }`}
                >
                  Web Chat
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenByok}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] transition ${pillBtnCls}`}
            >
              <KeyRound className={`h-3 w-3 ${isDay ? "text-[#2563eb]" : "text-slate-300"}`} />
              <span className="max-w-[170px] truncate">{modelLabel}</span>
            </button>
          </div>
        </div>

        {/* Message Thread */}
        <div className="relative z-10 flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 ? (
            /* Centered Agent-Thinking Welcome Orb + 2x2 Quick Prompts */
            <div className="mx-auto flex max-w-xl flex-col items-center py-6 text-center">
              <div className="relative mb-5 grid h-16 w-16 place-items-center" aria-hidden="true">
                <span
                  className={`absolute inset-0 rounded-full border ${
                    isDay ? "border-blue-200/80" : "border-white/14"
                  }`}
                />
                <span
                  className={`absolute inset-2 rounded-full border border-dashed ${
                    isDay ? "border-blue-300/70" : "border-white/20"
                  }`}
                />
                <span
                  className={`relative h-9 w-9 rounded-full ${
                    isDay ? "pf-pearl-orb-day" : "pf-pearl-orb-night"
                  }`}
                />
              </div>

              <h3 className={`font-display text-lg font-bold tracking-tight ${headingCls}`}>
                Revisi Rencana Lewat Chat
              </h3>
              <p className={`mt-2 max-w-md text-xs leading-relaxed ${mutedCls}`}>
                Minta tambah/hapus fitur, ubah arsitektur ke{" "}
                <code
                  className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                    isDay ? "bg-slate-100 text-[#0f172a]" : "bg-white/10 text-white"
                  }`}
                >
                  localStorage
                </code>{" "}
                tanpa backend, atau rapikan scope.{" "}
                <strong className={headingCls}>Cascade Auto-Sync</strong> menyelaraskan PRD, Roadmap,
                Tasks &amp; Health sekaligus mencadangkan snapshot otomatis.
              </p>

              {/* 4 Sync Target Pills */}
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {SYNC_DISCS.map((d) => {
                  const Icon = d.icon;
                  return (
                    <span
                      key={d.key}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${
                        isDay
                          ? "border-slate-200 bg-slate-50 text-[#475569]"
                          : "border-white/10 bg-white/[0.04] text-slate-300"
                      }`}
                    >
                      <Icon className="h-2.5 w-2.5" />
                      <span>{d.label}</span>
                    </span>
                  );
                })}
              </div>

              {/* 2x2 Quick Refinement Cards */}
              <div className="mt-6 grid w-full grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
                {quickPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={sending}
                    onClick={() => triggerPrompt(prompt)}
                    className={`group flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs transition disabled:opacity-45 ${
                      isDay
                        ? "border-slate-200/90 bg-slate-50/75 text-[#334155] hover:border-blue-300 hover:bg-white hover:text-[#0f172a]"
                        : "border-white/[0.09] bg-white/[0.025] text-slate-300 hover:border-white/25 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <Sparkles
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        isDay ? "text-[#2563eb]" : "text-slate-300 group-hover:text-white"
                      }`}
                    />
                    <span className="leading-snug">{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === "system") {
                return (
                  <div key={msg.id} className="flex items-center justify-center py-1 text-center text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10.5px] ${
                        isDay
                          ? "border-slate-200 bg-slate-50 text-[#475569]"
                          : "border-white/10 bg-white/[0.04] text-slate-400"
                      }`}
                    >
                      <History className={`h-3 w-3 ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`} />
                      <span>{msg.content}</span>
                    </span>
                  </div>
                );
              }

              const isUser = msg.role === "user";
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
                  <div
                    className={`max-w-[88%] rounded-[20px] px-4 py-3 text-xs leading-relaxed ${
                      isUser
                        ? isDay
                          ? "bg-[#0f172a] text-white shadow-sm"
                          : "bg-white font-medium text-[#090b10] shadow-[0_6px_22px_rgba(255,255,255,0.12)]"
                        : isDay
                          ? "border border-slate-200/95 bg-slate-50/85 text-[#1e293b]"
                          : "border border-white/[0.10] bg-white/[0.04] text-slate-100"
                    }`}
                  >
                    {!isUser && (
                      <div className="mb-1.5 flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`h-3.5 w-3.5 rounded-full ${
                            isDay ? "pf-pearl-orb-day" : "pf-pearl-orb-night"
                          }`}
                        />
                        <span className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${subtleCls}`}>
                          Arsitek PlanForge
                        </span>
                      </div>
                    )}

                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {/* Agent-Thinking 3-Tile Cascade Auto-Sync Receipt Card */}
                    {!isUser && msg.patchSummary && (
                      <div
                        className={`mt-3.5 overflow-hidden rounded-2xl border ${
                          isDay ? "border-slate-200 bg-white" : "border-white/10 bg-[#090b11]"
                        }`}
                      >
                        {/* 3-Tile Stat Strip */}
                        <div className={`grid grid-cols-3 divide-x border-b ${dividerCls}`}>
                          <div className="px-3 py-2.5">
                            <span className={`block font-mono text-[9.5px] uppercase ${subtleCls}`}>
                              Patch
                            </span>
                            <strong className={`mt-0.5 block font-mono text-sm tabular-nums ${headingCls}`}>
                              {msg.patchSummary.appliedPatches}
                            </strong>
                          </div>
                          <div className={`px-3 py-2.5 ${dividerCls}`}>
                            <span className={`block font-mono text-[9.5px] uppercase ${subtleCls}`}>
                              Skor Health
                            </span>
                            <strong
                              className={`mt-0.5 block font-mono text-sm tabular-nums ${
                                isDay ? "text-emerald-700" : "text-emerald-300"
                              }`}
                            >
                              {msg.patchSummary.beforeScore != null && msg.patchSummary.afterScore != null
                                ? `${msg.patchSummary.beforeScore} -> ${msg.patchSummary.afterScore}`
                                : msg.patchSummary.afterScore ?? "—"}
                            </strong>
                          </div>
                          <div className={`px-3 py-2.5 ${dividerCls}`}>
                            <span className={`block font-mono text-[9.5px] uppercase ${subtleCls}`}>
                              Tersinkron
                            </span>
                            <strong className={`mt-0.5 block font-mono text-sm tabular-nums ${headingCls}`}>
                              {msg.patchSummary.changedStages.length} tahap
                            </strong>
                          </div>
                        </div>

                        {/* Jump Stage Pills + Sync Log */}
                        <div className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase ${
                                isDay ? "text-emerald-700" : "text-emerald-300"
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Auto-Sync
                            </span>
                            {msg.patchSummary.changedStages.map((st) => {
                              const validTab = (["prd", "blueprint", "roadmap", "tasks", "health"].includes(st)
                                ? st
                                : "prd") as StudioTab;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => onJumpTab(validTab)}
                                  className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase transition ${pillBtnCls}`}
                                >
                                  <span>{st}</span>
                                  <ArrowUpRight className="h-2.5 w-2.5" />
                                </button>
                              );
                            })}
                          </div>

                          {msg.patchSummary.syncLog.length > 0 && (
                            <ul className={`mt-2.5 space-y-1 border-t pt-2 text-[11px] ${dividerCls} ${mutedCls}`}>
                              {msg.patchSummary.syncLog.map((line, i) => (
                                <li key={i} className="flex items-start gap-1.5">
                                  <span
                                    className={`mt-1.5 h-1 w-1 shrink-0 rounded-full ${
                                      isDay ? "bg-[#2563eb]" : "bg-emerald-400"
                                    }`}
                                  />
                                  <span>{line}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  <span className={`mt-1 px-1.5 font-mono text-[10px] ${subtleCls}`}>
                    {isUser ? "Kamu" : "Arsitek PlanForge"} · {formatTimeWib(msg.createdAt)}
                  </span>
                </div>
              );
            })
          )}

          {/* Active Thinking State: Agent-Thinking Pearl Orb + 4 Sync Discs + Shimmer */}
          {sending && (
            <div
              className={`rounded-2xl border p-4 ${
                isDay
                  ? "border-blue-200 bg-blue-50/75"
                  : "border-white/14 bg-white/[0.04]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="relative grid h-10 w-10 shrink-0 place-items-center" aria-hidden="true">
                    <span
                      className={`pf-orbit-spin absolute inset-0 rounded-full border ${
                        isDay ? "border-[#2563eb]/30" : "border-white/20"
                      }`}
                    >
                      <span
                        className={`absolute -top-0.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${
                          isDay ? "bg-[#2563eb]" : "bg-white"
                        }`}
                      />
                    </span>
                    <span
                      className={`relative h-6 w-6 rounded-full ${
                        isDay ? "pf-pearl-orb-day" : "pf-pearl-orb-night"
                      }`}
                    />
                  </div>
                  <div>
                    <strong
                      className={`block text-xs font-semibold ${
                        isDay ? "pf-text-shimmer-day" : "pf-text-shimmer-night"
                      }`}
                    >
                      Menyusun revisi &amp; menyelaraskan dokumen proyek...
                    </strong>
                    <span className={`font-mono text-[10.5px] ${subtleCls}`}>
                      Cascade Auto-Sync + Auto-Snapshot aktif
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {SYNC_DISCS.map((d) => {
                    const Icon = d.icon;
                    return (
                      <span
                        key={d.key}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                          isDay
                            ? "border-blue-200 bg-white text-[#1d4ed8]"
                            : "border-white/16 bg-white/10 text-white"
                        }`}
                      >
                        <Icon className="h-2.5 w-2.5" />
                        <span>{d.label}</span>
                      </span>
                    );
                  })}
                </div>
              </div>

              <div
                className={`relative mt-3 h-1 w-full overflow-hidden rounded-full ${
                  isDay ? "bg-blue-200/70" : "bg-white/10"
                }`}
              >
                <div className="pf-shimmer-bar absolute inset-y-0 left-0 w-2/5 rounded-full" />
              </div>
            </div>
          )}

          {/* Web Chat Revision Panel (zero API key needed — generates prompt + imports JSON reply) */}
          {webChatMode && webChatPrompt && (
            <div
              className={`rounded-2xl border p-4 text-xs ${
                isDay
                  ? "border-[#0f172a]/12 bg-[#f8fafc] text-[#0f172a]"
                  : "border-white/14 bg-white/[0.04] text-slate-100"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquareText
                    className={`h-4 w-4 ${isDay ? "text-[#16a34a]" : "text-emerald-400"}`}
                  />
                  <strong>
                    Prompt Revisi Web Chat Siap ({copiedWcPrompt ? "Tersalin ke Clipboard!" : "Salin manual"})
                  </strong>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(webChatPrompt);
                      setCopiedWcPrompt(true);
                      setTimeout(() => setCopiedWcPrompt(false), 1800);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${pillBtnCls}`}
                  >
                    {copiedWcPrompt ? (
                      <Check className="h-3 w-3 text-[#16a34a]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedWcPrompt ? "Tersalin" : "Salin Prompt"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWebChatPrompt("");
                      setWebChatJson("");
                    }}
                    aria-label="Tutup panel revisi Web Chat"
                    className={`rounded-full p-1 ${mutedCls}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className={`mt-1.5 text-[11px] ${mutedCls}`}>
                1. Tempel prompt ini di chatweb AI (Claude / DeepSeek / Gemini / ChatGPT). 2. Tempel balik JSON balasannya di bawah agar riwayat &amp; snapshot versi tersimpan:
              </p>
              <textarea
                rows={4}
                value={webChatJson}
                onChange={(e) => setWebChatJson(e.target.value)}
                placeholder="Tempel JSON hasil revisi dari Web Chat di sini..."
                className={`mt-2 w-full rounded-xl border p-2.5 font-mono text-[11px] outline-none ${
                  isDay
                    ? "border-slate-200 bg-white text-[#0f172a]"
                    : "border-white/12 bg-[#080a0f] text-white"
                }`}
              />
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  disabled={applyingWc || !webChatJson.trim()}
                  onClick={() => void handleApplyWebChatJson()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#16a34a] px-4 text-xs font-semibold text-white transition hover:bg-[#15803d] disabled:opacity-45"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{applyingWc ? "Menerapkan..." : "Terapkan & Simpan Riwayat"}</span>
                </button>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Bottom Agent-Thinking Pill Composer Bar */}
        <div
          className={`relative z-10 border-t p-3.5 ${dividerCls} ${
            isDay ? "bg-slate-50/75" : "bg-[#090b11]"
          }`}
        >
          <div
            className={`flex items-end gap-2 rounded-[22px] border p-2 pl-3.5 transition ${
              isDay
                ? "border-slate-200/95 bg-white focus-within:border-[#2563eb]"
                : "border-white/[0.12] bg-white/[0.04] focus-within:border-white/30"
            }`}
          >
            <textarea
              rows={2}
              value={draft}
              disabled={sending}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="Tulis revisi rencana — mis. Ubah jadi client-side localStorage, atau Tambahkan fitur Export PDF..."
              className={`max-h-32 min-h-[42px] flex-1 resize-none border-0 bg-transparent py-1 text-xs leading-relaxed outline-none ${
                isDay
                  ? "text-[#0f172a] placeholder-slate-400"
                  : "text-white placeholder-slate-500"
              }`}
            />
            <button
              type="button"
              disabled={sending || !draft.trim()}
              onClick={handleSubmit}
              title="Kirim revisi (Enter)"
              aria-label="Kirim revisi"
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-40 ${
                draft.trim()
                  ? isDay
                    ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                    : "bg-white text-[#090b10] shadow-[0_0_20px_rgba(255,255,255,0.28)] hover:bg-slate-100"
                  : isDay
                    ? "bg-slate-200 text-slate-500"
                    : "border border-white/14 bg-white/[0.08] text-slate-400"
              }`}
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
          <p className={`mt-1.5 px-1.5 text-[10.5px] ${subtleCls}`}>
            Setiap revisi otomatis mencadangkan versi sebelumnya ke Riwayat Revisi (1-klik Pulihkan).
          </p>
        </div>
      </section>

      {/* Right: Kiln / Ferro Vertical Version Timeline */}
      <aside className={`flex max-h-[76vh] flex-col overflow-hidden rounded-[24px] ${cardCls}`}>
        <div className={`flex items-center justify-between gap-2 border-b px-5 py-3.5 ${dividerCls}`}>
          <div className="flex items-center gap-2">
            <History className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-slate-300"}`} />
            <h3 className={`text-xs font-semibold ${headingCls}`}>Riwayat Revisi</h3>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] tabular-nums ${
                isDay ? "bg-slate-100 text-[#475569]" : "bg-white/[0.08] text-slate-300"
              }`}
            >
              {revisions.length}
            </span>
          </div>
          <button
            type="button"
            disabled={sending || Boolean(restoringId)}
            onClick={onSaveManualSnapshot}
            title="Simpan snapshot manual sebelum bereksperimen"
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-45 ${pillBtnCls}`}
          >
            <BookmarkPlus className={`h-3 w-3 ${isDay ? "text-[#2563eb]" : "text-emerald-300"}`} />
            <span>Snapshot</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {revisions.length === 0 ? (
            <div
              className={`rounded-2xl border border-dashed p-5 text-center text-xs leading-relaxed ${
                isDay ? "border-slate-200 text-slate-500" : "border-white/10 text-slate-500"
              }`}
            >
              Belum ada snapshot revisi. Snapshot otomatis dibuat setiap kali kamu merevisi rencana lewat
              chat atau klik tombol <strong className={headingCls}>Snapshot</strong> di atas.
            </div>
          ) : (
            <div className="relative space-y-3 pl-4">
              {/* Vertical Timeline Rail */}
              <span
                aria-hidden="true"
                className={`absolute bottom-3 left-[5px] top-3 w-px ${
                  isDay ? "bg-slate-200" : "bg-white/12"
                }`}
              />

              {revisions.map((rev, idx) => {
                const isRestoring = restoringId === rev.id;
                const isLatest = idx === 0;
                return (
                  <div
                    key={rev.id}
                    className={`relative rounded-2xl border p-3.5 text-xs transition ${
                      isDay
                        ? "border-slate-200/90 bg-slate-50/70 hover:border-blue-300 hover:bg-white"
                        : "border-white/[0.09] bg-white/[0.025] hover:border-white/22 hover:bg-white/[0.045]"
                    }`}
                  >
                    {/* Timeline Node Dot */}
                    <span
                      aria-hidden="true"
                      className={`absolute -left-[15px] top-4 h-2.5 w-2.5 rounded-full border-2 ${
                        isLatest
                          ? isDay
                            ? "border-white bg-[#2563eb]"
                            : "border-[#0c0e14] bg-emerald-400"
                          : isDay
                            ? "border-white bg-slate-300"
                            : "border-[#0c0e14] bg-slate-600"
                      }`}
                    />

                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`font-mono text-[10px] font-semibold ${
                          isLatest
                            ? isDay
                              ? "text-[#2563eb]"
                              : "text-emerald-300"
                            : subtleCls
                        }`}
                      >
                        REV #{revisions.length - idx}
                      </span>
                      <span className={`font-mono text-[10px] ${subtleCls}`}>
                        {formatTimeWib(rev.createdAt)}
                      </span>
                    </div>

                    <p className={`mt-1 line-clamp-2 font-medium leading-snug ${headingCls}`}>
                      {rev.note}
                    </p>

                    <div className={`mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] ${mutedCls}`}>
                      <span
                        className={`rounded-md px-1.5 py-0.5 ${
                          isDay ? "bg-slate-200/70" : "bg-white/[0.06]"
                        }`}
                      >
                        {rev.featuresCount} fitur
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 ${
                          isDay ? "bg-slate-200/70" : "bg-white/[0.06]"
                        }`}
                      >
                        {rev.tasksCount} task
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 ${
                          isDay ? "bg-slate-200/70" : "bg-white/[0.06]"
                        }`}
                      >
                        {rev.storageMode}
                      </span>
                      {rev.score != null && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 font-semibold ${
                            isDay
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          skor {rev.score}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={sending || Boolean(restoringId)}
                      onClick={() => onRestoreRevision(rev.id)}
                      className={`mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition disabled:opacity-45 ${pillBtnCls}`}
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{isRestoring ? "Memulihkan..." : "Pulihkan Versi Ini"}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
});
