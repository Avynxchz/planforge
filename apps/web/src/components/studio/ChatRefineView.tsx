"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookmarkPlus,
  CheckCircle2,
  GitBranch,
  History,
  KeyRound,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Sparkles
} from "lucide-react";
import type { PrdDoc } from "@/lib/plan-engine/schema";
import type { ChatMessageItem, RevisionItem, StudioTab } from "../types";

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

export function ChatRefineView({
  prd,
  modelLabel,
  messages,
  revisions,
  sending,
  restoringId,
  onSendMessage,
  onRestoreRevision,
  onSaveManualSnapshot,
  onOpenByok,
  onJumpTab
}: {
  prd: PrdDoc;
  modelLabel: string;
  messages: ChatMessageItem[];
  revisions: RevisionItem[];
  sending: boolean;
  restoringId: string | null;
  onSendMessage: (message: string) => void;
  onRestoreRevision: (revisionId: string) => void;
  onSaveManualSnapshot: () => void;
  onOpenByok: () => void;
  onJumpTab: (tab: StudioTab) => void;
}) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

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

  function handleSubmit() {
    const clean = draft.trim();
    if (!clean || sending) return;
    setDraft("");
    onSendMessage(clean);
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
      {/* Left: Interactive Chat Refinement Thread */}
      <div className="glass-panel flex min-h-[460px] flex-col overflow-hidden rounded-2xl lg:max-h-[76vh] lg:min-h-[590px]">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/30 bg-teal-500/12 px-2.5 py-0.5 font-mono text-[10.5px] text-teal-300">
              <GitBranch className="h-3 w-3" />
              Auto-Sync Cascade: AKTIF
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10.5px] text-[#a5a8b8]">
              storage: {prd.storage_mode}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenByok}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-[#cfd4e6] transition hover:bg-white/10 hover:text-white"
          >
            <KeyRound className="h-3 w-3 text-[var(--accent)]" />
            <span className="max-w-[170px] truncate">{modelLabel}</span>
          </button>
        </div>

        {/* Message List */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-lg flex-col items-center py-8 text-center">
              <div className="mb-3 grid h-11 w-11 place-items-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                <MessageSquarePlus className="h-5 w-5" />
              </div>
              <h3 className="text-base font-semibold text-white">Revisi Rencana Lewat Chat</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#a5a8b8]">
                Minta tambah/hapus fitur, ubah arsitektur ke{" "}
                <code className="rounded bg-white/10 px-1 py-0.5 text-white">localStorage</code>{" "}
                tanpa backend, atau rapikan scope.{" "}
                <strong className="text-white">Cascade Auto-Sync</strong> otomatis menyelaraskan PRD,
                Roadmap, dan Tasks sekaligus menyimpan snapshot revisi sebelum berubah.
              </p>

              <div className="mt-5 grid w-full grid-cols-1 gap-2 text-left sm:grid-cols-2">
                {quickPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={sending}
                    onClick={() => onSendMessage(prompt)}
                    className="group flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-[#cfd4e6] transition hover:border-[var(--accent-border)] hover:bg-white/[0.07] hover:text-white disabled:opacity-45"
                  >
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    <span className="leading-snug">{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === "system") {
                return (
                  <div
                    key={msg.id}
                    className="flex items-center justify-center gap-2 py-1 text-center text-[11px] text-[#8d92a6]"
                  >
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1">
                      <History className="h-3 w-3 text-[var(--teal)]" />
                      <span>{msg.content}</span>
                    </span>
                  </div>
                );
              }

              const isUser = msg.role === "user";
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      isUser
                        ? "border border-[var(--accent-border)] bg-[var(--accent-soft)] text-white"
                        : "border border-white/10 bg-[#121524]/92 text-[#e1e5f5]"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {/* Cascade Auto-Sync Receipt Card */}
                    {!isUser && msg.patchSummary && (
                      <div className="mt-3 rounded-xl border border-white/10 bg-black/30 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Auto-Sync
                            </span>
                            {msg.patchSummary.changedStages.map((st) => {
                              const validTab = (["prd", "roadmap", "tasks", "health"].includes(st)
                                ? st
                                : "prd") as StudioTab;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => onJumpTab(validTab)}
                                  className="inline-flex items-center gap-0.5 rounded-md border border-white/12 bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] uppercase text-[#cfd4e6] transition hover:border-[var(--accent-border)] hover:text-white"
                                >
                                  <span>{st}</span>
                                  <ArrowUpRight className="h-2.5 w-2.5" />
                                </button>
                              );
                            })}
                          </div>

                          {msg.patchSummary.afterScore != null && (
                            <span className="font-mono text-[10.5px] text-emerald-300">
                              Health {msg.patchSummary.afterScore}
                            </span>
                          )}
                        </div>

                        {msg.patchSummary.syncLog.length > 0 && (
                          <ul className="mt-2 space-y-1 border-t border-white/8 pt-2 text-[11px] text-[#a5a8b8]">
                            {msg.patchSummary.syncLog.map((line, i) => (
                              <li key={i} className="flex items-start gap-1.5">
                                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--teal)]" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="mt-1 px-1 font-mono text-[10px] text-[#6e7285]">
                    {isUser ? "Kamu" : "Arsitek PlanForge"} · {formatTimeWib(msg.createdAt)}
                  </span>
                </div>
              );
            })
          )}

          {sending && (
            <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3.5 text-xs">
              <div className="mb-2 flex items-center gap-2 font-medium text-white">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" />
                <span>Menyusun revisi &amp; menyelaraskan PRD &lt;-&gt; Roadmap &lt;-&gt; Tasks...</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                <div className="pf-shimmer-bar h-full w-2/3 rounded-full" />
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Bottom Composer */}
        <div className="border-t border-white/10 bg-[#0d0f18]/80 p-3">
          <div className="flex items-end gap-2 rounded-2xl border border-white/12 bg-white/[0.04] p-2 focus-within:border-[var(--accent-border)]">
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
              placeholder="Contoh: Ubah jadi client-side localStorage tanpa backend, atau Tambahkan fitur Export PDF..."
              className="max-h-32 min-h-[42px] flex-1 resize-none border-0 bg-transparent px-2 py-1 text-xs text-white placeholder-[#6e7285] outline-none"
            />
            <button
              type="button"
              disabled={sending || !draft.trim()}
              onClick={handleSubmit}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#0e0f15] transition hover:bg-[#e3e6f2] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Kirim</span>
            </button>
          </div>
          <p className="mt-1.5 px-1 text-[10.5px] text-[#6e7285]">
            Setiap revisi otomatis mencadangkan versi sebelumnya ke Riwayat Revisi (1-klik Pulihkan).
          </p>
        </div>
      </div>

      {/* Right: Revision History Timeline */}
      <aside className="glass-panel flex max-h-[76vh] flex-col overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-xs font-semibold text-white">Riwayat Revisi</h3>
            <span className="rounded-full bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] text-[#cfd4e6]">
              {revisions.length}
            </span>
          </div>
          <button
            type="button"
            disabled={sending || Boolean(restoringId)}
            onClick={onSaveManualSnapshot}
            title="Simpan snapshot manual sebelum bereksperimen"
            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.05] px-2 py-1 text-[11px] text-[#cfd4e6] transition hover:bg-white/12 hover:text-white disabled:opacity-45"
          >
            <BookmarkPlus className="h-3 w-3 text-[var(--teal)]" />
            <span>Snapshot</span>
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
          {revisions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-[#6e7285]">
              Belum ada snapshot revisi. Snapshot otomatis dibuat setiap kali kamu merevisi rencana lewat chat atau klik tombol Snapshot di atas.
            </div>
          ) : (
            revisions.map((rev, idx) => {
              const isRestoring = restoringId === rev.id;
              return (
                <div
                  key={rev.id}
                  className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs transition hover:border-white/20"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] text-[var(--accent)]">
                      REV #{revisions.length - idx}
                    </span>
                    <span className="font-mono text-[10px] text-[#6e7285]">
                      {formatTimeWib(rev.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 font-medium text-white">{rev.note}</p>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#a5a8b8]">
                    <span className="rounded bg-white/[0.05] px-1.5 py-0.5">
                      {rev.featuresCount} fitur
                    </span>
                    <span className="rounded bg-white/[0.05] px-1.5 py-0.5">
                      {rev.tasksCount} task
                    </span>
                    <span className="rounded bg-white/[0.05] px-1.5 py-0.5">{rev.storageMode}</span>
                    {rev.score != null && (
                      <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-emerald-300">
                        skor {rev.score}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={sending || Boolean(restoringId)}
                    onClick={() => onRestoreRevision(rev.id)}
                    className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd4e6] transition hover:border-[var(--accent-border)] hover:bg-white/10 hover:text-white disabled:opacity-45"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{isRestoring ? "Memulihkan..." : "Pulihkan Versi Ini"}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
