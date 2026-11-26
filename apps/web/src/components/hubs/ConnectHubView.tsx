"use client";

import { useMemo, useState } from "react";
import { useTransientValue } from "@/lib/use-transient-flag";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FolderGit2,
  FolderOpen,
  FolderSearch,
  Plug,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  Zap
} from "lucide-react";
import {
  buildKickoffPromptV2,
  buildMcpSnippetV2,
  CONNECT_AGENTS,
  defaultGatesConfig,
  mcpServerNameV2,
  planFingerprintV2,
  type ConnectMetaV2
} from "@/lib/plan-engine/connect-bundle";
import { exportPrdToMarkdown } from "@/lib/plan-engine/studio-helpers";
import type { HealthReport, TasksDoc } from "@/lib/plan-engine/schema";
import type { WorkerDiagnosticsReport } from "@/lib/plan-engine/worker-diagnostics";
import type { ActivePlanRecord } from "../types";

interface ConnectReceipt {
  connectMeta: ConnectMetaV2;
  filesWritten: string[];
  starterCopied: number;
  autoFixes?: string[];
  updatedTasks?: TasksDoc | null;
  updatedHealth?: HealthReport | null;
  diagnostics?: WorkerDiagnosticsReport | null;
  mcpSnippet: string;
  kickoffPrompt: string;
  globalPath: string | null;
  hint: string;
  cliOutput: string;
}

export function ConnectHubView({
  plan,
  onConnected,
  onJumpToHealth,
  onJumpToMonitor,
  onJumpToStudio,
  onToast
}: {
  plan: ActivePlanRecord;
  onConnected: (meta: ConnectMetaV2, updatedTasks?: TasksDoc | null, updatedHealth?: HealthReport | null) => void;
  onJumpToHealth: () => void;
  onJumpToMonitor: () => void;
  onJumpToStudio: () => void;
  onToast: (msg: string) => void;
}) {
  const [agentKey, setAgentKey] = useState(plan.connectMeta?.agentKey || "agy");
  const [projectDir, setProjectDir] = useState(plan.connectMeta?.projectDir || "");
  const [includeStarter, setIncludeStarter] = useState(plan.starterId === "nextjs-fullstack");
  const [connecting, setConnecting] = useState(false);
  const [pickingFolder, setPickingFolder] = useState(false);
  const [checkingDoctor, setCheckingDoctor] = useState(false);
  const [refreshingConn, setRefreshingConn] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [resumingConn, setResumingConn] = useState(false);
  const [resumeBanner, setResumeBanner] = useState<{
    prompt: string;
    actions: string[];
    nextLabel: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<ConnectReceipt | null>(null);
  const [diagnostics, setDiagnostics] = useState<WorkerDiagnosticsReport | null>(null);
  const [copiedField, triggerCopiedField] = useTransientValue<string>(1800);

  const hasTasks = Boolean(plan.tasks?.tasks.length);
  const blockersCount = plan.health?.blockers.length || 0;
  const activeAgent = CONNECT_AGENTS[agentKey] || CONNECT_AGENTS.agy;

  const previewDir = projectDir.trim() || "D:\\PROJECTS\\proyek-saya";
  const previewServerName = useMemo(() => mcpServerNameV2(previewDir), [previewDir]);
  const previewSnippet = useMemo(
    () => buildMcpSnippetV2(previewDir, agentKey),
    [previewDir, agentKey]
  );
  const previewKickoff = useMemo(
    () => buildKickoffPromptV2(previewDir, agentKey),
    [previewDir, agentKey]
  );
  const fingerprint = useMemo(
    () =>
      hasTasks
        ? planFingerprintV2({
            brief: plan.brief,
            prd: plan.prd,
            roadmap: plan.roadmap,
            tasks: plan.tasks
          })
        : "-",
    [hasTasks, plan.brief, plan.prd, plan.roadmap, plan.tasks]
  );

  const repoSlug =
    (plan.prd?.project_name || plan.title || "planforge-app")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "planforge-app";

  const githubCommands = [
    `cd "${previewDir}"`,
    "git init",
    "git add .",
    `git commit -m "chore: bootstrap PlanForge plan (${fingerprint})"`,
    `gh repo create ${repoSlug} --private --source=. --remote=origin --push`
  ].join("\n");

  async function copyText(key: string, text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      triggerCopiedField(key, 1800);
      onToast(`${label} tersalin`);
    } catch {
      onToast("Gagal menyalin ke clipboard");
    }
  }

  async function handlePickFolder() {
    setError("");
    setPickingFolder(true);
    try {
      const res = await fetch("/api/connect/pick-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initialDir: projectDir.trim() })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Gagal membuka pemilih folder lokal.");
        return;
      }
      if (!data.cancelled && data.path) {
        setProjectDir(data.path);
        onToast(`Folder dipilih: ${data.path}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPickingFolder(false);
    }
  }

  async function handleRunDoctor(forceRefresh = false) {
    if (!projectDir.trim()) {
      setError("Pilih folder proyek terlebih dahulu untuk mengecek status koneksi.");
      return;
    }
    setError("");
    if (forceRefresh) setRefreshingConn(true);
    else setCheckingDoctor(true);
    try {
      const res = await fetch("/api/connect/doctor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectDir: projectDir.trim(), refresh: forceRefresh })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Gagal memeriksa status koneksi proyek.");
        return;
      }
      setDiagnostics(data.diagnostics || null);
      if (forceRefresh) {
        onToast("Connector lama disegarkan — status koneksi diperbarui.");
      } else if (data.diagnostics?.audit?.ok) {
        onToast("Audit 0 error · Koneksi siap dijalankan di IDE!");
      } else {
        onToast(`Ditemukan ${data.diagnostics?.audit?.errors || 0} error pada audit rencana.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingDoctor(false);
      setRefreshingConn(false);
    }
  }

  async function handleOneClickResumeFromConnect() {
    const dir = projectDir.trim();
    if (!dir) {
      setError("Pilih folder proyek terlebih dahulu.");
      return;
    }
    setResumingConn(true);
    setError("");
    try {
      const res = await fetch("/api/connect/resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectDir: dir,
          agentKey,
          optimizeAntiTimeout: true
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Gagal memulihkan sesi autopilot.");
        return;
      }
      const nextLabel = data.progress?.pendingGiliranId || data.progress?.nextTaskId || "berikutnya";
      setResumeBanner({
        prompt: data.resumePrompt,
        actions: Array.isArray(data.actionsApplied) ? data.actionsApplied : [],
        nextLabel
      });
      try {
        await navigator.clipboard.writeText(data.resumePrompt);
        onToast(`Prompt lanjut (${nextLabel}) tersalin! Refresh MCP di IDE lalu Ctrl+V.`);
      } catch {
        onToast(`Siap lanjut dari ${nextLabel} — klik salin prompt di bawah.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResumingConn(false);
    }
  }

  async function handleConnectLocal() {
    if (!projectDir.trim()) {
      setError("Klik 'Pilih Folder' atau masukkan alamat absolut folder proyek lokal terlebih dahulu.");
      return;
    }
    setError("");
    setConnecting(true);
    try {
      const res = await fetch("/api/connect/local", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: plan.id,
          projectDir: projectDir.trim(),
          agentKey,
          includeStarter,
          starterId: plan.starterId,
          domainPack: plan.domainPack,
          gates: plan.gates || defaultGatesConfig(agentKey),
          docs: {
            brief: plan.brief,
            prd: plan.prd,
            roadmap: plan.roadmap,
            tasks: plan.tasks
          }
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Gagal menghubungkan ke folder proyek.");
        return;
      }
      setReceipt(data);
      if (data.diagnostics) setDiagnostics(data.diagnostics);
      onConnected(data.connectMeta, data.updatedTasks, data.updatedHealth);
      const auditOk = data.diagnostics?.audit?.ok !== false;
      const fixNote =
        Array.isArray(data.autoFixes) && data.autoFixes.length > 0
          ? ` (+${data.autoFixes.length} auto-patch worker)`
          : "";
      onToast(
        auditOk
          ? `Berhasil terhubung & lolos audit 0 error!${fixNote}`
          : `Terpasang (${data.filesWritten.length} file), cek status audit di bawah.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  }

  async function handleDownloadZip() {
    setExportingZip(true);
    try {
      const res = await fetch("/api/connect/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          starterId: plan.starterId,
          domainPack: plan.domainPack,
          agentKey,
          projectDir: projectDir.trim(),
          gates: plan.gates || defaultGatesConfig(agentKey),
          docs: {
            brief: plan.brief,
            prd: plan.prd,
            roadmap: plan.roadmap,
            tasks: plan.tasks
          }
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        onToast(err.error || "Gagal membuat arsip ZIP.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `planforge-${repoSlug}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast(`Bundel planforge-${repoSlug}.zip diunduh`);
    } finally {
      setExportingZip(false);
    }
  }

  if (!hasTasks) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center">
        <Plug className="mx-auto h-7 w-7 text-[var(--accent)]" />
        <h2 className="mt-3 text-base font-semibold text-white">Rencana belum siap dihubungkan ke IDE</h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs text-[#a5a8b8]">
          Bangun rencana proyek hingga tahap Tasks terlebih dahulu agar `.planforge/plan.json` dan connector MCP `worker.mjs` dapat dipasang ke folder lokal.
        </p>
        <button
          type="button"
          onClick={onJumpToStudio}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
        >
          <span>Kembali ke Plan Studio</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Readiness Status Strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-xs ${
          blockersCount === 0
            ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
            : "border-amber-400/30 bg-amber-500/10 text-amber-200"
        }`}
      >
        <div className="flex items-center gap-3">
          {blockersCount === 0 ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          )}
          <div>
            <strong className="text-white">
              {blockersCount === 0
                ? "Rencana Terverifikasi · Siap 1-Klik Connect MCP"
                : `Ada ${blockersCount} Blocker di Smart Health v2`}
            </strong>
            <span className="ml-2 font-mono text-[11px] opacity-80">
              fingerprint: {fingerprint} · {plan.tasks?.tasks.length} task
            </span>
          </div>
        </div>
        {blockersCount > 0 ? (
          <button
            type="button"
            onClick={onJumpToHealth}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Bereskan di Health</span>
          </button>
        ) : (
          plan.connectMeta && (
            <button
              type="button"
              onClick={onJumpToMonitor}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
            >
              <span>Buka Live Monitor</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )
        )}
      </div>

      {/* Primary Card: 1-Click Local Folder MCP Bridge */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent)]">
              Jalur Utama · MCP Bridge
            </span>
            <h2 className="mt-0.5 text-base font-semibold text-white">
              1-Klik Connect ke Folder Proyek Lokal (`worker.mjs`)
            </h2>
            <p className="mt-1 text-xs text-[#a5a8b8]">
              Menulis paket <code className="rounded bg-white/10 px-1 py-0.5">.planforge/</code>, menyalin{" "}
              <code className="rounded bg-white/10 px-1 py-0.5">worker.mjs</code>, dan memasang konfigurasi MCP + file aturan agen secara otomatis.
            </p>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10.5px] text-[#a5a8b8]">
            server: {previewServerName}
          </span>
        </div>

        {/* Agent Selector Grid */}
        <div className="mt-5">
          <label className="mb-2 block font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
            1. Pilih IDE / Agen Coding
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {Object.values(CONNECT_AGENTS).map((ag) => {
              const active = agentKey === ag.key;
              return (
                <button
                  key={ag.key}
                  type="button"
                  onClick={() => setAgentKey(ag.key)}
                  className={`flex flex-col rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-white"
                      : "border-white/10 bg-white/[0.025] text-[#a5a8b8] hover:border-white/20 hover:text-white"
                  }`}
                >
                  <span className="text-xs font-medium">{ag.label}</span>
                  <span className="mt-0.5 truncate font-mono text-[10px] text-[#6e7285]">
                    {ag.rules}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Target Folder Picker + Input */}
        <div className="mt-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="connect-project-dir"
              className="block font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]"
            >
              2. Pilih Folder Proyek Lokal
            </label>
            <span className="text-[11px] text-[#6e7285]">
              Klik tombol Pilih Folder agar tidak perlu mengetik path manual
            </span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={pickingFolder}
              onClick={() => void handlePickFolder()}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 text-xs font-medium text-white transition hover:brightness-125 disabled:opacity-50"
            >
              <FolderSearch className="h-4 w-4 text-[var(--accent)]" />
              <span>{pickingFolder ? "Membuka Explorer..." : "Pilih Folder"}</span>
            </button>

            <div className="relative flex-1">
              <FolderOpen className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6e7285]" />
              <input
                id="connect-project-dir"
                type="text"
                value={projectDir}
                onChange={(e) => setProjectDir(e.target.value)}
                placeholder="Klik 'Pilih Folder' atau tempel path: D:\PROJECTS\proyek-saya"
                className="h-10 w-full rounded-xl border border-white/12 bg-black/35 pl-9 pr-3 font-mono text-xs text-white placeholder-[#6e7285] outline-none transition focus:border-[var(--accent-border)]"
              />
            </div>

            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleConnectLocal()}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 text-xs font-semibold text-[#0e0f15] transition hover:bg-[#e3e6f2] disabled:opacity-45"
            >
              <Plug className="h-3.5 w-3.5" />
              <span>{connecting ? "Menghubungkan & Audit..." : "1-Klik Connect & Pasang MCP"}</span>
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#a5a8b8]">
              <input
                type="checkbox"
                checked={includeStarter}
                onChange={(e) => setIncludeStarter(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
              />
              <span>
                Salin file fondasi resmi <code className="rounded bg-white/10 px-1 py-0.5">starter/</code> Next.js Full-Stack jika belum ada (tidak menimpa file yang sudah ada).
              </span>
            </label>

            {projectDir.trim() && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={checkingDoctor || refreshingConn}
                  onClick={() => void handleRunDoctor(false)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 text-[11px] text-[#cfd4e6] transition hover:bg-white/10 hover:text-white disabled:opacity-45"
                >
                  <Activity className="h-3 w-3 text-[var(--teal)]" />
                  <span>{checkingDoctor ? "Mengecek..." : "Cek Status Koneksi"}</span>
                </button>
                <button
                  type="button"
                  disabled={checkingDoctor || refreshingConn || resumingConn}
                  onClick={() => void handleRunDoctor(true)}
                  title="Segarkan proses connector lama untuk proyek ini secara otomatis tanpa buka terminal"
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 text-[11px] text-[#cfd4e6] transition hover:bg-white/10 hover:text-white disabled:opacity-45"
                >
                  <RefreshCw className={`h-3 w-3 text-[var(--accent)] ${refreshingConn ? "animate-spin" : ""}`} />
                  <span>{refreshingConn ? "Menyegarkan..." : "Refresh Koneksi"}</span>
                </button>
                <button
                  type="button"
                  disabled={checkingDoctor || refreshingConn || resumingConn}
                  onClick={() => void handleOneClickResumeFromConnect()}
                  title="Optimalkan gates.json anti-timeout (tanpa hapus progres), segarkan worker, dan salin prompt lanjut dari task terakhir"
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/12 px-2.5 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-45"
                >
                  <Wrench className={`h-3 w-3 text-emerald-300 ${resumingConn ? "animate-spin" : ""}`} />
                  <span>{resumingConn ? "Memulihkan..." : "Pulihkan & Lanjut"}</span>
                </button>
              </div>
            )}
          </div>

          {resumeBanner && (
            <div className="mt-3 space-y-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-emerald-200">
                  Siap Lanjut dari {resumeBanner.nextLabel} (Prompt Tersalin!)
                </strong>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(resumeBanner.prompt);
                    onToast("Prompt Lanjut tersalin!");
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-400/30 bg-black/30 px-2.5 font-mono text-[10.5px] text-emerald-200 hover:bg-black/50"
                >
                  <Copy className="h-3 w-3" />
                  <span>Salin Prompt Lanjut</span>
                </button>
              </div>
              {resumeBanner.actions.length > 0 && (
                <p className="text-[11px] text-emerald-100/90">
                  Optimasi diterapkan: {resumeBanner.actions.join(" · ")}
                </p>
              )}
              <p className="text-[11px] text-[#cfd4e6]">
                Di IDE: klik Refresh/Reconnect MCP (atau Ctrl+Shift+P → Reload Window) lalu tekan Ctrl+V di chat agen.
              </p>
            </div>
          )}

          {error && (
            <p className="mt-3 rounded-xl border border-rose-400/30 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </p>
          )}

          {/* Live Pre-Flight Connection & Audit Verification Banner */}
          {diagnostics && (
            <div
              className={`mt-4 rounded-2xl border p-4 ${
                diagnostics.audit.ok
                  ? "border-emerald-400/30 bg-emerald-500/10"
                  : "border-rose-400/35 bg-rose-500/10"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {diagnostics.audit.ok ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                  )}
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      {diagnostics.audit.ok
                        ? "BERHASIL TERHUBUNG & LOLOS AUDIT (0 ERROR)"
                        : `PERLU PERHATIAN · AUDIT MENEMUKAN ${diagnostics.audit.errors} ERROR`}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#cfd4e6]">
                      {diagnostics.audit.ok
                        ? "Seluruh kontrak worker.mjs (T-001 scaffold & behavior UI) sudah terverifikasi hijau. Kamu tinggal tempel Prompt Kickoff di chat IDE untuk langsung mulai!"
                        : "Ada beberapa hal yang menahan eksekusi. Klik '1-Klik Connect & Pasang MCP' lagi untuk auto-patch, atau cek detail di bawah."}
                    </p>
                  </div>
                </div>

                {diagnostics.doctor.state === "stale" && (
                  <button
                    type="button"
                    disabled={refreshingConn}
                    onClick={() => void handleRunDoctor(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-semibold text-[#0e0f15] hover:bg-amber-300"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${refreshingConn ? "animate-spin" : ""}`} />
                    <span>1-Klik Refresh Connector</span>
                  </button>
                )}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <span className="font-mono text-[10px] uppercase text-[#8d92a6]">1. Audit Rencana</span>
                  <p className={`mt-1 text-xs font-semibold ${diagnostics.audit.ok ? "text-emerald-300" : "text-rose-300"}`}>
                    {diagnostics.audit.ok
                      ? `Lolos · ${diagnostics.audit.tasks || plan.tasks?.tasks.length || 0} task · 0 error`
                      : `${diagnostics.audit.errors} error · ${diagnostics.audit.warnings} warning`}
                  </p>
                  <p className="mt-0.5 font-mono text-[10.5px] text-[#8d92a6]">
                    {diagnostics.doctor.behaviorTasks} task punya behavior UI
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <span className="font-mono text-[10px] uppercase text-[#8d92a6]">2. Status Connector IDE</span>
                  <p
                    className={`mt-1 text-xs font-semibold ${
                      diagnostics.doctor.state === "connected_fresh"
                        ? "text-emerald-300"
                        : diagnostics.doctor.state === "stale"
                          ? "text-amber-300"
                          : "text-[var(--teal)]"
                    }`}
                  >
                    {diagnostics.doctor.state === "connected_fresh"
                      ? `Aktif & Fresh (PID ${diagnostics.doctor.pid})`
                      : diagnostics.doctor.state === "stale"
                        ? `Connector Lama (PID ${diagnostics.doctor.pid})`
                        : "Siap Menyala Saat Prompt Dikirim"}
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-snug text-[#8d92a6]">
                    {diagnostics.doctor.summary}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <span className="font-mono text-[10px] uppercase text-[#8d92a6]">3. Browser Verifikasi UI</span>
                  <p className={`mt-1 text-xs font-semibold ${diagnostics.doctor.browserDetected ? "text-emerald-300" : "text-amber-300"}`}>
                    {diagnostics.doctor.browserDetected ? "Browser Siap (Edge/Chrome)" : "Browser belum terdeteksi"}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10.5px] text-[#8d92a6]">
                    {diagnostics.doctor.browserPath || "Otomatis dipakai worker untuk cek UI"}
                  </p>
                </div>
              </div>

              {diagnostics.refreshed && (
                <p className="mt-2.5 rounded-lg border border-teal-400/25 bg-teal-500/10 px-3 py-1.5 text-[11px] text-teal-200">
                  Connector versi lama otomatis disegarkan. Jika IDE tidak menyalakan ulang otomatis, cukup klik Reload MCP di IDE atau langsung kirim Prompt Kickoff.
                </p>
              )}

              {diagnostics.audit.errorLines.length > 0 && (
                <pre className="mt-2.5 max-h-36 overflow-auto whitespace-pre-wrap rounded-xl border border-rose-400/25 bg-black/45 p-3 font-mono text-[11px] text-rose-200">
                  {diagnostics.audit.errorLines.join("\n")}
                </pre>
              )}
            </div>
          )}
        </div>

        {/* Receipt & Kickoff Prompt */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-black/35 p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-mono text-[10.5px] uppercase text-[var(--accent)]">
                Blok MCP ({activeAgent.label})
              </span>
              <button
                type="button"
                onClick={() =>
                  void copyText("mcp", receipt?.mcpSnippet || previewSnippet, "Blok konfigurasi MCP")
                }
                className="inline-flex items-center gap-1 text-[11px] text-[#cfd4e6] hover:text-white"
              >
                {copiedField === "mcp" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedField === "mcp" ? "Tersalin" : "Salin JSON"}</span>
              </button>
            </div>
            <pre className="max-h-48 overflow-auto rounded-lg border border-white/8 bg-[#0a0c14] p-3 font-mono text-[11px] text-[#cfd4e6]">
              {receipt?.mcpSnippet || previewSnippet}
            </pre>
            <p className="mt-2 text-[11px] leading-relaxed text-[#8d92a6]">
              {receipt?.hint || activeAgent.hint.replace("<nama-server>", previewServerName)}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] uppercase text-[var(--accent)]">
                  Prompt Kickoff untuk Agen Coding
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void copyText("kickoff", receipt?.kickoffPrompt || previewKickoff, "Prompt Kickoff")
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0e0f15] hover:bg-[#e3e6f2]"
                >
                  {copiedField === "kickoff" ? (
                    <Check className="h-3 w-3 text-emerald-700" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedField === "kickoff" ? "Tersalin!" : "Salin Kickoff"}</span>
                </button>
              </div>
              <p className="rounded-lg border border-white/10 bg-[#0b0d16]/85 p-3 font-mono text-[11px] leading-relaxed text-white">
                {receipt?.kickoffPrompt || previewKickoff}
              </p>
            </div>

            {receipt && (
              <div className="mt-3 space-y-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 p-3 text-[11px] text-emerald-200">
                <div>
                  <strong className="block text-white">
                    Berhasil terpasang ({receipt.filesWritten.length} file)
                  </strong>
                  <span className="block truncate font-mono text-[10.5px] text-emerald-200/85">
                    {receipt.filesWritten.join(", ")}
                  </span>
                </div>
                {Array.isArray(receipt.autoFixes) && receipt.autoFixes.length > 0 && (
                  <div className="border-t border-emerald-400/20 pt-2">
                    <strong className="block text-[10.5px] uppercase tracking-wider text-emerald-300">
                      Auto-Patch Kontrak worker.mjs (Siap audit_plan 0 error)
                    </strong>
                    <ul className="mt-1 space-y-0.5 text-[10.5px] text-emerald-100/90">
                      {receipt.autoFixes.map((fix) => (
                        <li key={fix}>• {fix}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Autopilot Execution Assurance Card */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--teal)]">
              Mode Autopilot Berkualitas
            </span>
            <h3 className="mt-0.5 text-base font-semibold text-white">
              Bisa Langsung Ditinggal dari Task 1 sampai Selesai — Tetap Presisi
            </h3>
            <p className="mt-1 text-xs text-[#a5a8b8]">
              Begitu Prompt Kickoff dikirim ke IDE, PlanForge menjalankan proyek secara otomatis tanpa perlu kamu
              suruh satu-satu, namun tetap menjaga kualitas tinggi lewat eksekusi bertahap.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/30 bg-teal-500/10 px-3 py-1 font-mono text-[10.5px] text-teal-200">
            <Zap className="h-3 w-3" />
            <span>1 Trigger -&gt; {plan.tasks?.tasks.length || 0} Task Otomatis</span>
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>1. Satu Task Per Giliran</span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#a5a8b8]">
              AI tidak diberi semua task sekaligus (yang bikin ngawur). <code className="text-white">worker.mjs</code>{" "}
              memberi <strong>1 task fokus</strong> lewat <code className="text-white">next_task</code> agar konteks
              tetap tajam.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>2. Bukti Nyata + Cek Browser</span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#a5a8b8]">
              Sebelum task dicap selesai, worker sendiri menjalankan build/test dan membuka Edge/Chrome asli untuk
              memverifikasi tampilan UI (<code className="text-white">behavior</code>).
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Zap className="h-3.5 w-3.5 text-[var(--teal)]" />
              <span>3. Lanjut Otomatis &amp; Auto-Commit</span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#a5a8b8]">
              Begitu 1 task hijau, worker otomatis membuat commit Git sebagai titik aman lalu agen langsung menarik
              task berikutnya sampai seluruh daftar tuntas.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Activity className="h-3.5 w-3.5 text-amber-300" />
              <span>4. Audit Berkala &amp; Berhenti Aman</span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#a5a8b8]">
              Tiap milestone / {plan.gates?.fullEvery || 2} task, worker memicu review kualitas otomatis (audit bug,
              refactor, performa). Kalau ada kendala nyata, loop berhenti aman tanpa merusak kode.
            </p>
          </div>
        </div>
      </section>

      {/* Secondary Card: Manual Exports & GitHub Handoff */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="mb-4">
          <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#8d92a6]">
            Ekspor Manual &amp; GitHub Handoff
          </span>
          <h3 className="mt-0.5 text-sm font-semibold text-white">
            Unduh Bundel `.planforge/` (.zip) atau Push ke GitHub
          </h3>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={exportingZip}
            onClick={() => void handleDownloadZip()}
            className="inline-flex h-9 items-center gap-2 rounded-xl bg-white px-4 text-xs font-semibold text-[#0e0f15] transition hover:bg-[#e3e6f2] disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exportingZip ? "Mengemas ZIP..." : "Unduh Bundel .planforge/ (.zip)"}</span>
          </button>

          {plan.prd && (
            <button
              type="button"
              onClick={() => void copyText("prd-md", exportPrdToMarkdown(plan.prd!), "PRD Markdown")}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3.5 text-xs text-[#cfd4e6] transition hover:bg-white/12 hover:text-white"
            >
              {copiedField === "prd-md" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <FileCode2 className="h-3.5 w-3.5" />}
              <span>Salin PRD.md</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              void copyText(
                "plan-json",
                JSON.stringify(
                  { brief: plan.brief, prd: plan.prd, roadmap: plan.roadmap, tasks: plan.tasks },
                  null,
                  2
                ),
                "plan.json"
              )
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3.5 text-xs text-[#cfd4e6] transition hover:bg-white/12 hover:text-white"
          >
            {copiedField === "plan-json" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>Salin plan.json</span>
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase text-[#a5a8b8]">
              <FolderGit2 className="h-3.5 w-3.5 text-[var(--teal)]" />
              <span>Perintah GitHub Handoff Cepat</span>
            </div>
            <button
              type="button"
              onClick={() => void copyText("gh", githubCommands, "Perintah GitHub Handoff")}
              className="inline-flex items-center gap-1 text-[11px] text-[#cfd4e6] hover:text-white"
            >
              {copiedField === "gh" ? <Check className="h-3 w-3 text-emerald-400" /> : <Terminal className="h-3 w-3" />}
              <span>{copiedField === "gh" ? "Tersalin" : "Salin Script"}</span>
            </button>
          </div>
          <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-[#cfd4e6]">
            {githubCommands}
          </pre>
        </div>
      </section>
    </div>
  );
}
