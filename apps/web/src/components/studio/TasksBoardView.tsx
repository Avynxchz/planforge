"use client";

import { useEffect, useMemo, useState } from "react";
import { useTransientFlag, useTransientValue } from "@/lib/use-transient-flag";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Circle,
  Clock3,
  Copy,
  FileCode2,
  GitBranch,
  KanbanSquare,
  List,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  X
} from "lucide-react";
import type { PrdDoc, TaskItem, TasksDoc } from "@/lib/plan-engine/schema";
import { buildCopyableTaskPrompt } from "@/lib/plan-engine/studio-helpers";

type TaskStatus = TaskItem["status"];

const STATUS_META: Record<
  TaskStatus,
  { label: string; dot: string; badge: string }
> = {
  "belum mulai": {
    label: "Belum Mulai",
    dot: "bg-slate-400",
    badge: "border-white/12 bg-white/[0.05] text-[#cfd4e6]"
  },
  dikerjakan: {
    label: "Dikerjakan",
    dot: "bg-[var(--accent)]",
    badge: "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
  },
  selesai: {
    label: "Selesai",
    dot: "bg-emerald-400",
    badge: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
  },
  terkendala: {
    label: "Terkendala",
    dot: "bg-amber-400",
    badge: "border-amber-400/30 bg-amber-500/15 text-amber-300"
  },
  gagal: {
    label: "Gagal",
    dot: "bg-rose-400",
    badge: "border-rose-400/30 bg-rose-500/15 text-rose-300"
  }
};

const PRIORITY_STYLE: Record<TaskItem["priority"], string> = {
  utama: "border-rose-400/30 bg-rose-500/12 text-rose-300",
  penting: "border-amber-400/30 bg-amber-500/12 text-amber-300",
  tambahan: "border-white/12 bg-white/[0.04] text-[#a5a8b8]"
};

const LAYER_STYLE: Record<string, string> = {
  scaffold: "text-sky-300",
  ui: "text-violet-300",
  data: "text-teal-300",
  api: "text-indigo-300",
  integration: "text-amber-300",
  test: "text-emerald-300",
  polish: "text-pink-300"
};

const KANBAN_COLUMNS: Array<{
  key: string;
  title: string;
  statuses: TaskStatus[];
  targetStatus: TaskStatus;
  accent: string;
}> = [
  {
    key: "todo",
    title: "Belum Mulai",
    statuses: ["belum mulai"],
    targetStatus: "belum mulai",
    accent: "text-[#a5a8b8]"
  },
  {
    key: "doing",
    title: "Dikerjakan",
    statuses: ["dikerjakan"],
    targetStatus: "dikerjakan",
    accent: "text-[var(--accent)]"
  },
  {
    key: "done",
    title: "Selesai",
    statuses: ["selesai"],
    targetStatus: "selesai",
    accent: "text-emerald-300"
  },
  {
    key: "blocked",
    title: "Terkendala / Gagal",
    statuses: ["terkendala", "gagal"],
    targetStatus: "terkendala",
    accent: "text-amber-300"
  }
];

function nextQuickStatus(status: TaskStatus): TaskStatus {
  if (status === "belum mulai") return "dikerjakan";
  if (status === "dikerjakan") return "selesai";
  if (status === "terkendala" || status === "gagal") return "dikerjakan";
  return "belum mulai";
}

export function TasksBoardView({
  tasksDoc,
  prd,
  targetAgent,
  initialFocusTaskId,
  ledgerSync,
  onSyncFromDisk,
  onUpdateTaskStatus,
  onToast
}: {
  tasksDoc: TasksDoc;
  prd?: PrdDoc | null;
  targetAgent?: string;
  initialFocusTaskId?: string | null;
  ledgerSync?: { rev: number; projectDir: string; syncedAt?: string; syncing?: boolean } | null;
  onSyncFromDisk?: () => void;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus) => void;
  onToast?: (msg: string) => void;
}) {
  const [viewMode, setViewMode] = useState<"kanban" | "list">("kanban");
  const [query, setQuery] = useState("");
  const [layerFilter, setLayerFilter] = useState("all");
  const [milestoneFilter, setMilestoneFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [copiedId, triggerCopiedId] = useTransientValue<string>(1800);
  const [copiedVerify, triggerCopiedVerify] = useTransientFlag(1600);

  useEffect(() => {
    if (initialFocusTaskId) {
      setSelectedTaskId(initialFocusTaskId);
    }
  }, [initialFocusTaskId]);

  const tasks = tasksDoc.tasks || [];

  const uniqueMilestones = useMemo(
    () => Array.from(new Set(tasks.map((t) => t.milestone_ref).filter(Boolean))).sort(),
    [tasks]
  );
  const uniqueLayers = useMemo(
    () => Array.from(new Set(tasks.map((t) => t.layer).filter(Boolean))),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (layerFilter !== "all" && t.layer !== layerFilter) return false;
      if (milestoneFilter !== "all" && t.milestone_ref !== milestoneFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.feature.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.files_or_areas.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [tasks, query, layerFilter, milestoneFilter, priorityFilter]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) || null,
    [tasks, selectedTaskId]
  );

  const selectedPrompt = useMemo(
    () => (selectedTask ? buildCopyableTaskPrompt(selectedTask, prd, targetAgent) : ""),
    [selectedTask, prd, targetAgent]
  );

  const doneCount = tasks.filter((t) => t.status === "selesai").length;
  const pct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  async function handleCopyTaskPrompt(task: TaskItem) {
    try {
      const prompt = buildCopyableTaskPrompt(task, prd, targetAgent);
      await navigator.clipboard.writeText(prompt);
      triggerCopiedId(task.id, 1800);
      onToast?.(`Prompt ${task.id} tersalin — siap tempel ke ${targetAgent || "agen coding"}`);
    } catch {
      onToast?.("Gagal menyalin prompt");
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar: View Switch + Search + Filters + Progress */}
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${
                  viewMode === "kanban"
                    ? "bg-white/14 font-medium text-white"
                    : "text-[#a5a8b8] hover:text-white"
                }`}
              >
                <KanbanSquare className="h-3.5 w-3.5" />
                <span>Kanban</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${
                  viewMode === "list"
                    ? "bg-white/14 font-medium text-white"
                    : "text-[#a5a8b8] hover:text-white"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>List</span>
              </button>
            </div>

            <div className="relative min-w-0 flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6e7285]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari T-xxx, judul, atau file..."
                className="h-8 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-8 pr-3 text-xs text-white placeholder-[#6e7285] outline-none transition focus:border-[var(--accent-border)] sm:w-56"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter milestone"
              value={milestoneFilter}
              onChange={(e) => setMilestoneFilter(e.target.value)}
              className="h-8 rounded-xl border border-white/10 bg-[#121420] px-2.5 font-mono text-[11px] text-[#cfd4e6] outline-none"
            >
              <option value="all">Semua Milestone</option>
              {uniqueMilestones.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter layer"
              value={layerFilter}
              onChange={(e) => setLayerFilter(e.target.value)}
              className="h-8 rounded-xl border border-white/10 bg-[#121420] px-2.5 font-mono text-[11px] text-[#cfd4e6] outline-none"
            >
              <option value="all">Semua Layer</option>
              {uniqueLayers.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter prioritas"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="h-8 rounded-xl border border-white/10 bg-[#121420] px-2.5 font-mono text-[11px] text-[#cfd4e6] outline-none"
            >
              <option value="all">Semua Prioritas</option>
              <option value="utama">Utama</option>
              <option value="penting">Penting</option>
              <option value="tambahan">Tambahan</option>
            </select>

            {onSyncFromDisk && (
              <button
                type="button"
                disabled={Boolean(ledgerSync?.syncing)}
                onClick={onSyncFromDisk}
                title={
                  ledgerSync?.projectDir
                    ? `Sinkronkan status task dari ${ledgerSync.projectDir}/.planforge/state.json`
                    : "Sinkronkan status task dari ledger disk"
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-2.5 font-mono text-[11px] text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${ledgerSync?.syncing ? "animate-spin" : ""}`} />
                <span>{ledgerSync && ledgerSync.rev > 0 ? `Ledger rev ${ledgerSync.rev}` : "Sync Disk"}</span>
              </button>
            )}

            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 font-mono text-[11px]">
              <span className="text-emerald-300">
                {doneCount}/{tasks.length} selesai
              </span>
              <span className="text-[#6e7285]">({pct}%)</span>
            </div>
          </div>
        </div>

        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-emerald-400 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Kanban Board View */}
      {viewMode === "kanban" ? (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
          {KANBAN_COLUMNS.map((col) => {
            const colTasks = filteredTasks.filter((t) => col.statuses.includes(t.status));
            return (
              <div
                key={col.key}
                className="glass-panel flex min-h-[340px] flex-col rounded-2xl p-3"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    {col.key === "done" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : col.key === "doing" ? (
                      <Clock3 className="h-3.5 w-3.5 text-[var(--accent)]" />
                    ) : col.key === "blocked" ? (
                      <AlertCircle className="h-3.5 w-3.5 text-amber-400" />
                    ) : (
                      <Circle className="h-3.5 w-3.5 text-[#6e7285]" />
                    )}
                    <h3 className={`text-xs font-semibold ${col.accent}`}>{col.title}</h3>
                  </div>
                  <span className="rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10.5px] text-[#cfd4e6]">
                    {colTasks.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5">
                  {colTasks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/10 px-3 py-6 text-center text-[11px] text-[#6e7285]">
                      Belum ada task di kolom ini
                    </div>
                  ) : (
                    colTasks.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => setSelectedTaskId(t.id)}
                        className="group cursor-pointer rounded-xl border border-white/10 bg-[#121420]/85 p-3 transition hover:border-[var(--accent-border)] hover:bg-[#16192a]"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">
                            {t.id}
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                              {t.size}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase ${
                                PRIORITY_STYLE[t.priority]
                              }`}
                            >
                              {t.priority}
                            </span>
                          </div>
                        </div>

                        <h4 className="mt-1.5 text-xs font-semibold leading-snug text-white group-hover:text-white">
                          {t.title}
                        </h4>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                          <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[#a5a8b8]">
                            {t.milestone_ref}
                          </span>
                          <span className={`rounded-md bg-white/[0.05] px-1.5 py-0.5 ${LAYER_STYLE[t.layer] || "text-[#a5a8b8]"}`}>
                            {t.layer}
                          </span>
                          {t.depends_on.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[#8d92a6]">
                              <GitBranch className="h-2.5 w-2.5" />
                              {t.depends_on.length}
                            </span>
                          )}
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/8 pt-2">
                          <span className="truncate text-[10.5px] text-[#8d92a6]">{t.feature}</span>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCopyTaskPrompt(t);
                              }}
                              title="Salin prompt untuk agen coding"
                              className="rounded-lg p-1 text-[#8d92a6] transition hover:bg-white/10 hover:text-white"
                            >
                              {copiedId === t.id ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateTaskStatus(t.id, nextQuickStatus(t.status));
                              }}
                              title="Ubah status cepat"
                              className="rounded-lg border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-[#cfd4e6] transition hover:border-[var(--accent-border)] hover:text-white"
                            >
                              {t.status === "belum mulai"
                                ? "Mulai"
                                : t.status === "dikerjakan"
                                  ? "Selesai"
                                  : t.status === "selesai"
                                    ? "Ulang"
                                    : "Lanjut"}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Dense Engineering List View */
        <div className="glass-panel overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-white/10 bg-white/[0.03] font-mono text-[10.5px] uppercase text-[#8d92a6]">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Task &amp; Fitur</th>
                  <th className="px-4 py-3">Milestone / Layer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredTasks.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => setSelectedTaskId(t.id)}
                    className="cursor-pointer transition hover:bg-white/[0.03]"
                  >
                    <td className="whitespace-nowrap px-4 py-3 align-top">
                      <span className="font-mono text-xs font-semibold text-[var(--accent)]">{t.id}</span>
                      <span className="mt-1 block font-mono text-[10px] text-[#6e7285]">{t.size}</span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <strong className="text-white">{t.title}</strong>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#8d92a6]">
                        <span>{t.feature}</span>
                        {t.depends_on.length > 0 && (
                          <span className="font-mono text-[10.5px] text-[#6e7285]">
                            · dep: {t.depends_on.join(", ")}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top font-mono text-[11px]">
                      <span className="block text-[#cfd4e6]">{t.milestone_ref}</span>
                      <span className={LAYER_STYLE[t.layer] || "text-[#a5a8b8]"}>{t.layer}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top" onClick={(e) => e.stopPropagation()}>
                      <select
                        aria-label={`Status ${t.id}`}
                        value={t.status}
                        onChange={(e) => onUpdateTaskStatus(t.id, e.target.value as TaskStatus)}
                        className="rounded-lg border border-white/12 bg-[#121420] px-2 py-1 text-[11px] text-white outline-none"
                      >
                        <option value="belum mulai">Belum Mulai</option>
                        <option value="dikerjakan">Dikerjakan</option>
                        <option value="selesai">Selesai</option>
                        <option value="terkendala">Terkendala</option>
                        <option value="gagal">Gagal</option>
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right align-top" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => void handleCopyTaskPrompt(t)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] text-[#cfd4e6] transition hover:bg-white/12 hover:text-white"
                      >
                        {copiedId === t.id ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedId === t.id ? "Tersalin" : "Salin Prompt"}</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredTasks.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-[#6e7285]">
                      Tidak ada task yang cocok dengan filter saat ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Task Detail & Copyable Agent Prompt Side Drawer */}
      {selectedTask && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={() => setSelectedTaskId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Detail Task ${selectedTask.id}`}
            className="glass-strong flex h-full w-[min(520px,95vw)] flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-white/10 p-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
                    {selectedTask.id}
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                    {selectedTask.milestone_ref} · {selectedTask.layer} · {selectedTask.size}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${
                      PRIORITY_STYLE[selectedTask.priority]
                    }`}
                  >
                    {selectedTask.priority}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-semibold text-white">{selectedTask.title}</h3>
                <p className="mt-0.5 text-xs text-[#8d92a6]">Fitur: {selectedTask.feature}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTaskId(null)}
                className="rounded-lg p-1.5 text-[#a5a8b8] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              {/* Live Status Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                <span className="font-mono text-[10.5px] uppercase text-[#8d92a6]">Status Task</span>
                <div className="flex flex-wrap gap-1">
                  {(["belum mulai", "dikerjakan", "selesai", "terkendala"] as TaskStatus[]).map((st) => {
                    const active = selectedTask.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdateTaskStatus(selectedTask.id, st)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] transition ${
                          active
                            ? STATUS_META[st].badge
                            : "border-white/8 bg-transparent text-[#8d92a6] hover:bg-white/[0.06] hover:text-white"
                        }`}
                      >
                        {STATUS_META[st].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedTask.description && (
                <div>
                  <h4 className="mb-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
                    Deskripsi
                  </h4>
                  <p className="leading-relaxed text-[#d6daf0]">{selectedTask.description}</p>
                </div>
              )}

              {/* Dependencies & Requirement Refs */}
              {(selectedTask.depends_on.length > 0 || selectedTask.requirement_refs.length > 0) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {selectedTask.depends_on.length > 0 && (
                    <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                      <span className="font-mono text-[10px] uppercase text-[#8d92a6]">Dependensi</span>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {selectedTask.depends_on.map((dep) => (
                          <button
                            key={dep}
                            type="button"
                            onClick={() => setSelectedTaskId(dep)}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent)] hover:brightness-125"
                          >
                            <GitBranch className="h-3 w-3" />
                            <span>{dep}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedTask.requirement_refs.length > 0 && (
                    <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                      <span className="font-mono text-[10px] uppercase text-[#8d92a6]">Requirement Refs</span>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {selectedTask.requirement_refs.map((ref) => (
                          <span
                            key={ref}
                            className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[11px] text-[#cfd4e6]"
                          >
                            {ref}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Files / Areas */}
              {selectedTask.files_or_areas.length > 0 && (
                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
                    <FileCode2 className="h-3.5 w-3.5 text-[var(--teal)]" />
                    <span>File / Area Kerja</span>
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedTask.files_or_areas.map((f, i) => (
                      <code
                        key={i}
                        className="rounded-lg border border-white/10 bg-black/35 px-2.5 py-1 font-mono text-[11px] text-[#e1e5f5]"
                      >
                        {f}
                      </code>
                    ))}
                  </div>
                </div>
              )}

              {/* Acceptance Criteria */}
              {selectedTask.acceptance_criteria.length > 0 && (
                <div>
                  <h4 className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-emerald-300">
                    Acceptance Criteria
                  </h4>
                  <ul className="space-y-1.5">
                    {selectedTask.acceptance_criteria.map((ac, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2 text-[#cfd4e6]"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{ac}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Verification Command */}
              {selectedTask.verification && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <h4 className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
                      <Terminal className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Perintah Verifikasi</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(selectedTask.verification);
                        triggerCopiedVerify(1600);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-[#a5a8b8] hover:text-white"
                    >
                      {copiedVerify ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedVerify ? "Tersalin" : "Salin"}</span>
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-[11px] text-emerald-200">
                    {selectedTask.verification}
                  </pre>
                </div>
              )}

              {/* Browser Behavior Check (worker.mjs contract) */}
              {selectedTask.behavior && (
                <div className="rounded-xl border border-teal-400/25 bg-teal-500/8 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-mono text-[10.5px] uppercase tracking-wider text-teal-300">
                      Browser Behavior Check (worker.mjs)
                    </h4>
                    {selectedTask.behavior.viewport && (
                      <span className="rounded-md border border-teal-400/25 bg-black/30 px-2 py-0.5 font-mono text-[10px] text-teal-200">
                        {selectedTask.behavior.viewport.width}x{selectedTask.behavior.viewport.height}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-white">
                    URL: <span className="text-teal-200">{selectedTask.behavior.url}</span>
                  </p>
                  {selectedTask.behavior.server?.cmd && (
                    <p className="mt-1 font-mono text-[10.5px] text-[#a5a8b8]">
                      Server: <code className="text-[#d6daf0]">{selectedTask.behavior.server.cmd}</code>
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedTask.behavior.checks.map((chk, idx) => (
                      <span
                        key={idx}
                        className="rounded-md border border-teal-400/25 bg-black/35 px-2 py-0.5 font-mono text-[10.5px] text-teal-200"
                      >
                        {chk.type}
                        {chk.selector ? `(${chk.selector})` : ""}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Copyable Coding Agent Prompt */}
              <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Prompt Siap Eksekusi ({targetAgent || "Agen Coding"})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyTaskPrompt(selectedTask)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#0e0f15] transition hover:bg-[#e3e6f2]"
                  >
                    {copiedId === selectedTask.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === selectedTask.id ? "Prompt Tersalin!" : "Salin Prompt"}</span>
                  </button>
                </div>
                <pre className="max-h-60 overflow-auto rounded-xl border border-white/10 bg-[#0b0d16]/90 p-3 font-mono text-[11px] leading-relaxed text-[#d6daf0]">
                  {selectedPrompt}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
