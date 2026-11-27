"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTransientFlag } from "@/lib/use-transient-flag";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Cpu,
  FolderOpen,
  GitCommitHorizontal,
  Play,
  Plug,
  Radio,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Wrench
} from "lucide-react";
import type {
  MonitorActivityEvent,
  MonitorTaskGateSummary,
  WorkerProcessStatus
} from "@/lib/plan-engine/monitor-helpers";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";
import type { ActivePlanRecord } from "../types";

export interface MonitorTaskRow {
  id: string;
  title: string;
  feature: string;
  milestone_ref: string;
  layer: string;
  priority: string;
  status: string;
  tries: number;
  rawTries?: number;
  gate: unknown;
  gateSummary?: MonitorTaskGateSummary;
  note: string;
  verification: string;
}

export interface MonitorSnapshot {
  source: "worker-ledger" | "connected-plan" | "session-db";
  projectDir: string;
  rev: number;
  calls: number;
  mcpCalls?: number;
  cliCalls?: number;
  callsMode?: "mcp" | "cli" | "idle";
  giliranCount?: number;
  lastFullMark?: string | null;
  consecFails: number;
  lastTask: string | null;
  fingerprint: string;
  fingerprintMismatch: boolean;
  workerProcess?: WorkerProcessStatus;
  kpi: {
    total: number;
    done: number;
    inProgress: number;
    failed: number;
    percent: number;
  };
  activeTask: MonitorTaskRow | null;
  tasks: MonitorTaskRow[];
  activity?: MonitorActivityEvent[];
  history: MonitorActivityEvent[];
  checkedAt: string;
}

interface ResumeApiResult {
  resumePrompt: string;
  actionsApplied: string[];
  serverName: string;
  needsIdeReload: boolean;
  progress: {
    done: number;
    total: number;
    percent: number;
    lastTask: string | null;
    nextTaskId: string | null;
    nextTaskTitle: string | null;
    giliranCount: number;
    pendingGiliranId: string | null;
  };
}

type TaskFilterKey = "all" | "done" | "active" | "issue";

const RULER_TICKS = Array.from({ length: 24 }, (_, idx) => idx);

function statusBadgeClass(status: string, isDay: boolean): string {
  if (isDay) {
    if (status === "selesai") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    if (status === "dikerjakan") return "border-blue-200 bg-blue-50 text-[#1d4ed8]";
    if (status === "gagal") return "border-rose-200 bg-rose-50 text-rose-700";
    if (status === "terkendala") return "border-amber-200 bg-amber-50 text-amber-700";
    return "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]";
  }
  if (status === "selesai") return "border-emerald-400/30 bg-emerald-500/14 text-emerald-300";
  if (status === "dikerjakan") return "border-sky-400/35 bg-sky-500/14 text-sky-300";
  if (status === "gagal") return "border-rose-400/30 bg-rose-500/14 text-rose-300";
  if (status === "terkendala") return "border-amber-400/30 bg-amber-500/14 text-amber-300";
  return "border-white/10 bg-white/[0.04] text-slate-400";
}

function workerPillClass(state: WorkerProcessStatus["state"], isDay: boolean): string {
  if (isDay) {
    if (state === "running") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    if (state === "stale") return "border-amber-200 bg-amber-50 text-amber-700";
    if (state === "standby") return "border-blue-200 bg-blue-50 text-[#1d4ed8]";
    return "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]";
  }
  if (state === "running") return "border-emerald-400/35 bg-emerald-500/15 text-emerald-300";
  if (state === "stale") return "border-amber-400/35 bg-amber-500/15 text-amber-300";
  if (state === "standby") return "border-sky-400/25 bg-sky-500/10 text-sky-200";
  return "border-white/12 bg-white/[0.04] text-slate-400";
}

function activityToneBadgeClass(tone: MonitorActivityEvent["tone"], isDay: boolean): string {
  if (isDay) {
    if (tone === "ok") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    if (tone === "warn") return "border-amber-200 bg-amber-50 text-amber-700";
    if (tone === "error") return "border-rose-200 bg-rose-50 text-rose-700";
    return "border-[#0f172a]/[0.09] bg-[#f1f5f9] text-[#334155]";
  }
  if (tone === "ok") return "border-emerald-400/25 bg-emerald-500/12 text-emerald-300";
  if (tone === "warn") return "border-amber-400/25 bg-amber-500/12 text-amber-300";
  if (tone === "error") return "border-rose-400/25 bg-rose-500/12 text-rose-300";
  return "border-white/12 bg-white/[0.06] text-slate-300";
}

function timelineNodeClass(tone: MonitorActivityEvent["tone"], isDay: boolean): string {
  if (tone === "ok") {
    return isDay
      ? "border-emerald-300 bg-emerald-50 text-emerald-600"
      : "border-emerald-400/40 bg-emerald-500/15 text-emerald-300";
  }
  if (tone === "warn") {
    return isDay
      ? "border-amber-300 bg-amber-50 text-amber-600"
      : "border-amber-400/40 bg-amber-500/15 text-amber-300";
  }
  if (tone === "error") {
    return isDay
      ? "border-rose-300 bg-rose-50 text-rose-600"
      : "border-rose-400/40 bg-rose-500/15 text-rose-300";
  }
  return isDay
    ? "border-blue-200 bg-blue-50 text-[#2563eb]"
    : "border-white/15 bg-white/[0.06] text-slate-300";
}

export const MonitorHubView = memo(function MonitorHubView({
  plan,
  surfaceTone = "night",
  onOpenConnect,
  onOpenTask,
  onLedgerSync,
  onToast
}: {
  plan: ActivePlanRecord;
  surfaceTone?: StudioSurfaceTone;
  onOpenConnect: () => void;
  onOpenTask: (taskId: string) => void;
  onLedgerSync?: (snapshot: MonitorSnapshot) => void;
  onToast?: (msg: string) => void;
}) {
  const isDay = surfaceTone === "day";
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";

  const [dirInput, setDirInput] = useState(plan.connectMeta?.projectDir || "");
  const [autoRefresh, setAutoRefresh] = useState(false); // Opt-in by design
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<MonitorSnapshot | null>(null);
  const [resuming, setResuming] = useState(false);
  const [resumeResult, setResumeResult] = useState<ResumeApiResult | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [copiedResume, triggerCopiedResume] = useTransientFlag(2200);
  const [taskFilter, setTaskFilter] = useState<TaskFilterKey>("all");
  const onLedgerSyncRef = useRef(onLedgerSync);
  onLedgerSyncRef.current = onLedgerSync;
  const fetchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setDirInput(plan.connectMeta?.projectDir || "");
    setResumeResult(null);
    setResumeError(null);
    setTaskFilter("all");
  }, [plan.id, plan.connectMeta?.projectDir]);

  const fetchStatus = useCallback(
    async (forceProbe = false) => {
      fetchAbortRef.current?.abort();
      const ctrl = new AbortController();
      fetchAbortRef.current = ctrl;
      setLoading(true);
      try {
        const res = await fetch("/api/monitor/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            projectDir: dirInput.trim(),
            fallbackTasks: plan.tasks?.tasks || [],
            forceProbe
          })
        });
        const json = await res.json();
        if (ctrl.signal.aborted) return;
        if (json.ok) {
          const snap = json as MonitorSnapshot;
          setData(snap);
          if (snap.source === "worker-ledger") {
            onLedgerSyncRef.current?.(snap);
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      } finally {
        if (fetchAbortRef.current === ctrl) {
          fetchAbortRef.current = null;
          setLoading(false);
        }
      }
    },
    [dirInput, plan.tasks?.tasks]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchStatus(false);
    }, 320);
    return () => {
      clearTimeout(timer);
      fetchAbortRef.current?.abort();
    };
  }, [fetchStatus]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchStatus(false);
    }, 5000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchStatus]);

  const fallbackTasks = plan.tasks?.tasks || [];
  const kpi = useMemo(() => {
    if (data?.kpi) return data.kpi;
    const total = fallbackTasks.length;
    const done = fallbackTasks.filter((t) => t.status === "selesai").length;
    const inProgress = fallbackTasks.filter((t) => t.status === "dikerjakan").length;
    const failed = fallbackTasks.filter(
      (t) => t.status === "gagal" || t.status === "terkendala"
    ).length;
    return {
      total,
      done,
      inProgress,
      failed,
      percent: total > 0 ? Math.round((done / total) * 100) : 0
    };
  }, [data?.kpi, fallbackTasks]);

  const allCompleted = kpi.total > 0 && kpi.done === kpi.total && kpi.failed === 0;
  const workerProc = data?.workerProcess;
  const activityFeed = data?.activity || data?.history || [];
  const giliranCount = data?.giliranCount || 0;
  const callsModeLabel =
    data?.callsMode === "mcp" ? "MCP" : data?.callsMode === "cli" ? "CLI" : "idle";
  const canResume =
    Boolean(dirInput.trim()) &&
    (data?.source === "worker-ledger" || data?.source === "connected-plan") &&
    !allCompleted &&
    kpi.total > 0;

  const isWarningState =
    kpi.failed > 0 || (data?.consecFails || 0) > 0 || workerProc?.state === "stale";
  const isLiveRunning = workerProc?.state === "running" || kpi.inProgress > 0;

  // Semantic Carrowin Agent Core state
  const coreState: "complete" | "warn" | "active" | "standby" = allCompleted
    ? "complete"
    : isWarningState
      ? "warn"
      : isLiveRunning
        ? "active"
        : "standby";

  const coreAmbientStyle = useMemo(() => {
    if (coreState === "complete") {
      return {
        background: isDay
          ? "radial-gradient(circle at 50% 48%, rgba(16,185,129,0.16) 0%, rgba(16,185,129,0.04) 48%, transparent 74%)"
          : "radial-gradient(circle at 50% 48%, rgba(16,185,129,0.22) 0%, rgba(16,185,129,0.06) 46%, transparent 74%)"
      };
    }
    if (coreState === "warn") {
      return {
        background: isDay
          ? "radial-gradient(circle at 50% 48%, rgba(245,158,11,0.18) 0%, rgba(245,158,11,0.05) 48%, transparent 74%)"
          : "radial-gradient(circle at 50% 48%, rgba(245,158,11,0.24) 0%, rgba(245,158,11,0.06) 46%, transparent 74%)"
      };
    }
    if (coreState === "active") {
      return {
        background: isDay
          ? "radial-gradient(circle at 50% 48%, rgba(37,99,235,0.18) 0%, rgba(56,189,248,0.06) 48%, transparent 74%)"
          : "radial-gradient(circle at 50% 48%, rgba(56,189,248,0.22) 0%, rgba(16,185,129,0.07) 48%, transparent 74%)"
      };
    }
    return {
      background: isDay
        ? "radial-gradient(circle at 50% 48%, rgba(37,99,235,0.12) 0%, rgba(148,163,184,0.04) 50%, transparent 74%)"
        : "radial-gradient(circle at 50% 48%, rgba(226,232,240,0.14) 0%, rgba(148,163,184,0.04) 48%, transparent 74%)"
    };
  }, [coreState, isDay]);

  const coreOrbStyle = useMemo(() => {
    if (coreState === "complete") {
      return {
        background:
          "radial-gradient(circle at 32% 26%, #6ee7b7 0%, #10b981 48%, #059669 82%, #047857 100%)",
        boxShadow: isDay
          ? "inset -3px -4px 8px rgba(4,120,87,0.3), inset 2px 2px 6px rgba(255,255,255,0.65), 0 0 26px rgba(16,185,129,0.34)"
          : "inset -3px -4px 8px rgba(4,120,87,0.45), inset 2px 2px 6px rgba(255,255,255,0.55), 0 0 32px rgba(52,211,153,0.40)"
      };
    }
    if (coreState === "warn") {
      return {
        background:
          "radial-gradient(circle at 32% 26%, #fcd34d 0%, #f59e0b 48%, #d97706 82%, #b45309 100%)",
        boxShadow: isDay
          ? "inset -3px -4px 8px rgba(180,83,9,0.3), inset 2px 2px 6px rgba(255,255,255,0.65), 0 0 26px rgba(245,158,11,0.34)"
          : "inset -3px -4px 8px rgba(180,83,9,0.45), inset 2px 2px 6px rgba(255,255,255,0.55), 0 0 32px rgba(251,191,36,0.38)"
      };
    }
    if (coreState === "active") {
      return {
        background:
          "radial-gradient(circle at 32% 26%, #7dd3fc 0%, #2563eb 52%, #1d4ed8 84%, #1e3a8a 100%)",
        boxShadow: isDay
          ? "inset -3px -4px 8px rgba(29,78,216,0.32), inset 2px 2px 6px rgba(255,255,255,0.65), 0 0 26px rgba(37,99,235,0.34)"
          : "inset -3px -4px 8px rgba(29,78,216,0.45), inset 2px 2px 6px rgba(255,255,255,0.55), 0 0 32px rgba(56,189,248,0.42)"
      };
    }
    return isDay
      ? {
          background:
            "radial-gradient(circle at 30% 24%, #93c5fd 0%, #3b82f6 48%, #2563eb 80%, #1d4ed8 100%)",
          boxShadow:
            "inset -3px -4px 8px rgba(29,78,216,0.32), inset 2px 2px 6px rgba(255,255,255,0.7), 0 0 24px rgba(37,99,235,0.30)"
        }
      : {
          background:
            "radial-gradient(circle at 34% 28%, #ffffff 0%, #e2e8f0 38%, #94a3b8 72%, #334155 100%)",
          boxShadow:
            "inset -4px -5px 10px rgba(15,23,42,0.45), inset 3px 3px 8px rgba(255,255,255,0.9), 0 0 26px rgba(226,232,240,0.32)"
        };
  }, [coreState, isDay]);

  const coreHeadline =
    coreState === "complete"
      ? "Seluruh Task Tuntas"
      : coreState === "warn"
        ? kpi.failed > 0
          ? `${kpi.failed} Task Terkendala`
          : "Worker Perlu Disegarkan"
        : coreState === "active"
          ? workerProc?.state === "running"
            ? "Worker MCP Aktif"
            : "Eksekusi Berjalan"
          : data?.source === "connected-plan"
            ? "Terhubung · Menunggu Worker"
            : "Standby · Mode Sesi Studio";

  const coreSubtitle =
    coreState === "complete"
      ? `Semua task selesai · ${data?.lastFullMark ? `penutup ${data.lastFullMark}` : "siap uji"}`
      : data?.activeTask
        ? `${data.activeTask.id} · ${data.activeTask.layer} — ${data.activeTask.title}`
        : workerProc?.detail || "Hubungkan folder proyek di Connect Hub untuk telemetry live.";

  const allTasks = data?.tasks || [];
  const filteredTasks = useMemo(() => {
    if (taskFilter === "all") return allTasks;
    if (taskFilter === "done") return allTasks.filter((t) => t.status === "selesai");
    if (taskFilter === "active") return allTasks.filter((t) => t.status === "dikerjakan");
    return allTasks.filter((t) => t.status === "gagal" || t.status === "terkendala");
  }, [allTasks, taskFilter]);

  const filledTicks = Math.round((kpi.percent / 100) * RULER_TICKS.length);

  async function handleOneClickResume() {
    const targetDir = dirInput.trim();
    if (!targetDir) return;
    setResuming(true);
    setResumeError(null);
    try {
      const res = await fetch("/api/connect/resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectDir: targetDir,
          agentKey: plan.connectMeta?.agentKey || "agy",
          optimizeAntiTimeout: true
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setResumeError(json.error || "Gagal memulihkan & membuat prompt lanjut.");
        return;
      }
      const result = json as ResumeApiResult;
      setResumeResult(result);
      let copied = false;
      try {
        await navigator.clipboard.writeText(result.resumePrompt);
        copied = true;
        triggerCopiedResume(2200);
      } catch {
        // clipboard may require manual copy button
      }
      const nextLbl =
        result.progress.pendingGiliranId || result.progress.nextTaskId || "berikutnya";
      const optNote = result.actionsApplied.length
        ? ` (+${result.actionsApplied.length} optimasi anti-timeout)`
        : "";
      onToast?.(
        copied
          ? `Prompt lanjut (${nextLbl}) tersalin!${optNote} Reload MCP jika putus lalu Ctrl+V di chat IDE.`
          : `Siap dilanjutkan dari ${nextLbl}!${optNote} Klik Salin Prompt di bawah.`
      );
      void fetchStatus(true);
    } catch (err) {
      setResumeError(err instanceof Error ? err.message : String(err));
    } finally {
      setResuming(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Top Mission Control Bar */}
      <div
        className={`${cardCls} flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-3.5 sm:px-4`}
      >
        <div className="flex w-full min-w-0 flex-1 items-center gap-2 sm:w-auto sm:min-w-[270px]">
          <div className="relative flex-1">
            <FolderOpen
              className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                isDay ? "text-[#64748b]" : "text-slate-500"
              }`}
            />
            <input
              type="text"
              value={dirInput}
              onChange={(e) => setDirInput(e.target.value)}
              placeholder="Path folder proyek terhubung (.planforge/state.json)..."
              className={`h-9 w-full rounded-xl border pl-8 pr-3 font-mono text-xs outline-none transition ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#0f172a] placeholder-[#94a3b8] focus:border-[#2563eb] focus:bg-white"
                  : "border-white/10 bg-[#080a0f] text-white placeholder-slate-500 focus:border-white/25"
              }`}
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchStatus(true)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition disabled:opacity-45 ${
              isDay
                ? "border-[#0f172a]/[0.10] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                : "border-white/12 bg-white/[0.06] text-white hover:bg-white/12"
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Muat</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {workerProc && (
            <span
              title={workerProc.detail}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-medium ${workerPillClass(
                workerProc.state,
                isDay
              )}`}
            >
              <Cpu className="h-3 w-3 shrink-0" />
              <span
                className={`h-1.5 w-1.5 rounded-full bg-current ${
                  workerProc.state === "running" ? "animate-pulse" : ""
                }`}
              />
              <span>{workerProc.label}</span>
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-medium ${
              data?.source === "worker-ledger"
                ? isDay
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                : data?.source === "connected-plan"
                  ? isDay
                    ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                    : "border-sky-400/30 bg-sky-500/12 text-sky-300"
                  : isDay
                    ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]"
                    : "border-white/12 bg-white/[0.04] text-slate-400"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {data?.source === "worker-ledger"
              ? `Live Ledger (rev ${data.rev})`
              : data?.source === "connected-plan"
                ? "Terhubung · Menunggu Worker"
                : "Mode Sesi Studio"}
          </span>

          <label
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#334155] hover:bg-white"
                : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.07]"
            }`}
          >
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              style={{ colorScheme: isDay ? "light" : "dark" }}
              className={`h-3.5 w-3.5 ${isDay ? "accent-[#2563eb]" : "accent-emerald-400"}`}
            />
            <span>Auto-refresh (5d)</span>
          </label>

          {data?.source === "session-db" && (
            <button
              type="button"
              onClick={onOpenConnect}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition ${
                isDay
                  ? "bg-[#0f172a] text-white shadow-[0_6px_16px_rgba(15,23,42,0.16)] hover:bg-[#1e293b]"
                  : "bg-white text-[#090b10] shadow-[0_6px_18px_rgba(255,255,255,0.14)] hover:bg-slate-100"
              }`}
            >
              <Plug className="h-3.5 w-3.5" />
              <span>Hubungkan Folder</span>
            </button>
          )}
        </div>
      </div>

      {/* Fingerprint Mismatch Alert */}
      {data?.fingerprintMismatch && (
        <div
          className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs ${
            isDay
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-amber-400/30 bg-amber-500/10 text-amber-200"
          }`}
        >
          <AlertTriangle
            className={`h-4 w-4 shrink-0 ${isDay ? "text-amber-600" : "text-amber-400"}`}
          />
          <span>
            Sidik jari <code>plan.json</code> di disk berbeda dari ledger <code>state.json</code>{" "}
            sebelumnya — worker otomatis menyelaraskan progress pada panggilan berikutnya.
          </span>
        </div>
      )}

      {/* Carrowin Asymmetric 2-Column Mission Control Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT COLUMN (7/12): Auto-Heal Resume + Active Build + Vertical Step Timeline */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* 1-Click Auto-Heal & Resume Autopilot Card */}
          {canResume && (
            <div
              className={`rounded-[22px] border p-4 sm:p-5 ${
                isDay
                  ? "border-emerald-200 bg-emerald-50/75 shadow-[0_6px_20px_rgba(16,185,129,0.06)]"
                  : "border-emerald-400/25 bg-[#0c1412] shadow-[inset_0_1px_0_rgba(52,211,153,0.12),0_14px_34px_rgba(0,0,0,0.42)]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                        isDay
                          ? "border-emerald-300 bg-emerald-100/80 text-emerald-800"
                          : "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      <Wrench className="h-3 w-3" />
                      <span>1-KLIK LANJUT AUTOPILOT</span>
                    </span>
                    <span
                      className={`font-mono text-[11px] ${
                        isDay ? "text-emerald-800" : "text-slate-300"
                      }`}
                    >
                      Progres aman: {kpi.done}/{kpi.total} selesai
                      {data?.activeTask ? ` · Berikutnya ${data.activeTask.id}` : ""}
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      isDay ? "text-[#334155]" : "text-slate-400"
                    }`}
                  >
                    Agen berhenti di tengah task / kena timeout MCP? Klik 1 tombol ini untuk
                    otomatis optimalkan{" "}
                    <code
                      className={`rounded px-1 py-0.5 font-mono text-[11px] ${
                        isDay ? "bg-emerald-900/10 text-emerald-900" : "bg-white/10 text-slate-200"
                      }`}
                    >
                      gates.json
                    </code>{" "}
                    anti-timeout (tanpa hapus progres), segarkan worker, dan salin prompt sambung
                    dari{" "}
                    <strong className={isDay ? "text-[#0f172a]" : "text-white"}>
                      {data?.activeTask?.id || "task berikutnya"}
                    </strong>
                    .
                  </p>
                </div>

                <button
                  type="button"
                  disabled={resuming}
                  onClick={() => void handleOneClickResume()}
                  className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-semibold shadow-sm transition disabled:opacity-50 ${
                    isDay
                      ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                      : "bg-white text-[#090b10] hover:bg-slate-100"
                  }`}
                >
                  {resuming ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : copiedResume ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                  <span>
                    {resuming
                      ? "Memulihkan..."
                      : copiedResume
                        ? "Prompt Lanjut Tersalin!"
                        : `Pulihkan & Lanjut (${data?.activeTask?.id || "Next"})`}
                  </span>
                </button>
              </div>

              {resumeError && (
                <p
                  className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
                    isDay
                      ? "border-rose-200 bg-rose-50 text-rose-700"
                      : "border-rose-400/30 bg-rose-500/12 text-rose-200"
                  }`}
                >
                  {resumeError}
                </p>
              )}

              {resumeResult && (
                <div
                  className={`mt-3.5 space-y-2.5 rounded-xl border p-3.5 text-xs ${
                    isDay
                      ? "border-emerald-200 bg-white"
                      : "border-emerald-400/25 bg-black/45"
                  }`}
                >
                  {resumeResult.actionsApplied.length > 0 && (
                    <ul
                      className={`space-y-1 text-[11.5px] ${
                        isDay ? "text-emerald-800" : "text-emerald-200"
                      }`}
                    >
                      {resumeResult.actionsApplied.map((act) => (
                        <li key={act} className="flex items-start gap-1.5">
                          <CheckCircle2
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              isDay ? "text-emerald-600" : "text-emerald-400"
                            }`}
                          />
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                      isDay ? "text-[#475569]" : "text-slate-300"
                    }`}
                  >
                    <span>
                      <strong className={isDay ? "text-[#0f172a]" : "text-white"}>
                        Langkah di IDE:
                      </strong>{" "}
                      {resumeResult.needsIdeReload
                        ? "1) Klik Refresh/Reconnect MCP (atau Ctrl+Shift+P -> Reload Window)  2) Ctrl+V di chat agen."
                        : "Langsung tekan Ctrl+V di chat agen — MCP aktif & siap lanjut!"}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(resumeResult.resumePrompt);
                        triggerCopiedResume(1800);
                        onToast?.("Prompt Lanjut tersalin ulang!");
                      }}
                      className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 font-mono text-[10.5px] transition ${
                        isDay
                          ? "border-[#0f172a]/[0.12] bg-[#f8fafc] text-[#0f172a] hover:bg-[#f1f5f9]"
                          : "border-white/15 bg-white/[0.06] text-white hover:bg-white/12"
                      }`}
                    >
                      <Copy className="h-3 w-3" />
                      <span>Salin Ulang Prompt</span>
                    </button>
                  </div>
                  <pre
                    className={`max-h-28 overflow-auto whitespace-pre-wrap rounded-lg border p-2.5 font-mono text-[10.5px] ${
                      isDay
                        ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#0f172a]"
                        : "border-white/10 bg-black/55 text-emerald-100"
                    }`}
                  >
                    {resumeResult.resumePrompt}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Active Build Directive Strip */}
          {data?.activeTask && (
            <div className={`${cardCls} relative overflow-hidden rounded-[22px] p-5`}>
              <div
                className={`absolute inset-y-4 left-0 w-[3px] rounded-r-full ${
                  data.activeTask.status === "dikerjakan"
                    ? isDay
                      ? "bg-[#2563eb]"
                      : "bg-emerald-400"
                    : isDay
                      ? "bg-sky-500"
                      : "bg-sky-400"
                }`}
              />
              <div className="flex flex-wrap items-start justify-between gap-3 pl-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] ${
                        data.activeTask.status === "dikerjakan"
                          ? isDay
                            ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                            : "border-emerald-400/30 bg-emerald-500/14 text-emerald-300"
                          : isDay
                            ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#334155]"
                            : "border-sky-400/30 bg-sky-500/12 text-sky-300"
                      }`}
                    >
                      <Activity className="h-3 w-3" />
                      <span>
                        {data.activeTask.status === "dikerjakan"
                          ? "SEDANG DIBANGUN"
                          : "TASK BERIKUTNYA"}
                      </span>
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        isDay ? "text-[#0f172a]" : "text-white"
                      }`}
                    >
                      {data.activeTask.id}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                        isDay
                          ? "bg-[#f1f5f9] text-[#475569]"
                          : "bg-white/[0.06] text-slate-400"
                      }`}
                    >
                      {data.activeTask.milestone_ref} · {data.activeTask.layer}
                    </span>
                  </div>
                  <h3
                    className={`mt-2 text-[15px] font-semibold leading-snug ${
                      isDay ? "text-[#0f172a]" : "text-white"
                    }`}
                  >
                    {data.activeTask.title}
                  </h3>
                  <p className={`mt-0.5 text-xs ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                    Fitur: {data.activeTask.feature}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenTask(data.activeTask!.id)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    isDay
                      ? "border-[#0f172a]/[0.10] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                      : "border-white/14 bg-white/[0.06] text-white hover:bg-white/12"
                  }`}
                >
                  <span>Buka Prompt Task</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {data.activeTask.verification && (
                <div
                  className={`ml-2 mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 font-mono text-[11px] ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-emerald-700"
                      : "border-white/10 bg-[#07090d] text-emerald-200"
                  }`}
                >
                  <Terminal
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isDay ? "text-[#2563eb]" : "text-emerald-400"
                    }`}
                  />
                  <span className="truncate">{data.activeTask.verification}</span>
                </div>
              )}
            </div>
          )}

          {/* Carrowin Vertical Step Execution Timeline (Log Aktivitas Worker) */}
          <section className={`${cardCls} flex flex-1 flex-col rounded-[22px] p-5`}>
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#2563eb]"
                      : "border-white/10 bg-white/[0.04] text-emerald-300"
                  }`}
                >
                  <Clock3 className="h-3.5 w-3.5" />
                </div>
                <div>
                  <h2
                    className={`text-[13px] font-semibold ${
                      isDay ? "text-[#0f172a]" : "text-white"
                    }`}
                  >
                    Log Aktivitas Worker
                  </h2>
                  <p className={`font-mono text-[10px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
                    Timeline eksekusi MCP · mark_done · gerbang GILIRAN · commit SHA
                  </p>
                </div>
              </div>

              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                  isDay
                    ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]"
                    : "border-white/10 bg-white/[0.04] text-slate-400"
                }`}
              >
                {activityFeed.length} log
              </span>
            </div>

            {activityFeed.length === 0 ? (
              <div
                className={`flex flex-1 flex-col justify-between rounded-2xl border border-dashed p-4 ${
                  isDay
                    ? "border-[#0f172a]/[0.12] bg-[#f8fafc]/70"
                    : "border-white/10 bg-white/[0.015]"
                }`}
              >
                <div className="relative space-y-3 pl-6">
                  <div
                    className={`absolute bottom-2 left-[9px] top-2 w-px ${
                      isDay ? "bg-[#cbd5e1]" : "bg-white/10"
                    }`}
                  />
                  {[
                    {
                      step: "1. Agen memanggil worker MCP",
                      meta: "get_next_task -> mengambil task aktif"
                    },
                    {
                      step: "2. Verifikasi & mark_done",
                      meta: "gate hard check + UI verification"
                    },
                    {
                      step: "3. Checkpoint GILIRAN & Commit",
                      meta: "git commit SHA tercatat otomatis di ledger"
                    }
                  ].map((item) => (
                    <div key={item.step} className="relative flex items-start gap-2.5">
                      <span
                        className={`absolute -left-6 top-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border ${
                          isDay
                            ? "border-[#cbd5e1] bg-white text-[#94a3b8]"
                            : "border-white/15 bg-[#0c0e14] text-slate-500"
                        }`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-medium ${
                            isDay ? "text-[#334155]" : "text-slate-300"
                          }`}
                        >
                          {item.step}
                        </p>
                        <p
                          className={`font-mono text-[10.5px] ${
                            isDay ? "text-[#64748b]" : "text-slate-500"
                          }`}
                        >
                          {item.meta}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <p
                  className={`mt-4 border-t pt-3 text-xs leading-relaxed ${
                    isDay
                      ? "border-[#0f172a]/[0.07] text-[#64748b]"
                      : "border-white/[0.07] text-slate-400"
                  }`}
                >
                  Belum ada jejak eksekusi dari <code>worker.mjs</code>. Setelah kamu menjalankan
                  agen lewat MCP di folder proyek, setiap <code>mark_done</code>, gerbang{" "}
                  <code>GILIRAN</code>, dan commit SHA akan tampil live di sini.
                </p>
              </div>
            ) : (
              <div className="relative max-h-[430px] overflow-y-auto pr-1.5">
                <div
                  className={`pointer-events-none absolute bottom-3 left-[11px] top-3 w-px ${
                    isDay ? "bg-[#e2e8f0]" : "bg-white/10"
                  }`}
                />
                <div className="space-y-3">
                  {activityFeed.map((ev) => (
                    <div key={ev.id} className="relative pl-8">
                      <span
                        className={`absolute left-0 top-2.5 flex h-[22px] w-[22px] items-center justify-center rounded-full border ${timelineNodeClass(
                          ev.tone,
                          isDay
                        )}`}
                      >
                        {ev.kind === "giliran" ? (
                          <ShieldCheck className="h-3 w-3" />
                        ) : ev.tone === "ok" ? (
                          <Check className="h-3 w-3" />
                        ) : ev.tone === "warn" || ev.tone === "error" ? (
                          <AlertTriangle className="h-2.5 w-2.5" />
                        ) : (
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        )}
                      </span>

                      <div
                        className={`rounded-2xl border p-3 text-xs transition ${
                          isDay
                            ? "border-[#0f172a]/[0.07] bg-[#f8fafc]/80 hover:bg-white"
                            : "border-white/[0.07] bg-white/[0.025] hover:border-white/12"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${
                              ev.kind === "giliran"
                                ? isDay
                                  ? "text-emerald-700"
                                  : "text-emerald-300"
                                : isDay
                                  ? "text-[#1d4ed8]"
                                  : "text-sky-300"
                            }`}
                          >
                            {ev.kind === "giliran" && (
                              <ShieldCheck
                                className={`h-3 w-3 ${
                                  isDay ? "text-emerald-600" : "text-emerald-400"
                                }`}
                              />
                            )}
                            <span>{ev.title}</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[9.5px] font-medium ${activityToneBadgeClass(
                                ev.tone,
                                isDay
                              )}`}
                            >
                              {ev.badge}
                            </span>
                            {ev.timeLabel && (
                              <span
                                className={`text-[10px] ${
                                  isDay ? "text-[#64748b]" : "text-slate-500"
                                }`}
                              >
                                {ev.timeLabel}
                              </span>
                            )}
                          </div>
                        </div>

                        {ev.detail && (
                          <p
                            className={`mt-1.5 line-clamp-3 text-[11.5px] leading-relaxed ${
                              isDay ? "text-[#334155]" : "text-slate-300"
                            }`}
                          >
                            {ev.detail}
                          </p>
                        )}

                        {ev.commit && (
                          <span
                            className={`mt-2 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
                              isDay
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-emerald-400/20 bg-emerald-500/10 text-emerald-300"
                            }`}
                          >
                            <GitCommitHorizontal className="h-3 w-3" />
                            <span>commit {ev.commit.slice(0, 8)}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (5/12): Carrowin Agent Core Visualizer + 3-KPI Mono Strip + 24-Tick Progress */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Carrowin Agent Core Telemetry Card */}
          <div className={`${cardCls} overflow-hidden rounded-[22px]`}>
            {/* Top Telemetry Header */}
            <div
              className={`flex items-center justify-between border-b px-4 py-3 ${
                isDay ? "border-[#0f172a]/[0.07]" : "border-white/[0.07]"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    coreState === "complete"
                      ? "bg-emerald-500"
                      : coreState === "warn"
                        ? "bg-amber-400"
                        : coreState === "active"
                          ? "animate-pulse bg-sky-400"
                          : isDay
                            ? "bg-[#2563eb]"
                            : "bg-slate-400"
                  }`}
                />
                <span
                  className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${
                    isDay ? "text-[#475569]" : "text-slate-400"
                  }`}
                >
                  AGENT MISSION CORE
                </span>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                  isDay
                    ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#334155]"
                    : "border-white/10 bg-white/[0.04] text-slate-300"
                }`}
              >
                <Radio className="h-2.5 w-2.5" />
                <span>
                  {data?.source === "worker-ledger"
                    ? `REV ${data.rev}`
                    : callsModeLabel.toUpperCase()}
                </span>
              </span>
            </div>

            {/* Center Orbital Core Stage */}
            <div
              className="relative flex flex-col items-center justify-center px-5 pb-6 pt-7 text-center"
              style={coreAmbientStyle}
            >
              <div className="relative flex h-[156px] w-[156px] items-center justify-center">
                {/* Outer Orbital Radar Ring */}
                <div
                  className={`absolute inset-0 rounded-full border ${
                    isLiveRunning ? "pf-orbit-spin" : ""
                  } ${isDay ? "border-[#0f172a]/[0.09]" : "border-white/[0.09]"}`}
                >
                  <span
                    className={`absolute -top-[3px] left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${
                      coreState === "complete"
                        ? "bg-emerald-400"
                        : coreState === "warn"
                          ? "bg-amber-400"
                          : isDay
                            ? "bg-[#2563eb]"
                            : "bg-white/75"
                    }`}
                  />
                </div>

                {/* Middle Orbital Ring */}
                <div
                  className={`absolute inset-[22px] rounded-full border border-dashed ${
                    isLiveRunning ? "pf-orbit-spin-rev" : ""
                  } ${isDay ? "border-[#2563eb]/20" : "border-white/14"}`}
                >
                  <span
                    className={`absolute -bottom-[2.5px] left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${
                      isDay ? "bg-sky-500" : "bg-emerald-300/80"
                    }`}
                  />
                </div>

                {/* Inner Ring */}
                <div
                  className={`absolute inset-[44px] rounded-full border ${
                    isDay ? "border-[#0f172a]/[0.08]" : "border-white/12"
                  }`}
                />

                {/* Central Luminous Core Orb */}
                <div
                  className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full"
                  style={coreOrbStyle}
                >
                  {coreState === "complete" ? (
                    <CheckCircle2 className="h-6 w-6 text-white drop-shadow-sm" />
                  ) : coreState === "warn" ? (
                    <AlertTriangle className="h-5 w-5 text-white drop-shadow-sm" />
                  ) : (
                    <Cpu
                      className={`h-5 w-5 drop-shadow-sm ${
                        coreState === "standby" && !isDay ? "text-[#0f172a]" : "text-white"
                      }`}
                    />
                  )}
                </div>
              </div>

              <h3
                className={`mt-4 text-[15px] font-semibold tracking-[-0.015em] ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
              >
                {coreHeadline}
              </h3>
              <p
                className={`mt-1 max-w-[320px] truncate text-xs ${
                  isDay ? "text-[#64748b]" : "text-slate-400"
                }`}
                title={coreSubtitle}
              >
                {coreSubtitle}
              </p>
            </div>

            {/* Carrowin 3-KPI Hairline Mono Strip */}
            <div
              className={`grid grid-cols-3 divide-x border-t ${
                isDay
                  ? "divide-[#0f172a]/[0.07] border-[#0f172a]/[0.07] bg-[#f8fafc]/65"
                  : "divide-white/[0.07] border-white/[0.07] bg-white/[0.015]"
              }`}
            >
              {/* KPI 1: Worker Calls */}
              <div className="px-3.5 py-3.5">
                <span
                  className={`block font-mono text-[9.5px] uppercase tracking-[0.1em] ${
                    isDay ? "text-[#64748b]" : "text-slate-500"
                  }`}
                >
                  Worker Calls
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <strong
                    className={`font-mono text-lg font-bold ${
                      isDay ? "text-[#0f172a]" : "text-white"
                    }`}
                  >
                    {data?.calls || 0}
                  </strong>
                  <span
                    className={`font-mono text-[10px] ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    {data?.calls ? callsModeLabel : "idle"}
                  </span>
                </div>
                <span
                  className={`mt-1 block truncate font-mono text-[10px] ${
                    isDay ? "text-[#64748b]" : "text-slate-500"
                  }`}
                >
                  last: {data?.lastTask || "-"}
                </span>
              </div>

              {/* KPI 2: Full Gate / Active Queue */}
              <div className="px-3.5 py-3.5">
                <span
                  className={`block font-mono text-[9.5px] uppercase tracking-[0.1em] ${
                    isDay ? "text-[#64748b]" : "text-slate-500"
                  }`}
                >
                  {allCompleted ? "Full Gate" : "Sedang / Antre"}
                </span>
                {allCompleted ? (
                  <>
                    <div className="mt-1 flex items-baseline gap-1">
                      <strong
                        className={`font-mono text-lg font-bold ${
                          isDay ? "text-emerald-700" : "text-emerald-300"
                        }`}
                      >
                        {giliranCount > 0 ? `${giliranCount}x` : "Tuntas"}
                      </strong>
                    </div>
                    <span
                      className={`mt-1 block truncate font-mono text-[10px] ${
                        isDay ? "text-emerald-700/80" : "text-emerald-300/75"
                      }`}
                    >
                      {giliranCount > 0 ? "giliran lulus" : "100% selesai"}
                    </span>
                  </>
                ) : (
                  <>
                    <div className="mt-1 flex items-baseline gap-1">
                      <strong
                        className={`font-mono text-lg font-bold ${
                          isDay ? "text-[#1d4ed8]" : "text-sky-300"
                        }`}
                      >
                        {kpi.inProgress}
                      </strong>
                      <span
                        className={`font-mono text-[10px] ${
                          isDay ? "text-[#64748b]" : "text-slate-400"
                        }`}
                      >
                        aktif
                      </span>
                    </div>
                    <span
                      className={`mt-1 block truncate font-mono text-[10px] ${
                        isDay ? "text-[#64748b]" : "text-slate-500"
                      }`}
                    >
                      {data?.activeTask ? data.activeTask.id : "Menunggu"}
                    </span>
                  </>
                )}
              </div>

              {/* KPI 3: Execution Health */}
              <div className="px-3.5 py-3.5">
                <span
                  className={`block font-mono text-[9.5px] uppercase tracking-[0.1em] ${
                    isDay ? "text-[#64748b]" : "text-slate-500"
                  }`}
                >
                  Kesehatan
                </span>
                <div className="mt-1 flex items-center gap-1.5">
                  {kpi.failed === 0 && (data?.consecFails || 0) === 0 ? (
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        isDay ? "text-emerald-600" : "text-emerald-400"
                      }`}
                    />
                  ) : (
                    <AlertTriangle
                      className={`h-4 w-4 shrink-0 ${
                        isDay ? "text-amber-600" : "text-amber-400"
                      }`}
                    />
                  )}
                  <strong
                    className={`truncate font-mono text-[15px] font-bold ${
                      isDay ? "text-[#0f172a]" : "text-white"
                    }`}
                  >
                    {kpi.failed === 0 ? "Stabil" : `${kpi.failed} kendala`}
                  </strong>
                </div>
                <span
                  className={`mt-1 block truncate font-mono text-[10px] ${
                    isDay ? "text-[#64748b]" : "text-slate-500"
                  }`}
                >
                  gagal beruntun: {data?.consecFails || 0}
                </span>
              </div>
            </div>
          </div>

          {/* Kiln 24-Tick Task Progress Telemetry Card */}
          <div className={`${cardCls} rounded-[22px] p-5`}>
            <div className="flex items-center justify-between gap-2">
              <span
                className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                  isDay ? "text-[#64748b]" : "text-slate-400"
                }`}
              >
                PROGRES TASK
              </span>
              {giliranCount > 0 && (
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                    isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
                  }`}
                >
                  {giliranCount} giliran
                </span>
              )}
            </div>

            <div className="mt-2 flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <strong
                  className={`font-display text-3xl font-bold tracking-[-0.03em] ${
                    isDay ? "text-[#0f172a]" : "text-white"
                  }`}
                >
                  {kpi.percent}%
                </strong>
                <span
                  className={`font-mono text-xs font-semibold ${
                    isDay ? "text-emerald-700" : "text-emerald-300"
                  }`}
                >
                  {kpi.done}/{kpi.total} task
                </span>
              </div>
              <span
                className={`font-mono text-[10.5px] ${
                  isDay ? "text-[#64748b]" : "text-slate-500"
                }`}
              >
                {allCompleted ? "tuntas" : `${Math.max(0, kpi.total - kpi.done)} tersisa`}
              </span>
            </div>

            {/* 24-Tick Kiln Ruler */}
            <div className="mt-3.5 flex h-5 items-end justify-between gap-1" aria-hidden="true">
              {RULER_TICKS.map((idx) => {
                const active = idx < filledTicks;
                const tall = idx % 6 === 0 || idx === RULER_TICKS.length - 1;
                return (
                  <span
                    key={idx}
                    className={`w-[2px] rounded-full transition-colors ${
                      tall ? "h-5" : "h-3"
                    } ${
                      active
                        ? allCompleted
                          ? "bg-emerald-500"
                          : isDay
                            ? "bg-[#2563eb]"
                            : "bg-emerald-400"
                        : isDay
                          ? "bg-[#e2e8f0]"
                          : "bg-white/12"
                    }`}
                  />
                );
              })}
            </div>

            {/* Slim Progress Bar */}
            <div
              className={`mt-2.5 h-1.5 w-full overflow-hidden rounded-full ${
                isDay ? "bg-[#e2e8f0]" : "bg-white/10"
              }`}
            >
              <div
                className={`h-full rounded-full transition-all ${
                  allCompleted
                    ? "bg-emerald-500"
                    : isDay
                      ? "bg-gradient-to-r from-[#2563eb] to-emerald-500"
                      : "bg-gradient-to-r from-sky-400 to-emerald-400"
                }`}
                style={{ width: `${kpi.percent}%` }}
              />
            </div>

            <div
              className={`mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] ${
                isDay ? "text-[#64748b]" : "text-slate-400"
              }`}
            >
              <span>{kpi.done} selesai</span>
              <span>{kpi.inProgress} dikerjakan</span>
              <span className={kpi.failed > 0 ? (isDay ? "text-amber-700" : "text-amber-300") : ""}>
                {kpi.failed} kendala
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Full-Width Dual-Theme Ledger Eksekusi Task Table */}
      <section className={`${cardCls} overflow-hidden rounded-[22px]`}>
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5 ${
            isDay ? "border-[#0f172a]/[0.07]" : "border-white/[0.08]"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              className={`text-[13.5px] font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}
            >
              Ledger Eksekusi Task
            </h2>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#475569]"
                  : "border-white/10 bg-white/[0.04] text-slate-400"
              }`}
            >
              {filteredTasks.length}/{allTasks.length} task
            </span>
            {data?.source === "worker-ledger" && (
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                  isDay
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
                }`}
              >
                Tersinkron ke Plan Studio
              </span>
            )}
          </div>

          {/* Quick Status Filter Pills */}
          {allTasks.length > 0 && (
            <div
              className={`inline-flex items-center gap-1 rounded-full border p-0.5 ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                  : "border-white/10 bg-white/[0.03]"
              }`}
            >
              {(
                [
                  { id: "all", label: "Semua", count: allTasks.length },
                  { id: "done", label: "Selesai", count: kpi.done },
                  { id: "active", label: "Aktif", count: kpi.inProgress },
                  { id: "issue", label: "Kendala", count: kpi.failed }
                ] as Array<{ id: TaskFilterKey; label: string; count: number }>
              ).map((tab) => {
                const active = taskFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTaskFilter(tab.id)}
                    className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-medium transition ${
                      active
                        ? isDay
                          ? "bg-[#0f172a] text-white"
                          : "bg-white text-[#090b10]"
                        : isDay
                          ? "text-[#475569] hover:text-[#0f172a]"
                          : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead
              className={`border-b font-mono text-[10px] uppercase tracking-[0.08em] ${
                isDay
                  ? "border-[#0f172a]/[0.07] bg-[#f8fafc] text-[#64748b]"
                  : "border-white/[0.07] bg-white/[0.02] text-slate-400"
              }`}
            >
              <tr>
                <th className="px-5 py-2.5 font-medium">Task</th>
                <th className="px-4 py-2.5 font-medium">Layer</th>
                <th className="px-4 py-2.5 font-medium">Gerbang</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-5 py-2.5 text-right font-medium">Coba</th>
              </tr>
            </thead>
            <tbody
              className={
                isDay ? "divide-y divide-[#0f172a]/[0.06]" : "divide-y divide-white/[0.06]"
              }
            >
              {filteredTasks.map((t) => {
                const gs = t.gateSummary;
                return (
                  <tr
                    key={t.id}
                    onClick={() => onOpenTask(t.id)}
                    className={`group cursor-pointer transition ${
                      isDay ? "hover:bg-[#f8fafc]" : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`shrink-0 font-mono text-[11px] font-semibold ${
                            isDay ? "text-[#1d4ed8]" : "text-sky-300"
                          }`}
                        >
                          {t.id}
                        </span>
                        <span
                          className={`font-medium ${isDay ? "text-[#0f172a]" : "text-slate-100"}`}
                        >
                          {t.title}
                        </span>
                        <ArrowUpRight
                          className={`h-3 w-3 shrink-0 opacity-0 transition group-hover:opacity-100 ${
                            isDay ? "text-[#2563eb]" : "text-slate-400"
                          }`}
                        />
                      </div>
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 font-mono text-[11px] ${
                        isDay ? "text-[#475569]" : "text-slate-400"
                      }`}
                    >
                      {t.layer}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {gs &&
                      (gs.hardTotal > 0 || gs.verifyPass !== null || gs.behaviorPass !== null) ? (
                        <div className="flex items-center gap-1.5 font-mono text-[10px]">
                          {gs.hardTotal > 0 && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-medium ${
                                gs.hardPassed === gs.hardTotal
                                  ? isDay
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-emerald-500/14 text-emerald-300"
                                  : isDay
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-amber-500/14 text-amber-300"
                              }`}
                            >
                              gate {gs.hardPassed}/{gs.hardTotal}
                            </span>
                          )}
                          {gs.behaviorPass === true && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-medium ${
                                isDay
                                  ? "bg-sky-50 text-sky-700"
                                  : "bg-sky-500/14 text-sky-300"
                              }`}
                            >
                              UI OK
                            </span>
                          )}
                        </div>
                      ) : (
                        <span
                          className={`font-mono text-[10.5px] ${
                            isDay ? "text-[#94a3b8]" : "text-slate-600"
                          }`}
                        >
                          -
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${statusBadgeClass(
                          t.status,
                          isDay
                        )}`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-5 py-3 text-right font-mono text-[11px] ${
                        isDay ? "text-[#64748b]" : "text-slate-400"
                      }`}
                    >
                      {t.tries > 0 ? `${t.tries}x` : "-"}
                    </td>
                  </tr>
                );
              })}

              {filteredTasks.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className={`px-5 py-8 text-center text-xs ${
                      isDay ? "text-[#64748b]" : "text-slate-500"
                    }`}
                  >
                    {allTasks.length === 0
                      ? "Belum ada task di sesi ini."
                      : "Tidak ada task yang cocok dengan filter status ini."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
});
