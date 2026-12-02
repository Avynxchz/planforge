"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { useTransientFlag, useTransientValue } from "@/lib/use-transient-flag";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock3,
  Copy,
  FileCode2,
  GitBranch,
  KanbanSquare,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  Trash2,
  X
} from "lucide-react";
import type { PrdDoc, TaskItem, TasksDoc } from "@/lib/plan-engine/schema";
import { buildCopyableTaskPrompt } from "@/lib/plan-engine/studio-helpers";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";
import { StudioMarkdown } from "./StudioMarkdown";

type TaskStatus = TaskItem["status"];

const STATUS_META_DARK: Record<TaskStatus, { label: string; badge: string }> = {
  "belum mulai": {
    label: "Belum Mulai",
    badge: "border-white/14 bg-white/[0.06] text-slate-200"
  },
  dikerjakan: {
    label: "Dikerjakan",
    badge: "border-sky-400/35 bg-sky-500/15 text-sky-200"
  },
  selesai: {
    label: "Selesai",
    badge: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
  },
  terkendala: {
    label: "Terkendala",
    badge: "border-amber-400/35 bg-amber-500/15 text-amber-300"
  },
  gagal: {
    label: "Gagal",
    badge: "border-rose-400/35 bg-rose-500/15 text-rose-300"
  }
};

const STATUS_META_DAY: Record<TaskStatus, { label: string; badge: string }> = {
  "belum mulai": {
    label: "Belum Mulai",
    badge: "border-slate-200 bg-slate-100 text-slate-700"
  },
  dikerjakan: {
    label: "Dikerjakan",
    badge: "border-blue-200 bg-blue-50 text-[#1d4ed8]"
  },
  selesai: {
    label: "Selesai",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700"
  },
  terkendala: {
    label: "Terkendala",
    badge: "border-amber-200 bg-amber-50 text-amber-700"
  },
  gagal: {
    label: "Gagal",
    badge: "border-rose-200 bg-rose-50 text-rose-700"
  }
};

const PRIORITY_STYLE_DARK: Record<TaskItem["priority"], string> = {
  utama: "border-rose-400/30 bg-rose-500/12 text-rose-300",
  penting: "border-amber-400/30 bg-amber-500/12 text-amber-300",
  tambahan: "border-white/12 bg-white/[0.05] text-slate-300"
};

const PRIORITY_STYLE_DAY: Record<TaskItem["priority"], string> = {
  utama: "border-rose-200 bg-rose-50 text-rose-700",
  penting: "border-amber-200 bg-amber-50 text-amber-700",
  tambahan: "border-slate-200 bg-slate-50 text-slate-600"
};

const LAYER_STYLE_DARK: Record<string, string> = {
  scaffold: "text-sky-300",
  ui: "text-violet-300",
  data: "text-teal-300",
  api: "text-indigo-300",
  integration: "text-amber-300",
  test: "text-emerald-300",
  polish: "text-pink-300"
};

const LAYER_STYLE_DAY: Record<string, string> = {
  scaffold: "text-sky-700",
  ui: "text-violet-700",
  data: "text-teal-700",
  api: "text-indigo-700",
  integration: "text-amber-700",
  test: "text-emerald-700",
  polish: "text-pink-700"
};

const KANBAN_COLUMNS: Array<{
  key: string;
  title: string;
  statuses: TaskStatus[];
}> = [
  { key: "todo", title: "Belum Mulai", statuses: ["belum mulai"] },
  { key: "doing", title: "Dikerjakan", statuses: ["dikerjakan"] },
  { key: "done", title: "Selesai", statuses: ["selesai"] },
  { key: "blocked", title: "Terkendala / Gagal", statuses: ["terkendala", "gagal"] }
];

function nextQuickStatus(status: TaskStatus): TaskStatus {
  if (status === "belum mulai") return "dikerjakan";
  if (status === "dikerjakan") return "selesai";
  if (status === "terkendala" || status === "gagal") return "dikerjakan";
  return "belum mulai";
}

/**
 * [C4] Tasks Board & Kiln List View — inspired by uberdesigner kiln-workspace/ferro.
 * Default List mode presents an asymmetric 2-column Kiln workspace (left: crisp hairline task
 * list with circular checkboxes & pills; right: giant percentage readout + 28-tick ruler gauge
 * & real milestone breakdown), plus 1-click Kanban switch and inline Task editing in the drawer.
 */
export const TasksBoardView = memo(function TasksBoardView({
  tasksDoc,
  prd,
  targetAgent,
  surfaceTone = "night",
  initialFocusTaskId,
  ledgerSync,
  onSyncFromDisk,
  onUpdateTaskStatus,
  onSaveTask,
  onToast
}: {
  tasksDoc: TasksDoc;
  prd?: PrdDoc | null;
  targetAgent?: string;
  surfaceTone?: StudioSurfaceTone;
  initialFocusTaskId?: string | null;
  ledgerSync?: { rev: number; projectDir: string; syncedAt?: string; syncing?: boolean } | null;
  onSyncFromDisk?: () => void;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus) => void;
  onSaveTask?: (updatedTask: TaskItem) => void;
  onToast?: (msg: string) => void;
}) {
  const isDay = surfaceTone === "day";

  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [query, setQuery] = useState("");
  const [layerFilter, setLayerFilter] = useState("all");
  const [milestoneFilter, setMilestoneFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState(false);
  const [taskDraft, setTaskDraft] = useState<TaskItem | null>(null);
  const [copiedId, triggerCopiedId] = useTransientValue<string>(1800);
  const [copiedVerify, triggerCopiedVerify] = useTransientFlag(1600);

  useEffect(() => {
    if (initialFocusTaskId) {
      setSelectedTaskId(initialFocusTaskId);
      setEditingTask(false);
    }
  }, [initialFocusTaskId]);

  const tasks = useMemo(() => tasksDoc.tasks || [], [tasksDoc.tasks]);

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

  useEffect(() => {
    setEditingTask(false);
    setTaskDraft(selectedTask);
  }, [selectedTask]);

  const selectedPrompt = useMemo(
    () => (selectedTask ? buildCopyableTaskPrompt(selectedTask, prd, targetAgent) : ""),
    [selectedTask, prd, targetAgent]
  );

  const doneCount = tasks.filter((t) => t.status === "selesai").length;
  const doingCount = tasks.filter((t) => t.status === "dikerjakan").length;
  const blockedCount = tasks.filter(
    (t) => t.status === "terkendala" || t.status === "gagal"
  ).length;
  const todoCount = tasks.length - doneCount - doingCount - blockedCount;
  const pct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  const milestoneProgress = useMemo(() => {
    return uniqueMilestones.map((ms) => {
      const group = tasks.filter((t) => t.milestone_ref === ms);
      const done = group.filter((t) => t.status === "selesai").length;
      return { ms, done, total: group.length };
    });
  }, [tasks, uniqueMilestones]);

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

  function handleCommitTaskEdit() {
    if (!onSaveTask || !taskDraft || !selectedTask) return;
    const cleaned: TaskItem = {
      ...selectedTask,
      ...taskDraft,
      title: taskDraft.title.trim() || selectedTask.title,
      feature: taskDraft.feature.trim() || selectedTask.feature,
      description: taskDraft.description.trim(),
      verification: taskDraft.verification.trim(),
      files_or_areas: taskDraft.files_or_areas.map((f) => f.trim()).filter(Boolean),
      acceptance_criteria: taskDraft.acceptance_criteria.map((c) => c.trim()).filter(Boolean)
    };
    onSaveTask(cleaned);
    setEditingTask(false);
  }

  // Semantic Dual-Theme Surface Tokens (0 heavy backdrop-filter!)
  const cardCls = isDay ? "pf-kiln-card-day text-[#0f172a]" : "pf-kiln-card-night text-white";
  const dividerCls = isDay ? "border-[#0f172a]/[0.075]" : "border-white/[0.075]";
  const divideYCls = isDay ? "divide-[#0f172a]/[0.07]" : "divide-white/[0.07]";
  const headingCls = isDay ? "text-[#0f172a]" : "text-white";
  const mutedCls = isDay ? "text-[#475569]" : "text-slate-400";
  const subtleCls = isDay ? "text-[#64748b]" : "text-slate-500";
  const priorityMap = isDay ? PRIORITY_STYLE_DAY : PRIORITY_STYLE_DARK;
  const layerMap = isDay ? LAYER_STYLE_DAY : LAYER_STYLE_DARK;
  const statusMap = isDay ? STATUS_META_DAY : STATUS_META_DARK;

  const inputCls = isDay
    ? "h-8.5 rounded-full border border-slate-200 bg-slate-50/90 text-xs text-[#0f172a] placeholder-slate-400 outline-none transition focus:border-[#2563eb] focus:bg-white"
    : "h-8.5 rounded-full border border-white/12 bg-white/[0.04] text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-white/30 focus:bg-white/[0.07]";
  const selectCls = isDay
    ? "h-8.5 rounded-full border border-slate-200 bg-white px-3 font-mono text-[11px] text-[#334155] outline-none transition hover:border-slate-300"
    : "h-8.5 rounded-full border border-white/12 bg-[#11131b] px-3 font-mono text-[11px] text-slate-200 outline-none transition hover:border-white/25";
  const editFieldCls = isDay
    ? "w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-[#0f172a] placeholder-slate-400 outline-none focus:border-[#2563eb] focus:bg-white"
    : "w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-white/35 focus:bg-white/[0.07]";

  const totalTicks = 28;
  const filledTicks = Math.round((pct / 100) * totalTicks);
  const pointerLeftPct = Math.max(2, Math.min(98, pct));

  return (
    <div className="space-y-4">
      {/* Compact Hairline Toolbar: List / Kanban Switch + Search + Filters + Sync Disk */}
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-[20px] px-4 py-3 ${cardCls}`}>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex rounded-full border p-0.5 ${
              isDay ? "border-slate-200 bg-slate-100/90" : "border-white/12 bg-white/[0.04]"
            }`}
          >
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition ${
                viewMode === "list"
                  ? isDay
                    ? "bg-white font-semibold text-[#0f172a] shadow-xs"
                    : "bg-white font-semibold text-[#090b10]"
                  : mutedCls
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition ${
                viewMode === "kanban"
                  ? isDay
                    ? "bg-white font-semibold text-[#0f172a] shadow-xs"
                    : "bg-white font-semibold text-[#090b10]"
                  : mutedCls
              }`}
            >
              <KanbanSquare className="h-3.5 w-3.5" />
              <span>Kanban</span>
            </button>
          </div>

          <div className="relative min-w-0 flex-1 sm:flex-none">
            <Search
              className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${subtleCls}`}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari T-xxx, judul, atau file..."
              className={`w-full pl-8.5 pr-3 sm:w-56 ${inputCls}`}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter milestone"
            value={milestoneFilter}
            onChange={(e) => setMilestoneFilter(e.target.value)}
            className={selectCls}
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
            className={selectCls}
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
            className={selectCls}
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
              className={`inline-flex h-8.5 items-center gap-1.5 rounded-full border px-3 font-mono text-[11px] font-medium transition disabled:opacity-50 ${
                isDay
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : "border-emerald-400/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              }`}
            >
              <RefreshCw className={`h-3 w-3 ${ledgerSync?.syncing ? "animate-spin" : ""}`} />
              <span>{ledgerSync && ledgerSync.rev > 0 ? `Ledger rev ${ledgerSync.rev}` : "Sync Disk"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode 1 (Default): Kiln Asymmetric 2-Column List + Giant Progress Tick-Ruler */}
      {viewMode === "list" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left 8 cols: Kiln Minimalist Task List */}
          <section className={`overflow-hidden rounded-[22px] lg:col-span-8 ${cardCls}`}>
            <div className={`flex items-center justify-between border-b px-6 py-4 ${dividerCls}`}>
              <div>
                <h3 className={`text-[13.5px] font-semibold ${headingCls}`}>Daftar Task Eksekusi</h3>
                <p className={`mt-0.5 text-[11.5px] ${subtleCls}`}>
                  {filteredTasks.length} tampil dari {tasks.length} task · klik baris untuk inspeksi &amp; edit detail
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] tabular-nums ${
                  isDay
                    ? "border-slate-200 bg-slate-50 text-[#475569]"
                    : "border-white/12 bg-white/[0.04] text-slate-300"
                }`}
              >
                {doneCount}/{tasks.length} selesai
              </span>
            </div>

            {filteredTasks.length === 0 ? (
              <div className={`px-6 py-12 text-center text-xs ${subtleCls}`}>
                Tidak ada task yang cocok dengan filter saat ini.
              </div>
            ) : (
              <div className={`divide-y ${divideYCls}`} role="list" aria-label="Daftar task proyek">
                {filteredTasks.map((t) => {
                  const isDone = t.status === "selesai";
                  const isDoing = t.status === "dikerjakan";
                  const isBlocked = t.status === "terkendala" || t.status === "gagal";

                  return (
                    <div
                      key={t.id}
                      role="listitem"
                      onClick={() => setSelectedTaskId(t.id)}
                      className={`group flex cursor-pointer items-center gap-3.5 px-6 py-3.5 transition ${
                        isDay ? "hover:bg-slate-50/90" : "hover:bg-white/[0.028]"
                      }`}
                    >
                      {/* Kiln Circular Tactile Status Checkbox */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTaskStatus(t.id, isDone ? "belum mulai" : "selesai");
                        }}
                        title={isDone ? "Tandai belum selesai" : "Tandai selesai"}
                        aria-label={`Ubah status selesai ${t.id}`}
                        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border transition ${
                          isDone
                            ? "border-emerald-500 bg-emerald-500 text-white"
                            : isDoing
                              ? isDay
                                ? "border-[#2563eb] bg-blue-50 text-[#2563eb]"
                                : "border-white bg-white/15 text-white"
                              : isBlocked
                                ? "border-amber-400 bg-amber-500/15 text-amber-400"
                                : isDay
                                  ? "border-slate-300 hover:border-[#2563eb]"
                                  : "border-white/25 hover:border-white/60"
                        }`}
                      >
                        {isDone ? (
                          <Check className="h-3 w-3 stroke-[2.6]" />
                        ) : isDoing ? (
                          <span className="h-2 w-2 rounded-full bg-current" />
                        ) : isBlocked ? (
                          <AlertCircle className="h-3 w-3" />
                        ) : null}
                      </button>

                      {/* Main Task Identity */}
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                              isDay ? "text-[#2563eb]" : "text-slate-300"
                            }`}
                          >
                            {t.id}
                          </span>
                          <strong
                            className={`min-w-0 truncate text-[13px] font-medium ${
                              isDone ? `line-through ${subtleCls}` : headingCls
                            }`}
                          >
                            {t.title}
                          </strong>
                        </div>
                        <div className={`mt-0.5 flex flex-wrap items-center gap-2 text-[11px] ${subtleCls}`}>
                          <span className="truncate">{t.feature}</span>
                          {t.depends_on.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 font-mono text-[10px]">
                              <GitBranch className="h-2.5 w-2.5" />
                              {t.depends_on.join(", ")}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Tag Pills (Layer + Milestone + Priority) */}
                      <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                            isDay
                              ? "border-slate-200 bg-slate-50"
                              : "border-white/10 bg-white/[0.04]"
                          } ${layerMap[t.layer] || mutedCls}`}
                        >
                          {t.layer}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                            isDay
                              ? "border-slate-200 bg-slate-50 text-[#475569]"
                              : "border-white/10 bg-white/[0.04] text-slate-300"
                          }`}
                        >
                          {t.milestone_ref}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase ${
                            priorityMap[t.priority]
                          }`}
                        >
                          {t.priority}
                        </span>
                      </div>

                      {/* Right Actions: Status Select + Copy Prompt */}
                      <div
                        className="flex shrink-0 items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="relative hidden shrink-0 xl:inline-flex">
                          <select
                            aria-label={`Status ${t.id}`}
                            value={t.status}
                            onChange={(e) => onUpdateTaskStatus(t.id, e.target.value as TaskStatus)}
                            className={`h-7 appearance-none rounded-full border pl-2.5 pr-6 text-[11px] outline-none ${
                              isDay
                                ? "border-slate-200 bg-white text-[#334155] hover:border-slate-300"
                                : "border-white/12 bg-[#11131b] text-slate-200 hover:border-white/25"
                            }`}
                          >
                            <option value="belum mulai">Belum Mulai</option>
                            <option value="dikerjakan">Dikerjakan</option>
                            <option value="selesai">Selesai</option>
                            <option value="terkendala">Terkendala</option>
                            <option value="gagal">Gagal</option>
                          </select>
                          <ChevronDown
                            className={`pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 ${subtleCls}`}
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleCopyTaskPrompt(t)}
                          title={`Salin prompt ${t.id}`}
                          aria-label={`Salin prompt ${t.id}`}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition ${
                            isDay
                              ? "border-slate-200 bg-white text-[#475569] hover:border-slate-300 hover:text-[#0f172a]"
                              : "border-white/12 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white"
                          }`}
                        >
                          {copiedId === t.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right 4 cols: Kiln Sprint Progress Card with Giant % + 28-Tick Ruler Gauge */}
          <aside className="space-y-4 lg:col-span-4">
            <section className={`rounded-[22px] p-6 ${cardCls}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className={`block font-mono text-[10.5px] uppercase tracking-[0.14em] ${subtleCls}`}>
                    Progres Eksekusi
                  </span>
                  <span className={`mt-0.5 block text-xs ${mutedCls}`}>
                    {doneCount} dari {tasks.length} task selesai
                  </span>
                </div>
                {pct === 100 && tasks.length > 0 && (
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      isDay
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                    }`}
                  >
                    TUNTAS
                  </span>
                )}
              </div>

              {/* Giant Kiln Percentage Display */}
              <div
                className={`font-display mt-4 text-[52px] font-bold leading-none tabular-nums tracking-[-0.045em] ${headingCls}`}
              >
                {pct}%
              </div>

              {/* Signature Kiln 28-Tick Ruler Gauge with Triangular Pointer */}
              <div className="mt-5">
                <div
                  className="flex items-end justify-between gap-[3px]"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Progres task ${pct}%`}
                >
                  {Array.from({ length: totalTicks }).map((_, idx) => {
                    const filled = idx < filledTicks;
                    const isMajor = idx % 7 === 0 || idx === totalTicks - 1;
                    return (
                      <span
                        key={idx}
                        className={`w-[2px] rounded-full transition-colors ${
                          isMajor ? "h-4" : "h-2.5"
                        } ${
                          filled
                            ? pct === 100
                              ? isDay
                                ? "bg-emerald-600"
                                : "bg-[#b9f5df]"
                              : isDay
                                ? "bg-[#2563eb]"
                                : "bg-white"
                            : isDay
                              ? "bg-slate-200"
                              : "bg-white/15"
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Sliding Pointer Triangle ▲ */}
                <div className="relative mt-1 h-2.5 w-full" aria-hidden="true">
                  <span
                    className={`absolute top-0 -translate-x-1/2 text-[9px] leading-none transition-[left] duration-300 ${
                      isDay ? "text-[#2563eb]" : "text-white"
                    }`}
                    style={{ left: `${pointerLeftPct}%` }}
                  >
                    ▲
                  </span>
                </div>

                <div className={`mt-1 flex items-center justify-between font-mono text-[10px] ${subtleCls}`}>
                  <span>Start</span>
                  <span>Release</span>
                </div>
              </div>

              {/* Kiln Hairline Key-Value Status Breakdown */}
              <div className={`mt-5 divide-y border-t text-xs ${dividerCls} ${divideYCls}`}>
                <div className="flex items-center justify-between py-2.5">
                  <span className={mutedCls}>Belum Mulai</span>
                  <strong className={`font-mono tabular-nums ${headingCls}`}>{todoCount} task</strong>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className={mutedCls}>Dikerjakan</span>
                  <strong
                    className={`font-mono tabular-nums ${
                      isDay ? "text-[#2563eb]" : "text-sky-300"
                    }`}
                  >
                    {doingCount} task
                  </strong>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className={mutedCls}>Selesai</span>
                  <strong
                    className={`font-mono tabular-nums ${
                      isDay ? "text-emerald-700" : "text-emerald-300"
                    }`}
                  >
                    {doneCount} task
                  </strong>
                </div>
                {blockedCount > 0 && (
                  <div className="flex items-center justify-between py-2.5">
                    <span className={mutedCls}>Terkendala / Gagal</span>
                    <strong
                      className={`font-mono tabular-nums ${
                        isDay ? "text-amber-700" : "text-amber-300"
                      }`}
                    >
                      {blockedCount} task
                    </strong>
                  </div>
                )}
              </div>
            </section>

            {/* Real Per-Milestone Breakdown Card */}
            {milestoneProgress.length > 0 && (
              <section className={`overflow-hidden rounded-[22px] ${cardCls}`}>
                <div className={`flex items-center justify-between border-b px-5 py-3.5 ${dividerCls}`}>
                  <span className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] ${subtleCls}`}>
                    Per Milestone
                  </span>
                  <span className={`font-mono text-[10.5px] ${subtleCls}`}>
                    {milestoneProgress.length} tahap
                  </span>
                </div>
                <div className={`divide-y ${divideYCls}`}>
                  {milestoneProgress.map((mp) => {
                    const mpPct = mp.total > 0 ? Math.round((mp.done / mp.total) * 100) : 0;
                    const activeMs = milestoneFilter === mp.ms;
                    return (
                      <button
                        key={mp.ms}
                        type="button"
                        onClick={() => setMilestoneFilter(activeMs ? "all" : mp.ms)}
                        className={`flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-xs transition ${
                          activeMs
                            ? isDay
                              ? "bg-blue-50/90"
                              : "bg-white/[0.08]"
                            : isDay
                              ? "hover:bg-slate-50"
                              : "hover:bg-white/[0.03]"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`font-mono text-[11.5px] font-semibold ${headingCls}`}>
                              {mp.ms}
                            </span>
                            <span className={`font-mono text-[10.5px] tabular-nums ${subtleCls}`}>
                              {mp.done}/{mp.total}
                            </span>
                          </div>
                          <div
                            className={`mt-1.5 h-1 w-full overflow-hidden rounded-full ${
                              isDay ? "bg-slate-200/80" : "bg-white/10"
                            }`}
                          >
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                mpPct === 100
                                  ? "bg-emerald-500"
                                  : isDay
                                    ? "bg-[#2563eb]"
                                    : "bg-white"
                              }`}
                              style={{ width: `${mpPct}%` }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </aside>
        </div>
      ) : (
        /* Mode 2: Dual-Theme Polished Kanban Board (4 Columns) */
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
          {KANBAN_COLUMNS.map((col) => {
            const colTasks = filteredTasks.filter((t) => col.statuses.includes(t.status));
            return (
              <div
                key={col.key}
                className={`flex min-h-[340px] flex-col rounded-[20px] p-3.5 ${cardCls}`}
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    {col.key === "done" ? (
                      <CheckCircle2
                        className={`h-3.5 w-3.5 ${isDay ? "text-emerald-600" : "text-emerald-400"}`}
                      />
                    ) : col.key === "doing" ? (
                      <Clock3 className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />
                    ) : col.key === "blocked" ? (
                      <AlertCircle
                        className={`h-3.5 w-3.5 ${isDay ? "text-amber-600" : "text-amber-400"}`}
                      />
                    ) : (
                      <Circle className={`h-3.5 w-3.5 ${subtleCls}`} />
                    )}
                    <h3 className={`text-xs font-semibold ${headingCls}`}>{col.title}</h3>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] tabular-nums ${
                      isDay ? "bg-slate-100 text-[#475569]" : "bg-white/[0.07] text-slate-300"
                    }`}
                  >
                    {colTasks.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5">
                  {colTasks.length === 0 ? (
                    <div
                      className={`rounded-xl border border-dashed px-3 py-6 text-center text-[11px] ${
                        isDay
                          ? "border-slate-200 text-slate-400"
                          : "border-white/10 text-slate-500"
                      }`}
                    >
                      Belum ada task di kolom ini
                    </div>
                  ) : (
                    colTasks.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => setSelectedTaskId(t.id)}
                        className={`group cursor-pointer rounded-2xl border p-3.5 transition ${
                          isDay
                            ? "border-slate-200/90 bg-slate-50/70 hover:border-[#2563eb]/45 hover:bg-white"
                            : "border-white/[0.08] bg-white/[0.025] hover:border-white/25 hover:bg-white/[0.05]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`font-mono text-[11px] font-semibold ${
                              isDay ? "text-[#2563eb]" : "text-slate-200"
                            }`}
                          >
                            {t.id}
                          </span>
                          <div className="flex items-center gap-1">
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                isDay
                                  ? "bg-slate-200/70 text-[#475569]"
                                  : "bg-white/[0.06] text-slate-400"
                              }`}
                            >
                              {t.size}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase ${
                                priorityMap[t.priority]
                              }`}
                            >
                              {t.priority}
                            </span>
                          </div>
                        </div>

                        <h4 className={`mt-1.5 text-xs font-semibold leading-snug ${headingCls}`}>
                          {t.title}
                        </h4>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                          <span
                            className={`rounded-md px-1.5 py-0.5 ${
                              isDay
                                ? "bg-slate-200/60 text-[#475569]"
                                : "bg-white/[0.05] text-slate-400"
                            }`}
                          >
                            {t.milestone_ref}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 ${
                              isDay ? "bg-slate-200/60" : "bg-white/[0.05]"
                            } ${layerMap[t.layer] || mutedCls}`}
                          >
                            {t.layer}
                          </span>
                          {t.depends_on.length > 0 && (
                            <span className={`inline-flex items-center gap-0.5 ${subtleCls}`}>
                              <GitBranch className="h-2.5 w-2.5" />
                              {t.depends_on.length}
                            </span>
                          )}
                        </div>

                        <div
                          className={`mt-2.5 flex items-center justify-between gap-2 border-t pt-2 ${dividerCls}`}
                        >
                          <span className={`truncate text-[10.5px] ${subtleCls}`}>{t.feature}</span>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCopyTaskPrompt(t);
                              }}
                              title="Salin prompt untuk agen coding"
                              className={`rounded-lg p-1 transition ${
                                isDay
                                  ? "text-slate-500 hover:bg-slate-200/80 hover:text-[#0f172a]"
                                  : "text-slate-400 hover:bg-white/10 hover:text-white"
                              }`}
                            >
                              {copiedId === t.id ? (
                                <Check className="h-3 w-3 text-emerald-500" />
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
                              className={`rounded-lg border px-1.5 py-0.5 font-mono text-[10px] transition ${
                                isDay
                                  ? "border-slate-200 bg-white text-[#334155] hover:border-[#2563eb] hover:text-[#2563eb]"
                                  : "border-white/12 bg-white/[0.05] text-slate-200 hover:border-white/30 hover:text-white"
                              }`}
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
      )}

      {/* Task Detail, Inline Edit & Copyable Agent Prompt Side Drawer */}
      {selectedTask && (
        <div
          className={`fixed inset-0 z-50 flex justify-end ${
            isDay ? "bg-[#0b152c]/40" : "bg-black/68"
          }`}
          onClick={() => setSelectedTaskId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Detail Task ${selectedTask.id}`}
            className={`flex h-full w-[min(540px,95vw)] flex-col overflow-hidden border-l shadow-2xl ${
              isDay
                ? "border-slate-200 bg-white text-[#0f172a]"
                : "border-white/12 bg-[#0d1018] text-white"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className={`flex items-start justify-between gap-3 border-b p-5 ${dividerCls}`}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      isDay
                        ? "bg-blue-50 text-[#1d4ed8]"
                        : "bg-white/12 text-white"
                    }`}
                  >
                    {selectedTask.id}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                      isDay
                        ? "border-slate-200 bg-slate-50 text-[#475569]"
                        : "border-white/10 bg-white/[0.05] text-slate-300"
                    }`}
                  >
                    {selectedTask.milestone_ref} · {selectedTask.layer} · {selectedTask.size}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${
                      priorityMap[selectedTask.priority]
                    }`}
                  >
                    {selectedTask.priority}
                  </span>
                </div>
                <h3 className={`font-display mt-2 text-base font-bold ${headingCls}`}>
                  {selectedTask.title}
                </h3>
                <p className={`mt-0.5 text-xs ${subtleCls}`}>Fitur: {selectedTask.feature}</p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {onSaveTask && !editingTask && (
                  <button
                    type="button"
                    onClick={() => {
                      setTaskDraft(selectedTask);
                      setEditingTask(true);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      isDay
                        ? "border-slate-200 bg-white text-[#334155] hover:bg-slate-50 hover:text-[#0f172a]"
                        : "border-white/14 bg-white/[0.06] text-slate-200 hover:bg-white/12 hover:text-white"
                    }`}
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit Task</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedTaskId(null)}
                  aria-label="Tutup detail task"
                  className={`rounded-lg p-1.5 transition ${
                    isDay
                      ? "text-slate-500 hover:bg-slate-100 hover:text-[#0f172a]"
                      : "text-slate-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              {editingTask && taskDraft ? (
                /* Inline Manual Edit Form for Task */
                <div className="space-y-4">
                  <div
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                      isDay
                        ? "border-blue-200 bg-blue-50/90 text-[#0f172a]"
                        : "border-white/15 bg-white/[0.05] text-white"
                    }`}
                  >
                    <span className="text-xs font-medium">Mode Edit Task Manual</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTaskDraft(selectedTask);
                          setEditingTask(false);
                        }}
                        className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                          isDay
                            ? "border-slate-200 bg-white text-[#334155]"
                            : "border-white/15 bg-white/[0.06] text-slate-200"
                        }`}
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleCommitTaskEdit}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold ${
                          isDay
                            ? "bg-[#2563eb] text-white hover:bg-[#1d4ed8]"
                            : "bg-white text-[#090b10] hover:bg-slate-100"
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        <span>Simpan</span>
                      </button>
                    </div>
                  </div>

                  <label className="block">
                    <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                      Judul Task
                    </span>
                    <input
                      type="text"
                      value={taskDraft.title}
                      onChange={(e) => setTaskDraft({ ...taskDraft, title: e.target.value })}
                      className={editFieldCls}
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <label className="block">
                      <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                        Prioritas
                      </span>
                      <select
                        value={taskDraft.priority}
                        onChange={(e) =>
                          setTaskDraft({
                            ...taskDraft,
                            priority: e.target.value as TaskItem["priority"]
                          })
                        }
                        className={editFieldCls}
                      >
                        <option value="utama">utama</option>
                        <option value="penting">penting</option>
                        <option value="tambahan">tambahan</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                        Ukuran
                      </span>
                      <select
                        value={taskDraft.size}
                        onChange={(e) =>
                          setTaskDraft({
                            ...taskDraft,
                            size: e.target.value as TaskItem["size"]
                          })
                        }
                        className={editFieldCls}
                      >
                        <option value="S">S</option>
                        <option value="M">M</option>
                        <option value="L">L</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                        Fitur
                      </span>
                      <input
                        type="text"
                        value={taskDraft.feature}
                        onChange={(e) => setTaskDraft({ ...taskDraft, feature: e.target.value })}
                        className={editFieldCls}
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                      Deskripsi
                    </span>
                    <textarea
                      rows={3}
                      value={taskDraft.description}
                      onChange={(e) => setTaskDraft({ ...taskDraft, description: e.target.value })}
                      className={editFieldCls}
                    />
                  </label>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className={`font-mono text-[10px] uppercase ${subtleCls}`}>
                        File / Area Kerja
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTaskDraft({
                            ...taskDraft,
                            files_or_areas: [...taskDraft.files_or_areas, ""]
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] ${
                          isDay ? "border-slate-200 text-[#334155]" : "border-white/14 text-slate-300"
                        }`}
                      >
                        <Plus className="h-3 w-3" />
                        <span>Tambah file</span>
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {taskDraft.files_or_areas.map((f, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={f}
                            onChange={(e) => {
                              const next = [...taskDraft.files_or_areas];
                              next[idx] = e.target.value;
                              setTaskDraft({ ...taskDraft, files_or_areas: next });
                            }}
                            className={`font-mono ${editFieldCls}`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setTaskDraft({
                                ...taskDraft,
                                files_or_areas: taskDraft.files_or_areas.filter((_, i) => i !== idx)
                              })
                            }
                            aria-label="Hapus file"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className={`font-mono text-[10px] uppercase ${subtleCls}`}>
                        Acceptance Criteria
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTaskDraft({
                            ...taskDraft,
                            acceptance_criteria: [...taskDraft.acceptance_criteria, ""]
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] ${
                          isDay ? "border-slate-200 text-[#334155]" : "border-white/14 text-slate-300"
                        }`}
                      >
                        <Plus className="h-3 w-3" />
                        <span>Tambah kriteria</span>
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {taskDraft.acceptance_criteria.map((ac, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={ac}
                            onChange={(e) => {
                              const next = [...taskDraft.acceptance_criteria];
                              next[idx] = e.target.value;
                              setTaskDraft({ ...taskDraft, acceptance_criteria: next });
                            }}
                            className={editFieldCls}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setTaskDraft({
                                ...taskDraft,
                                acceptance_criteria: taskDraft.acceptance_criteria.filter(
                                  (_, i) => i !== idx
                                )
                              })
                            }
                            aria-label="Hapus kriteria"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <label className="block">
                    <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                      Perintah Verifikasi
                    </span>
                    <input
                      type="text"
                      value={taskDraft.verification}
                      onChange={(e) => setTaskDraft({ ...taskDraft, verification: e.target.value })}
                      className={`font-mono ${editFieldCls}`}
                    />
                  </label>

                  <label className="block">
                    <span className={`mb-1 block font-mono text-[10px] uppercase ${subtleCls}`}>
                      Resep Eksekusi Agen (agent_prompt)
                    </span>
                    <textarea
                      rows={5}
                      value={taskDraft.agent_prompt}
                      onChange={(e) => setTaskDraft({ ...taskDraft, agent_prompt: e.target.value })}
                      className={editFieldCls}
                    />
                  </label>
                </div>
              ) : (
                /* Read View — 100% Zero Content Loss */
                <>
                  {/* Live Status Bar */}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                      isDay
                        ? "border-slate-200 bg-slate-50/80"
                        : "border-white/10 bg-white/[0.03]"
                    }`}
                  >
                    <span className={`font-mono text-[10.5px] uppercase ${subtleCls}`}>Status Task</span>
                    <div className="flex flex-wrap gap-1">
                      {(["belum mulai", "dikerjakan", "selesai", "terkendala"] as TaskStatus[]).map((st) => {
                        const active = selectedTask.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onUpdateTaskStatus(selectedTask.id, st)}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                              active
                                ? statusMap[st].badge
                                : isDay
                                  ? "border-transparent text-[#64748b] hover:bg-white hover:text-[#0f172a]"
                                  : "border-transparent text-slate-400 hover:bg-white/[0.06] hover:text-white"
                            }`}
                          >
                            {statusMap[st].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {selectedTask.description && (
                    <div>
                      <h4 className={`mb-1.5 font-mono text-[10.5px] uppercase tracking-wider ${subtleCls}`}>
                        Deskripsi
                      </h4>
                      <StudioMarkdown content={selectedTask.description} isDay={isDay} />
                    </div>
                  )}

                  {selectedTask.agent_prompt?.trim() && (
                    <div
                      className={`rounded-2xl border p-3.5 ${
                        isDay
                          ? "border-indigo-200/80 bg-indigo-50/55"
                          : "border-sky-400/20 bg-sky-500/[0.06]"
                      }`}
                    >
                      <h4
                        className={`mb-2 flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider ${
                          isDay ? "text-[#1d4ed8]" : "text-sky-300"
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Resep Eksekusi Agen (agent_prompt)</span>
                      </h4>
                      <StudioMarkdown content={selectedTask.agent_prompt} isDay={isDay} />
                    </div>
                  )}

                  {/* Dependencies & Requirement Refs */}
                  {(selectedTask.depends_on.length > 0 || selectedTask.requirement_refs.length > 0) && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {selectedTask.depends_on.length > 0 && (
                        <div
                          className={`rounded-xl border p-3 ${
                            isDay ? "border-slate-200 bg-slate-50/70" : "border-white/10 bg-white/[0.025]"
                          }`}
                        >
                          <span className={`font-mono text-[10px] uppercase ${subtleCls}`}>Dependensi</span>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {selectedTask.depends_on.map((dep) => (
                              <button
                                key={dep}
                                type="button"
                                onClick={() => setSelectedTaskId(dep)}
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
                                  isDay
                                    ? "border-blue-200 bg-blue-50 text-[#1d4ed8] hover:bg-blue-100"
                                    : "border-white/16 bg-white/[0.07] text-white hover:bg-white/14"
                                }`}
                              >
                                <GitBranch className="h-3 w-3" />
                                <span>{dep}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {selectedTask.requirement_refs.length > 0 && (
                        <div
                          className={`rounded-xl border p-3 ${
                            isDay ? "border-slate-200 bg-slate-50/70" : "border-white/10 bg-white/[0.025]"
                          }`}
                        >
                          <span className={`font-mono text-[10px] uppercase ${subtleCls}`}>Requirement Refs</span>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {selectedTask.requirement_refs.map((ref) => (
                              <span
                                key={ref}
                                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                                  isDay
                                    ? "border-slate-200 bg-white text-[#334155]"
                                    : "border-white/10 bg-white/[0.05] text-slate-200"
                                }`}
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
                      <h4
                        className={`mb-2 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider ${subtleCls}`}
                      >
                        <FileCode2 className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-slate-300"}`} />
                        <span>File / Area Kerja</span>
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedTask.files_or_areas.map((f, i) => (
                          <code
                            key={i}
                            className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] ${
                              isDay
                                ? "border-slate-200 bg-slate-100/90 text-[#0f172a]"
                                : "border-white/10 bg-black/45 text-slate-200"
                            }`}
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
                      <h4
                        className={`mb-2 font-mono text-[10.5px] uppercase tracking-wider ${
                          isDay ? "text-emerald-700" : "text-emerald-300"
                        }`}
                      >
                        Acceptance Criteria
                      </h4>
                      <ul className="space-y-1.5">
                        {selectedTask.acceptance_criteria.map((ac, i) => (
                          <li
                            key={i}
                            className={`flex items-start gap-2 rounded-xl border px-3 py-2 ${
                              isDay
                                ? "border-slate-200 bg-slate-50/70 text-[#1e293b]"
                                : "border-white/8 bg-white/[0.025] text-slate-200"
                            }`}
                          >
                            <CheckCircle2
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

                  {/* Verification Command */}
                  {selectedTask.verification && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <h4
                          className={`flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider ${subtleCls}`}
                        >
                          <Terminal className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-slate-300"}`} />
                          <span>Perintah Verifikasi</span>
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(selectedTask.verification);
                            triggerCopiedVerify(1600);
                          }}
                          className={`inline-flex items-center gap-1 text-[11px] ${mutedCls} hover:${headingCls}`}
                        >
                          {copiedVerify ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedVerify ? "Tersalin" : "Salin"}</span>
                        </button>
                      </div>
                      <pre
                        className={`overflow-x-auto rounded-xl border p-3 font-mono text-[11px] ${
                          isDay
                            ? "border-slate-200 bg-[#0f172a] text-emerald-300"
                            : "border-white/10 bg-black/55 text-emerald-200"
                        }`}
                      >
                        {selectedTask.verification}
                      </pre>
                    </div>
                  )}

                  {/* Browser Behavior Check (worker.mjs contract) */}
                  {selectedTask.behavior && (
                    <div
                      className={`rounded-xl border p-3.5 ${
                        isDay
                          ? "border-teal-200 bg-teal-50/80 text-teal-950"
                          : "border-teal-400/25 bg-teal-500/[0.08] text-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4
                          className={`font-mono text-[10.5px] uppercase tracking-wider ${
                            isDay ? "text-teal-800" : "text-teal-300"
                          }`}
                        >
                          Browser Behavior Check (worker.mjs)
                        </h4>
                        {selectedTask.behavior.viewport && (
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                              isDay
                                ? "border-teal-200 bg-white text-teal-800"
                                : "border-teal-400/25 bg-black/30 text-teal-200"
                            }`}
                          >
                            {selectedTask.behavior.viewport.width}x{selectedTask.behavior.viewport.height}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 font-mono text-[11px]">
                        URL:{" "}
                        <span className={isDay ? "text-teal-800 font-semibold" : "text-teal-200"}>
                          {selectedTask.behavior.url}
                        </span>
                      </p>
                      {selectedTask.behavior.server?.cmd && (
                        <p className={`mt-1 font-mono text-[10.5px] ${mutedCls}`}>
                          Server: <code>{selectedTask.behavior.server.cmd}</code>
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {selectedTask.behavior.checks.map((chk, idx) => (
                          <span
                            key={idx}
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] ${
                              isDay
                                ? "border-teal-200 bg-white text-teal-800"
                                : "border-teal-400/25 bg-black/35 text-teal-200"
                            }`}
                          >
                            {chk.type}
                            {chk.selector ? `(${chk.selector})` : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Copyable Coding Agent Prompt */}
                  <div
                    className={`rounded-2xl border p-4 ${
                      isDay
                        ? "border-blue-200 bg-blue-50/75"
                        : "border-white/14 bg-white/[0.04]"
                    }`}
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className={`flex items-center gap-1.5 text-xs font-semibold ${headingCls}`}>
                        <Sparkles
                          className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-white"}`}
                        />
                        <span>Prompt Siap Eksekusi ({targetAgent || "Agen Coding"})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyTaskPrompt(selectedTask)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          isDay
                            ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                            : "bg-white text-[#090b10] hover:bg-slate-100"
                        }`}
                      >
                        {copiedId === selectedTask.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedId === selectedTask.id ? "Prompt Tersalin!" : "Salin Prompt"}</span>
                      </button>
                    </div>
                    <pre
                      className={`max-h-60 overflow-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed ${
                        isDay
                          ? "border-slate-200 bg-[#0f172a] text-slate-200"
                          : "border-white/10 bg-[#07090e] text-slate-200"
                      }`}
                    >
                      {selectedPrompt}
                    </pre>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
