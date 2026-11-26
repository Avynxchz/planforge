"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

const STATUS_BADGE: Record<string, string> = {
  selesai: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
  dikerjakan: "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]",
  gagal: "border-rose-400/30 bg-rose-500/15 text-rose-300",
  terkendala: "border-amber-400/30 bg-amber-500/15 text-amber-300",
  "belum mulai": "border-white/10 bg-white/[0.04] text-[#a5a8b8]"
};

const WORKER_PILL_STYLE: Record<WorkerProcessStatus["state"], string> = {
  running: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
  stale: "border-amber-400/35 bg-amber-500/15 text-amber-300",
  standby: "border-sky-400/25 bg-sky-500/10 text-sky-200",
  not_installed: "border-white/12 bg-white/[0.04] text-[#a5a8b8]"
};

const ACTIVITY_TONE_BADGE: Record<MonitorActivityEvent["tone"], string> = {
  ok: "border-emerald-400/25 bg-emerald-500/12 text-emerald-300",
  warn: "border-amber-400/25 bg-amber-500/12 text-amber-300",
  error: "border-rose-400/25 bg-rose-500/12 text-rose-300",
  info: "border-white/12 bg-white/[0.06] text-[#cfd4e6]"
};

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

export function MonitorHubView({
  plan,
  onOpenConnect,
  onOpenTask,
  onLedgerSync,
  onToast
}: {
  plan: ActivePlanRecord;
  onOpenConnect: () => void;
  onOpenTask: (taskId: string) => void;
  onLedgerSync?: (snapshot: MonitorSnapshot) => void;
  onToast?: (msg: string) => void;
}) {
  const [dirInput, setDirInput] = useState(plan.connectMeta?.projectDir || "");
  const [autoRefresh, setAutoRefresh] = useState(false); // Opt-in by design
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<MonitorSnapshot | null>(null);
  const [resuming, setResuming] = useState(false);
  const [resumeResult, setResumeResult] = useState<ResumeApiResult | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [copiedResume, triggerCopiedResume] = useTransientFlag(2200);
  const onLedgerSyncRef = useRef(onLedgerSync);
  onLedgerSyncRef.current = onLedgerSync;

  useEffect(() => {
    setDirInput(plan.connectMeta?.projectDir || "");
    setResumeResult(null);
    setResumeError(null);
  }, [plan.id, plan.connectMeta?.projectDir]);

  const fetchStatus = useCallback(
    async (forceProbe = false) => {
      setLoading(true);
      try {
        const res = await fetch("/api/monitor/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectDir: dirInput.trim(),
            fallbackTasks: plan.tasks?.tasks || [],
            forceProbe
          })
        });
        const json = await res.json();
        if (json.ok) {
          const snap = json as MonitorSnapshot;
          setData(snap);
          if (snap.source === "worker-ledger") {
            onLedgerSyncRef.current?.(snap);
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [dirInput, plan.tasks?.tasks]
  );

  useEffect(() => {
    void fetchStatus(false);
  }, [fetchStatus]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      void fetchStatus(false);
    }, 5000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchStatus]);

  const kpi = data?.kpi || {
    total: plan.tasks?.tasks.length || 0,
    done: (plan.tasks?.tasks || []).filter((t) => t.status === "selesai").length,
    inProgress: (plan.tasks?.tasks || []).filter((t) => t.status === "dikerjakan").length,
    failed: (plan.tasks?.tasks || []).filter((t) => t.status === "gagal" || t.status === "terkendala").length,
    percent: 0
  };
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
      const nextLbl = result.progress.pendingGiliranId || result.progress.nextTaskId || "berikutnya";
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
    <div className="space-y-5">
      {/* Top Control Bar: Folder Path + Manual Refresh + Live Worker Status + Opt-in Auto Refresh */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex w-full min-w-0 flex-1 items-center gap-2 sm:w-auto sm:min-w-[260px]">
          <div className="relative flex-1">
            <FolderOpen className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6e7285]" />
            <input
              type="text"
              value={dirInput}
              onChange={(e) => setDirInput(e.target.value)}
              placeholder="Path folder proyek terhubung (.planforge/state.json)..."
              className="h-9 w-full rounded-xl border border-white/10 bg-black/35 pl-8 pr-3 font-mono text-xs text-white placeholder-[#6e7285] outline-none focus:border-[var(--accent-border)]"
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchStatus(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-3 text-xs text-white transition hover:bg-white/12 disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Muat</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {workerProc && (
            <span
              title={workerProc.detail}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] ${
                WORKER_PILL_STYLE[workerProc.state]
              }`}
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
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] ${
              data?.source === "worker-ledger"
                ? "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                : data?.source === "connected-plan"
                  ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-white/12 bg-white/[0.04] text-[#a5a8b8]"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {data?.source === "worker-ledger"
              ? `Live Ledger (rev ${data.rev})`
              : data?.source === "connected-plan"
                ? "Terhubung · Menunggu Worker"
                : "Mode Sesi Studio"}
          </span>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-[#cfd4e6]">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
            <span>Auto-refresh (5d)</span>
          </label>

          {data?.source === "session-db" && (
            <button
              type="button"
              onClick={onOpenConnect}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
            >
              <Plug className="h-3.5 w-3.5" />
              <span>Hubungkan Folder</span>
            </button>
          )}
        </div>
      </div>

      {data?.fingerprintMismatch && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Sidik jari `plan.json` di disk berbeda dari ledger `state.json` sebelumnya — worker otomatis menyelaraskan progress pada panggilan berikutnya.
          </span>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-4">
          <span className="font-mono text-[10.5px] uppercase text-[#8d92a6]">Progres Task</span>
          <div className="mt-1.5 flex items-baseline justify-between">
            <strong className="font-mono text-2xl font-bold text-white">
              {kpi.done}/{kpi.total}
            </strong>
            <span className="font-mono text-xs text-emerald-300">{kpi.percent}%</span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-emerald-400 transition-all"
              style={{ width: `${kpi.percent}%` }}
            />
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <span className="font-mono text-[10.5px] uppercase text-[#8d92a6]">
            {allCompleted ? "Full Gate (Giliran)" : "Sedang / Antre"}
          </span>
          {allCompleted ? (
            <>
              <div className="mt-1.5 flex items-baseline gap-2">
                <strong className="font-mono text-2xl font-bold text-emerald-300">
                  {giliranCount > 0 ? `${giliranCount}x` : "Tuntas"}
                </strong>
                <span className="text-xs text-emerald-200/80">
                  {giliranCount > 0 ? "giliran lulus" : "100% selesai"}
                </span>
              </div>
              <span className="mt-2 block truncate font-mono text-[11px] text-[#8d92a6]">
                Semua task selesai · {data?.lastFullMark ? `penutup ${data.lastFullMark}` : "siap uji"}
              </span>
            </>
          ) : (
            <>
              <div className="mt-1.5 flex items-baseline gap-2">
                <strong className="font-mono text-2xl font-bold text-[var(--accent)]">
                  {kpi.inProgress}
                </strong>
                <span className="text-xs text-[#a5a8b8]">aktif</span>
              </div>
              <span className="mt-2 block truncate font-mono text-[11px] text-[#6e7285]">
                {data?.activeTask ? `${data.activeTask.id} · ${data.activeTask.layer}` : "Menunggu antrean"}
              </span>
            </>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <span className="font-mono text-[10.5px] uppercase text-[#8d92a6]">Panggilan Worker</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <strong className="font-mono text-2xl font-bold text-white">{data?.calls || 0}</strong>
            <span className="text-xs text-[#a5a8b8]">
              calls {data?.calls ? `(${callsModeLabel})` : ""}
            </span>
          </div>
          <span className="mt-2 block truncate font-mono text-[11px] text-[#6e7285]">
            last: {data?.lastTask || "-"}
            {giliranCount > 0 ? ` · ${giliranCount} giliran` : ""}
          </span>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <span className="font-mono text-[10.5px] uppercase text-[#8d92a6]">Kesehatan Eksekusi</span>
          <div className="mt-1.5 flex items-center gap-2">
            {kpi.failed === 0 && (data?.consecFails || 0) === 0 ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-400" />
            )}
            <strong className="font-mono text-xl font-bold text-white">
              {kpi.failed === 0 ? "Stabil" : `${kpi.failed} kendala`}
            </strong>
          </div>
          <span className="mt-2 block font-mono text-[11px] text-[#6e7285]">
            gagal beruntun: {data?.consecFails || 0}
          </span>
        </div>
      </div>

      {/* 1-Click Auto-Heal & Resume Autopilot Card */}
      {canResume && (
        <div className="glass-panel rounded-2xl border-emerald-400/25 bg-emerald-500/[0.045] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-300">
                  <Wrench className="h-3 w-3" />
                  <span>1-KLIK LANJUT AUTOPILOT</span>
                </span>
                <span className="font-mono text-[11px] text-[#cfd4e6]">
                  Progres aman: {kpi.done}/{kpi.total} selesai
                  {data?.activeTask ? ` · Berikutnya ${data.activeTask.id}` : ""}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[#a5a8b8]">
                Agen berhenti di tengah task / kena timeout MCP? Klik 1 tombol ini untuk otomatis optimalkan{" "}
                <code className="rounded bg-white/10 px-1 py-0.5">gates.json</code> anti-timeout (tanpa hapus progres), segarkan worker, dan salin prompt sambung dari{" "}
                <strong className="text-white">{data?.activeTask?.id || "task berikutnya"}</strong>.
              </p>
            </div>

            <button
              type="button"
              disabled={resuming}
              onClick={() => void handleOneClickResume()}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-white px-4 text-xs font-semibold text-[#0e0f15] shadow-sm transition hover:bg-[#e3e6f2] disabled:opacity-50"
            >
              {resuming ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : copiedResume ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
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
            <p className="mt-3 rounded-xl border border-rose-400/30 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
              {resumeError}
            </p>
          )}

          {resumeResult && (
            <div className="mt-3.5 space-y-2.5 rounded-xl border border-emerald-400/25 bg-black/35 p-3.5 text-xs">
              {resumeResult.actionsApplied.length > 0 && (
                <ul className="space-y-1 text-[11.5px] text-emerald-200">
                  {resumeResult.actionsApplied.map((act) => (
                    <li key={act} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#cfd4e6]">
                <span>
                  <strong className="text-white">Langkah di IDE:</strong>{" "}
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
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 font-mono text-[10.5px] text-white hover:bg-white/12"
                >
                  <Copy className="h-3 w-3" />
                  <span>Salin Ulang Prompt</span>
                </button>
              </div>
              <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded-lg border border-white/10 bg-black/45 p-2.5 font-mono text-[10.5px] text-emerald-100">
                {resumeResult.resumePrompt}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Active Build Card */}
      {data?.activeTask && (
        <div className="glass-panel rounded-2xl border-[var(--accent-border)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--accent)]">
                  <Activity className="h-3 w-3" />
                  {data.activeTask.status === "dikerjakan" ? "SEDANG DIBANGUN" : "TASK BERIKUTNYA"}
                </span>
                <span className="font-mono text-xs text-white">{data.activeTask.id}</span>
                <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-[#a5a8b8]">
                  {data.activeTask.milestone_ref} · {data.activeTask.layer}
                </span>
              </div>
              <h3 className="mt-2 text-base font-semibold text-white">{data.activeTask.title}</h3>
              <p className="mt-0.5 text-xs text-[#a5a8b8]">Fitur: {data.activeTask.feature}</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTask(data.activeTask!.id)}
              className="inline-flex items-center gap-1 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-1.5 text-xs text-white transition hover:bg-white/12"
            >
              <span>Buka Prompt Task</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {data.activeTask.verification && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/35 px-3 py-2 font-mono text-[11px] text-emerald-200">
              <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <span className="truncate">{data.activeTask.verification}</span>
            </div>
          )}
        </div>
      )}

      {/* Ledger Table + Recent Activity Feed */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="glass-panel overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <h3 className="text-xs font-semibold text-white">Ledger Eksekusi Task</h3>
            {data?.source === "worker-ledger" && (
              <span className="font-mono text-[10.5px] text-emerald-300">
                Tersinkron ke Plan Studio
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-white/8 bg-white/[0.025] font-mono text-[10px] uppercase text-[#8d92a6]">
                <tr>
                  <th className="px-4 py-2.5">Task</th>
                  <th className="px-4 py-2.5">Layer</th>
                  <th className="px-4 py-2.5">Gerbang</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Coba</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {(data?.tasks || []).map((t) => {
                  const gs = t.gateSummary;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => onOpenTask(t.id)}
                      className="cursor-pointer transition hover:bg-white/[0.03]"
                    >
                      <td className="px-4 py-2.5">
                        <span className="mr-2 font-mono font-semibold text-[var(--accent)]">{t.id}</span>
                        <span className="text-white">{t.title}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-[#a5a8b8]">
                        {t.layer}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        {gs && (gs.hardTotal > 0 || gs.verifyPass !== null || gs.behaviorPass !== null) ? (
                          <div className="flex items-center gap-1 font-mono text-[10px]">
                            {gs.hardTotal > 0 && (
                              <span
                                className={`rounded px-1.5 py-0.5 ${
                                  gs.hardPassed === gs.hardTotal
                                    ? "bg-emerald-500/12 text-emerald-300"
                                    : "bg-amber-500/12 text-amber-300"
                                }`}
                              >
                                gate {gs.hardPassed}/{gs.hardTotal}
                              </span>
                            )}
                            {gs.behaviorPass === true && (
                              <span className="rounded bg-sky-500/12 px-1.5 py-0.5 text-sky-300">
                                UI OK
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="font-mono text-[10.5px] text-[#6e7285]">-</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                            STATUS_BADGE[t.status] || STATUS_BADGE["belum mulai"]
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11px] text-[#8d92a6]">
                        {t.tries > 0 ? `${t.tries}x` : "-"}
                      </td>
                    </tr>
                  );
                })}
                {(data?.tasks || []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-[#6e7285]">
                      Belum ada task di sesi ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="glass-panel flex flex-col rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Clock3 className="h-3.5 w-3.5 text-[var(--teal)]" />
              <span>Log Aktivitas Worker</span>
            </div>
            {activityFeed.length > 0 && (
              <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-[#8d92a6]">
                {activityFeed.length} log
              </span>
            )}
          </div>
          {activityFeed.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 p-4 text-xs text-[#6e7285]">
              Belum ada jejak eksekusi dari `worker.mjs`. Setelah kamu menjalankan agen lewat MCP di folder proyek, setiap `mark_done`, gerbang `GILIRAN`, dan commit SHA akan tampil live di sini.
            </p>
          ) : (
            <div className="max-h-[760px] space-y-2 overflow-y-auto pr-1">
              {activityFeed.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-white/8 bg-white/[0.025] p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent)]">
                      {ev.kind === "giliran" && <ShieldCheck className="h-3 w-3 text-emerald-400" />}
                      <span>{ev.title}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[9.5px] ${
                          ACTIVITY_TONE_BADGE[ev.tone] || ACTIVITY_TONE_BADGE.info
                        }`}
                      >
                        {ev.badge}
                      </span>
                      {ev.timeLabel && <span className="text-[10px] text-[#6e7285]">{ev.timeLabel}</span>}
                    </div>
                  </div>
                  {ev.detail && (
                    <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-[#cfd4e6]">
                      {ev.detail}
                    </p>
                  )}
                  {ev.commit && (
                    <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                      <GitCommitHorizontal className="h-3 w-3" />
                      <span>commit {ev.commit.slice(0, 8)}</span>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
