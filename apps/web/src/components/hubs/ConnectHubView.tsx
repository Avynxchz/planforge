"use client";

import dynamic from "next/dynamic";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTransientValue } from "@/lib/use-transient-flag";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileCode2,
  FolderGit2,
  FolderOpen,
  FolderSearch,
  Globe,
  Plug,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  Zap
} from "lucide-react";
import {
  buildGlobalKickoffPrompt,
  buildGlobalMcpSnippet,
  buildKickoffPromptV2,
  buildMcpSnippetV2,
  buildZeroMcpCliKickoffPrompt,
  CONNECT_AGENTS,
  defaultGatesConfig,
  mcpServerNameV2,
  planFingerprintV2,
  type ConnectMetaV2,
  type ConnectMode,
  type GlobalMcpStatusReport
} from "@/lib/plan-engine/connect-bundle";
import { exportFullPlanMarkdown, exportPrdToMarkdown, slugifyProjectName } from "@/lib/plan-engine/studio-helpers";
import type { HealthReport, TasksDoc } from "@/lib/plan-engine/schema";
import type { WorkerDiagnosticsReport } from "@/lib/plan-engine/worker-diagnostics";
import type { StudioSurfaceTone } from "../workspace/WorkspaceHeader";
import type { ActivePlanRecord } from "../types";

const FolderPickerModal = dynamic(
  () => import("../modals/FolderPickerModal").then((m) => m.FolderPickerModal),
  { ssr: false }
);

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

const AGENT_LOGO_MAP: Record<string, { light: string; dark: string; framed?: boolean }> = {
  agy: { light: "/images/agents/agy.webp", dark: "/images/agents/agy.webp" },
  cursor: { light: "/images/agents/cursor-light.webp", dark: "/images/agents/cursor-dark.webp" },
  claude: { light: "/images/agents/claude.webp", dark: "/images/agents/claude.webp" },
  vscode: { light: "/images/agents/vscode.webp", dark: "/images/agents/vscode.webp" },
  windsurf: {
    light: "/images/agents/windsurf-light.webp",
    dark: "/images/agents/windsurf-dark.webp"
  },
  cline: { light: "/images/agents/cline-light.webp", dark: "/images/agents/cline-dark.webp" },
  opencode: {
    light: "/images/agents/opencode-light.webp",
    dark: "/images/agents/opencode-dark.webp"
  },
  workbuddy: {
    light: "/images/agents/workbuddy.webp",
    dark: "/images/agents/workbuddy.webp",
    framed: true
  },
  codex: {
    light: "/images/agents/codex.webp",
    dark: "/images/agents/codex.webp",
    framed: true
  },
  generic: { light: "/images/agents/mcp-light.webp", dark: "/images/agents/mcp-dark.webp" }
};

function getAgentLogo(key: string, isDay: boolean) {
  const entry = AGENT_LOGO_MAP[key] || AGENT_LOGO_MAP.generic;
  return { src: isDay ? entry.light : entry.dark, framed: Boolean(entry.framed) };
}

export const ConnectHubView = memo(function ConnectHubView({
  plan,
  surfaceTone = "night",
  onConnected,
  onJumpToHealth,
  onJumpToMonitor,
  onJumpToStudio,
  onToast
}: {
  plan: ActivePlanRecord;
  surfaceTone?: StudioSurfaceTone;
  onConnected: (
    meta: ConnectMetaV2,
    updatedTasks?: TasksDoc | null,
    updatedHealth?: HealthReport | null
  ) => void;
  onJumpToHealth: () => void;
  onJumpToMonitor: () => void;
  onJumpToStudio: () => void;
  onToast: (msg: string) => void;
}) {
  const isDay = surfaceTone === "day";
  const cardCls = isDay ? "pf-kiln-card-day" : "pf-kiln-card-night";

  const [connectMode, setConnectMode] = useState<ConnectMode>(
    plan.connectMeta?.connectMode || "cli-only"
  );
  const [globalStatus, setGlobalStatus] = useState<GlobalMcpStatusReport | null>(null);
  const [loadingGlobalStatus, setLoadingGlobalStatus] = useState(false);
  const [installingGlobal, setInstallingGlobal] = useState(false);
  const [pruneLegacy, setPruneLegacy] = useState(true);
  const [globalInstallNote, setGlobalInstallNote] = useState("");
  const [agentKey, setAgentKey] = useState(plan.connectMeta?.agentKey || "agy");
  const [projectDir, setProjectDir] = useState(plan.connectMeta?.projectDir || "");
  const [includeStarter, setIncludeStarter] = useState(plan.starterId === "nextjs-fullstack");
  const [connecting, setConnecting] = useState(false);
  const [pickingFolder, setPickingFolder] = useState(false);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [pickedFolderBanner, setPickedFolderBanner] = useState("");
  const [checkingDoctor, setCheckingDoctor] = useState(false);
  const [refreshingConn, setRefreshingConn] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [resumingConn, setResumingConn] = useState(false);
  const [resumeStatus, setResumeStatus] = useState("");
  const resumeEpoch = useRef(0);
  const [resumeBanner, setResumeBanner] = useState<{
    recommendations: string[];
    prompt: string;
    actions: string[];
    nextLabel: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<ConnectReceipt | null>(null);
  const [diagnostics, setDiagnostics] = useState<WorkerDiagnosticsReport | null>(null);
  const [copiedField, triggerCopiedField] = useTransientValue<string>(1800);

  // Sync local form & receipts whenever the active session changes so a prior project's path never leaks
  useEffect(() => {
    setConnectMode(plan.connectMeta?.connectMode || "cli-only");
    setAgentKey(plan.connectMeta?.agentKey || "agy");
    setProjectDir(plan.connectMeta?.projectDir || "");
    setIncludeStarter(plan.starterId === "nextjs-fullstack");
    setReceipt(null);
    setDiagnostics(null);
    setResumeBanner(null);
    setPickedFolderBanner("");
    setGlobalInstallNote("");
    setError("");
  }, [
    plan.id,
    plan.connectMeta?.projectDir,
    plan.connectMeta?.agentKey,
    plan.connectMeta?.connectMode,
    plan.starterId
  ]);

  // Probe local Global MCP status once on mount (aborted cleanly on unmount)
  useEffect(() => {
    const controller = new AbortController();
    setLoadingGlobalStatus(true);
    fetch("/api/connect/global-setup", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.ok) {
          setGlobalStatus({
            scriptPath: data.scriptPath,
            scriptInstalled: Boolean(data.scriptInstalled),
            activeProjectDir: data.activeProjectDir || null,
            targets: Array.isArray(data.targets) ? data.targets : [],
            installedCount: Number(data.installedCount || 0),
            legacyTotalCount: Number(data.legacyTotalCount || 0)
          });
        }
      })
      .catch(() => {
        // Non-local or aborted; keep graceful fallback preview
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingGlobalStatus(false);
      });
    return () => controller.abort();
  }, []);

  const hasTasks = Boolean(plan.tasks?.tasks.length);
  const blockersCount = plan.health?.blockers.length || 0;
  const activeAgent = CONNECT_AGENTS[agentKey] || CONNECT_AGENTS.agy;

  const previewDir = projectDir.trim() || "D:\\PROJECTS\\proyek-saya";
  const previewServerName = useMemo(() => {
    if (connectMode === "global-mcp") return "planforge";
    if (connectMode === "cli-only") return "cli-terminal";
    return mcpServerNameV2(previewDir);
  }, [connectMode, previewDir]);

  const previewSnippet = useMemo(() => {
    if (connectMode === "global-mcp") {
      return buildGlobalMcpSnippet(
        globalStatus?.scriptPath || "~/.planforge/global-mcp.mjs",
        agentKey
      );
    }
    if (connectMode === "cli-only") {
      return [
        "# Tanpa konfigurasi MCP di IDE — jalankan langsung di terminal:",
        "node worker.mjs cli status",
        "node worker.mjs cli audit",
        "node worker.mjs cli next",
        'node worker.mjs cli done T-001 --proof "npm test -> PASS"'
      ].join("\n");
    }
    return buildMcpSnippetV2(previewDir, agentKey);
  }, [connectMode, globalStatus?.scriptPath, previewDir, agentKey]);

  const previewKickoff = useMemo(() => {
    if (connectMode === "global-mcp") {
      return buildGlobalKickoffPrompt(previewDir, activeAgent.rules);
    }
    if (connectMode === "cli-only") {
      return buildZeroMcpCliKickoffPrompt(previewDir, activeAgent.rules);
    }
    return buildKickoffPromptV2(previewDir, agentKey);
  }, [connectMode, previewDir, agentKey, activeAgent.rules]);

  const previewHint = useMemo(() => {
    if (connectMode === "global-mcp") {
      return "Cukup pasang Global MCP 'planforge' 1x di IDE kamu. Untuk proyek berikutnya, tinggal klik '1-Klik Siapkan Folder' dan kirim Prompt Kickoff — tidak perlu buka Pengaturan MCP lagi.";
    }
    if (connectMode === "cli-only") {
      return "0% konfigurasi pengaturan MCP. Cocok dipakai di IDE atau agen terminal mana pun yang belum/tidak memakai MCP.";
    }
    return activeAgent.hint.replace("<nama-server>", previewServerName);
  }, [connectMode, activeAgent.hint, previewServerName]);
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

  const githubCommands = useMemo(
    () =>
      [
        `cd "${previewDir}"`,
        "git init",
        "git add .",
        `git commit -m "chore: bootstrap PlanForge plan (${fingerprint})"`,
        `gh repo create ${repoSlug} --private --source=. --remote=origin --push`
      ].join("\n"),
    [previewDir, fingerprint, repoSlug]
  );

  async function copyText(key: string, text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      triggerCopiedField(key, 1800);
      onToast(`${label} tersalin`);
    } catch {
      onToast("Gagal menyalin ke clipboard");
    }
  }

  function handleFolderPicked(pickedPath: string) {
    setFolderModalOpen(false);
    setError("");
    setProjectDir(pickedPath);
    setPickedFolderBanner(pickedPath);
    onToast(`Folder dipilih: ${pickedPath}`);
  }

  function handleOpenFolderPicker() {
    setError("");
    setFolderModalOpen(true);
  }

  async function handlePickFolderOsFallback() {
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
        handleFolderPicked(data.path);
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
        body: JSON.stringify({
          projectDir: projectDir.trim(),
          refresh: forceRefresh,
          agentKey
        })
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

  async function handleInstallGlobalMcp(forcePrune?: boolean) {
    setError("");
    setInstallingGlobal(true);
    try {
      const shouldPrune = typeof forcePrune === "boolean" ? forcePrune : pruneLegacy;
      const res = await fetch("/api/connect/global-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pruneLegacy: shouldPrune })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Gagal memasang Global MCP PlanForge.");
        return;
      }
      if (data.status) {
        setGlobalStatus(data.status);
      }
      const updatedCount = Array.isArray(data.updatedTargets) ? data.updatedTargets.length : 0;
      const prunedTotal = Array.isArray(data.updatedTargets)
        ? data.updatedTargets.reduce(
            (sum: number, item: { prunedCount?: number }) => sum + Number(item.prunedCount || 0),
            0
          )
        : 0;
      const pruneNote = prunedTotal > 0 ? ` · ${prunedTotal} entri MCP proyek lama dirapikan` : "";
      const summaryMsg = `Global MCP 'planforge' terpasang di ${updatedCount} IDE${pruneNote}. Reload MCP di IDE cukup 1x ini saja — proyek berikutnya tinggal klik Siapkan Folder!`;
      setGlobalInstallNote(summaryMsg);
      onToast(`Global MCP terpasang (${updatedCount} IDE)${pruneNote}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingGlobal(false);
    }
  }

  useEffect(() => {
    setResumeStatus("");
    setResumeBanner(null);
    return () => { resumeEpoch.current++; };
  }, [projectDir, plan.id, agentKey, connectMode]);

  async function handleOneClickResumeFromConnect() {
    const epoch = resumeEpoch.current;
    const dir = projectDir.trim();
    if (!dir) {
      setError("Pilih folder proyek terlebih dahulu.");
      return;
    }
    setResumingConn(true);
    setResumeBanner(null);
    setResumeStatus("");
    setError("");
    try {
      const res = await fetch("/api/connect/resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectDir: dir,
          agentKey,
          connectMode,
          optimizeAntiTimeout: true
        })
      });
      const data = await res.json();
      if (epoch !== resumeEpoch.current) return;
      if (data.statusOnly) {
        setResumeStatus(data.summary);
        return;
      }
      if (!res.ok || !data.ok) {
        setError(data.error || "Gagal memulihkan sesi autopilot.");
        return;
      }
      const nextLabel =
        data.progress?.nextTaskId || data.progress?.pendingGiliranId || "berikutnya";
      setResumeBanner({
        prompt: data.resumePrompt,
        recommendations: data.recommendations ?? [],
        actions: Array.isArray(data.actionsApplied) ? data.actionsApplied : [],
        nextLabel
      });
      try {
        await navigator.clipboard.writeText(data.resumePrompt);
        if (epoch === resumeEpoch.current) onToast(`Prompt lanjut (${nextLabel}) tersalin! Refresh MCP di IDE lalu Ctrl+V.`);
      } catch {
        if (epoch === resumeEpoch.current) onToast(`Siap lanjut dari ${nextLabel} — klik salin prompt di bawah.`);
      }
    } catch (err) {
      if (epoch === resumeEpoch.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResumingConn(false);
    }
  }

  async function handleConnectLocal() {
    if (!projectDir.trim()) {
      setError(
        "Klik 'Pilih Folder' atau masukkan alamat absolut folder proyek lokal terlebih dahulu."
      );
      return;
    }
    setError("");
    setConnecting(true);
    try {
      const res = await fetch("/api/connect/local", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectDir: projectDir.trim(),
          agentKey,
          connectMode,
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

  function handleDownloadMarkdown() {
    const slug = slugifyProjectName(plan.prd?.project_name || plan.brief?.project_name || plan.title);
    const md = exportFullPlanMarkdown(
      { brief: plan.brief, prd: plan.prd, roadmap: plan.roadmap, tasks: plan.tasks },
      { title: plan.title, idea: plan.idea, domainPack: plan.domainPack, starterId: plan.starterId }
    );
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `planforge-${slug}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast(`Planning lengkap planforge-${slug}.md diunduh`);
  }

  async function handleDownloadZip() {
    setExportingZip(true);
    try {
      const res = await fetch("/api/connect/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: plan.title,
          idea: plan.idea,
          starterId: plan.starterId,
          domainPack: plan.domainPack,
          agentKey,
          connectMode,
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

  const hasAnyPlanDoc = Boolean(plan.brief || plan.prd || plan.roadmap || hasTasks);

  if (!hasTasks) {
    return (
      <div className={`${cardCls} rounded-[24px] p-10 text-center`}>
        <div
          className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border ${
            isDay
              ? "border-blue-200 bg-blue-50 text-[#2563eb]"
              : "border-white/12 bg-white/[0.05] text-white"
          }`}
        >
          <Plug className="h-5 w-5" />
        </div>
        <h2
          className={`font-display mt-4 text-base font-semibold ${
            isDay ? "text-[#0f172a]" : "text-white"
          }`}
        >
          {hasAnyPlanDoc
            ? "Dokumen planning sudah bisa diunduh — Tasks belum dibuat untuk Connect IDE"
            : "Rencana belum siap dihubungkan ke IDE"}
        </h2>
        <p
          className={`mx-auto mt-1.5 max-w-md text-xs leading-relaxed ${
            isDay ? "text-[#475569]" : "text-slate-400"
          }`}
        >
          {hasAnyPlanDoc
            ? "Kamu sudah bisa langsung mengunduh Brief/PRD/SOP dalam format .md atau .zip sekarang juga. Untuk 1-Klik Connect dengan worker.mjs, lanjutkan rencana sampai tahap Tasks."
            : "Bangun rencana proyek hingga tahap Tasks terlebih dahulu agar .planforge/plan.json dan worker.mjs dapat dipasang ke folder lokal."}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {hasAnyPlanDoc && (
            <>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition ${
                  isDay
                    ? "border-[#0f172a]/15 bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                    : "border-white/15 bg-white/[0.08] text-white hover:bg-white/15"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>Unduh Planning (.md)</span>
              </button>
              <button
                type="button"
                disabled={exportingZip}
                onClick={() => void handleDownloadZip()}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition disabled:opacity-50 ${
                  isDay
                    ? "border-[#0f172a]/15 bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                    : "border-white/15 bg-white/[0.08] text-white hover:bg-white/15"
                }`}
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exportingZip ? "Mengemas ZIP..." : "Unduh Bundel (.zip)"}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onJumpToStudio}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
              isDay
                ? "bg-[#0f172a] text-white shadow-[0_8px_20px_rgba(15,23,42,0.16)] hover:bg-[#1e293b]"
                : "bg-white text-[#090b10] shadow-[0_6px_20px_rgba(255,255,255,0.15)] hover:bg-slate-100"
            }`}
          >
            <span>Kembali ke Plan Studio</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Verification-Code Green Wave Readiness Hero Banner */}
      <div
        className={`relative overflow-hidden rounded-[22px] border px-5 py-4 ${
          blockersCount === 0
            ? isDay
              ? "border-emerald-200 bg-white shadow-[0_6px_22px_rgba(16,185,129,0.08)]"
              : "border-emerald-400/25 bg-[#0c1412] shadow-[inset_0_1px_0_rgba(52,211,153,0.14),0_14px_34px_rgba(0,0,0,0.45)]"
            : isDay
              ? "border-amber-300 bg-amber-50/85 text-amber-950"
              : "border-amber-400/30 bg-[#17120a] text-amber-100"
        }`}
        style={
          blockersCount === 0
            ? {
                backgroundImage: isDay
                  ? "radial-gradient(ellipse 46% 140% at 4% 50%, rgba(16,185,129,0.14) 0%, rgba(16,185,129,0.03) 56%, transparent 80%)"
                  : "radial-gradient(ellipse 46% 140% at 4% 50%, rgba(16,185,129,0.22) 0%, rgba(16,185,129,0.05) 54%, transparent 80%)",
                contain: "layout style"
              }
            : { contain: "layout style" }
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            {blockersCount === 0 ? (
              /* Signature Green Checkmark Wave Emblem (Zero Heavy Blur) */
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border ${
                  isDay
                    ? "border-emerald-300/70 bg-emerald-50"
                    : "border-emerald-400/30 bg-emerald-500/12"
                }`}
              >
                <div
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-white"
                  style={{
                    boxShadow: isDay
                      ? "0 0 0 3px rgba(16,185,129,0.16)"
                      : "0 0 18px rgba(16,185,129,0.45)"
                  }}
                >
                  <Check className="h-4 w-4 stroke-[2.75]" />
                </div>
              </div>
            ) : (
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${
                  isDay
                    ? "border-amber-300 bg-amber-100 text-amber-700"
                    : "border-amber-400/35 bg-amber-500/15 text-amber-300"
                }`}
              >
                <AlertTriangle className="h-4 w-4" />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <strong
                  className={`text-[13.5px] font-semibold ${
                    blockersCount === 0
                      ? isDay
                        ? "text-[#0f172a]"
                        : "text-white"
                      : isDay
                        ? "text-amber-950"
                        : "text-amber-100"
                  }`}
                >
                  {blockersCount === 0
                    ? "Rencana Terverifikasi · Siap 1-Klik Connect MCP"
                    : `Ada ${blockersCount} Blocker di Smart Health v2`}
                </strong>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${
                    blockersCount === 0
                      ? isDay
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-emerald-400/25 bg-emerald-500/14 text-emerald-300"
                      : isDay
                        ? "border-amber-300 bg-white text-amber-800"
                        : "border-amber-400/30 bg-amber-500/15 text-amber-200"
                  }`}
                >
                  {plan.tasks?.tasks.length} task
                </span>
              </div>
              <p
                className={`mt-0.5 font-mono text-[11px] ${
                  blockersCount === 0
                    ? isDay
                      ? "text-[#475569]"
                      : "text-emerald-200/80"
                    : isDay
                      ? "text-amber-900/80"
                      : "text-amber-200/80"
                }`}
              >
                fingerprint: {fingerprint} · server: {previewServerName}
              </p>
            </div>
          </div>

          {blockersCount > 0 ? (
            <button
              type="button"
              onClick={onJumpToHealth}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
                isDay
                  ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                  : "bg-white text-[#090b10] hover:bg-slate-100"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Bereskan di Health</span>
            </button>
          ) : (
            plan.connectMeta && (
              <button
                type="button"
                onClick={onJumpToMonitor}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                  isDay
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                }`}
              >
                <span>Buka Live Monitor</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )
          )}
        </div>
      </div>

      {/* Quick Direct Download Bar (Zero MCP / Cloud-Ready) */}
      <section className={`${cardCls} rounded-[22px] px-5 py-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <span
              className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-[#2563eb]" : "text-sky-300"
              }`}
            >
              Unduh Langsung · Portabel &amp; Siap Cloud
            </span>
            <h2
              className={`font-display mt-0.5 text-[15px] font-bold tracking-[-0.015em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Unduh Planning (.md) atau Bundel Proyek Portabel (.zip)
            </h2>
            <p className={`mt-0.5 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
              Berisi <code>PLANNING-LENGKAP.md</code>, <code>.planforge/</code>, <code>worker.mjs</code>, dan config MCP proyek (<code>.codex/config.toml</code> / <code>.mcp.json</code> / <code>.cursor/mcp.json</code>) tanpa path komputer siapa pun.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition ${
                isDay
                  ? "border-[#0f172a]/15 bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                  : "border-white/15 bg-white/[0.06] text-white hover:bg-white/12"
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              <span>Unduh .md</span>
            </button>
            <button
              type="button"
              disabled={exportingZip}
              onClick={() => void handleDownloadZip()}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition disabled:opacity-45 ${
                isDay
                  ? "bg-[#0f172a] text-white shadow-[0_6px_16px_rgba(15,23,42,0.16)] hover:bg-[#1e293b]"
                  : "bg-white text-[#090b10] shadow-[0_6px_18px_rgba(255,255,255,0.14)] hover:bg-slate-100"
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exportingZip ? "Mengemas ZIP..." : "Unduh .zip Portabel"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Primary Card: 1-Click Local Folder MCP Bridge */}
      <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-[#2563eb]" : "text-emerald-300"
              }`}
            >
              Jalur Utama · MCP Bridge
            </span>
            <h2
              className={`font-display mt-1 text-[17px] font-bold tracking-[-0.02em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              1-Klik Connect ke Folder Proyek Lokal (<code>worker.mjs</code>)
            </h2>
            <p className={`mt-1 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
              Menulis paket{" "}
              <code
                className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                  isDay ? "bg-[#f1f5f9] text-[#0f172a]" : "bg-white/10 text-slate-200"
                }`}
              >
                .planforge/
              </code>
              , menyalin{" "}
              <code
                className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                  isDay ? "bg-[#f1f5f9] text-[#0f172a]" : "bg-white/10 text-slate-200"
                }`}
              >
                worker.mjs
              </code>
              , dan memasang konfigurasi MCP + file aturan agen secara otomatis.
            </p>
          </div>

          <span
            className={`rounded-full border px-3 py-1 font-mono text-[10.5px] ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#475569]"
                : "border-white/10 bg-white/[0.04] text-slate-300"
            }`}
          >
            {connectMode === "cli-only" ? "mode: cli-terminal" : `server: ${previewServerName}`}
          </span>
        </div>

        {/* Step 01: Connection Mode Selector (1x Global MCP / Zero-MCP CLI / Legacy Per-Project) */}
        <div className="mt-5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-5 items-center rounded-md px-1.5 font-mono text-[10px] font-semibold ${
                  isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
                }`}
              >
                01
              </span>
              <span
                className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] ${
                  isDay ? "text-[#334155]" : "text-slate-300"
                }`}
              >
                Pilih Mode Koneksi
              </span>
            </div>
            <span className={`text-[11px] ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
              Bebas ribet edit pengaturan MCP tiap ganti proyek
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {(
              [
                {
                  id: "cli-only" as const,
                  title: "Tanpa MCP (CLI)",
                  badge: "Paling Mudah",
                  desc: "0% setting MCP. Jalan langsung di Codex CLI, Claude, Cursor, VS Code, atau terminal lewat `node worker.mjs cli next`.",
                  icon: Terminal
                },
                {
                  id: "project-mcp" as const,
                  title: "MCP di Folder Proyek",
                  badge: "Auto di Folder",
                  desc: "Otomatis menaruh config MCP (.codex/config.toml, .mcp.json, .cursor/mcp.json, .vscode/mcp.json) langsung di folder proyek & ZIP.",
                  icon: Plug
                },
                {
                  id: "global-mcp" as const,
                  title: "Global MCP (1x Lokal)",
                  badge: "Lokal 1x",
                  desc: "Khusus localhost: pakai 1 router global di Home (~/.planforge) tanpa menulis config MCP proyek lokal yang saling menimpa.",
                  icon: Globe
                }
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = connectMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setConnectMode(opt.id);
                    setReceipt(null);
                  }}
                  className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                    active
                      ? isDay
                        ? "border-[#0f172a] bg-[#0f172a] text-white shadow-[0_6px_18px_rgba(15,23,42,0.14)]"
                        : "border-white bg-white text-[#090b10] shadow-[0_6px_20px_rgba(255,255,255,0.14)]"
                      : isDay
                        ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#0f172a] hover:border-[#0f172a]/25 hover:bg-white"
                        : "border-white/10 bg-white/[0.03] text-white hover:border-white/25 hover:bg-white/[0.06]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="text-xs font-bold">{opt.title}</span>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] ${
                          opt.id === "cli-only"
                            ? "bg-[#16a34a] text-white"
                            : active
                              ? isDay
                                ? "bg-white/18 text-white"
                                : "bg-[#090b10]/12 text-[#090b10]"
                              : isDay
                                ? "bg-[#0f172a]/[0.07] text-[#334155]"
                                : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {opt.badge}
                      </span>
                    </div>
                    <p
                      className={`mt-2 text-[11.5px] leading-relaxed ${
                        active
                          ? isDay
                            ? "text-slate-200"
                            : "text-[#334155]"
                          : isDay
                            ? "text-[#475569]"
                            : "text-slate-400"
                      }`}
                    >
                      {opt.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Contextual Status / 1-Click Global Installer Strip */}
          {connectMode === "global-mcp" && (
            <div
              className={`mt-3 rounded-2xl border p-3.5 sm:p-4 ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-[#f8fafc]"
                  : "border-white/12 bg-[#080a0f]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {globalStatus && globalStatus.installedCount > 0 ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#16a34a] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-white">
                        <Check className="h-3 w-3 stroke-[2.75]" />
                        <span>
                          Global MCP Terpasang ({globalStatus.installedCount} IDE)
                        </span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                          isDay
                            ? "border-[#0f172a]/20 bg-white text-[#0f172a]"
                            : "border-white/20 bg-white/10 text-white"
                        }`}
                      >
                        <Globe className="h-3 w-3" />
                        <span>
                          {loadingGlobalStatus
                            ? "Memeriksa status IDE..."
                            : "Belum Terpasang — Pasang 1x Saja"}
                        </span>
                      </span>
                    )}

                    {globalStatus && globalStatus.legacyTotalCount > 0 && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                          isDay
                            ? "border-amber-300 bg-white text-amber-900"
                            : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {globalStatus.legacyTotalCount} entri MCP proyek lama terdeteksi
                      </span>
                    )}
                  </div>

                  <p className={`text-[11.5px] leading-relaxed ${isDay ? "text-[#334155]" : "text-slate-300"}`}>
                    {globalStatus && globalStatus.installedCount > 0 ? (
                      <>
                        Aktif di:{" "}
                        <strong className={isDay ? "text-[#0f172a]" : "text-white"}>
                          {globalStatus.targets
                            .filter((t) => t.globalInstalled)
                            .map((t) => t.label)
                            .join(" · ")}
                        </strong>
                        . Router universal:{" "}
                        <code className="font-mono text-[10.5px]">{globalStatus.scriptPath}</code>
                      </>
                    ) : (
                      "Klik tombol di kanan sekali saja untuk mendaftarkan 1 server 'planforge' ke IDE yang terdeteksi di komputermu. Proyek berikutnya tidak perlu otak-atik Pengaturan MCP lagi."
                    )}
                  </p>

                  {globalStatus && globalStatus.legacyTotalCount > 0 && (
                    <label
                      className={`inline-flex cursor-pointer items-center gap-1.5 pt-0.5 text-[11px] ${
                        isDay ? "text-[#475569]" : "text-slate-400"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={pruneLegacy}
                        onChange={(e) => setPruneLegacy(e.target.checked)}
                        style={{ colorScheme: isDay ? "light" : "dark" }}
                        className="h-3.5 w-3.5 rounded accent-[#16a34a]"
                      />
                      <span>
                        Sekalian rapikan {globalStatus.legacyTotalCount} entri{" "}
                        <code className="font-mono">planforge-*</code> lama di konfigurasi IDE
                      </span>
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={installingGlobal}
                    onClick={() => void handleInstallGlobalMcp()}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition disabled:opacity-45 ${
                      globalStatus &&
                      globalStatus.installedCount > 0 &&
                      globalStatus.legacyTotalCount === 0 &&
                      (!globalStatus.targets.some((t) => t.key === agentKey) ||
                        globalStatus.targets.some((t) => t.key === agentKey && t.globalInstalled))
                        ? isDay
                          ? "border border-[#0f172a]/15 bg-white text-[#0f172a] hover:bg-[#f1f5f9]"
                          : "border border-white/15 bg-white/10 text-white hover:bg-white/15"
                        : "bg-[#16a34a] text-white hover:bg-[#15803d]"
                    }`}
                  >
                    <Globe className={`h-3.5 w-3.5 ${installingGlobal ? "animate-spin" : ""}`} />
                    <span>
                      {installingGlobal
                        ? "Memasang Global MCP..."
                        : globalStatus &&
                            globalStatus.installedCount > 0 &&
                            (!globalStatus.targets.some((t) => t.key === agentKey) ||
                              globalStatus.targets.some((t) => t.key === agentKey && t.globalInstalled))
                          ? globalStatus.legacyTotalCount > 0
                            ? `Rapikan ${globalStatus.legacyTotalCount} MCP Lama`
                            : "Sinkron Ulang Global MCP"
                          : "Pasang Global MCP 1x ke IDE"}
                    </span>
                  </button>
                </div>
              </div>

              {globalInstallNote && (
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#16a34a] px-3.5 py-2.5 text-xs font-semibold text-white">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 stroke-[2.75]" />
                  <span>{globalInstallNote}</span>
                </div>
              )}
            </div>
          )}

          {connectMode === "cli-only" && (
            <div
              className={`mt-3 rounded-2xl border px-4 py-3 text-[11.5px] leading-relaxed ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#334155]"
                  : "border-white/12 bg-[#080a0f] text-slate-300"
              }`}
            >
              <strong className={isDay ? "text-[#0f172a]" : "text-white"}>
                0% Konfigurasi Pengaturan IDE:
              </strong>{" "}
              PlanForge tidak menyentuh file konfigurasi MCP mana pun. Agen coding langsung
              menjalankan mandor Worker v2 di terminal proyek lewat{" "}
              <code className="font-mono font-semibold">node worker.mjs cli next</code> dan{" "}
              <code className="font-mono font-semibold">node worker.mjs cli done</code> — kompatibel
              dengan seluruh IDE dan agen terminal.
            </div>
          )}

          {connectMode === "project-mcp" && (
            <div
              className={`mt-3 rounded-2xl border px-4 py-3 text-[11.5px] leading-relaxed ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#334155]"
                  : "border-white/12 bg-[#080a0f] text-slate-300"
              }`}
            >
              <strong className={isDay ? "text-[#0f172a]" : "text-white"}>
                Mode Klasik (Per-Proyek):
              </strong>{" "}
              Mendaftarkan server khusus{" "}
              <code className="font-mono font-semibold">{mcpServerNameV2(previewDir)}</code> ke
              pengaturan IDE kamu (perlu klik Reload/Refresh MCP setiap kali membuat proyek baru).
            </div>
          )}
        </div>

        {/* Step 02: Agent Selector Grid */}
        <div className="mt-5">
          <div className="mb-2.5 flex items-center gap-2">
            <span
              className={`inline-flex h-5 items-center rounded-md px-1.5 font-mono text-[10px] font-semibold ${
                isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
              }`}
            >
              02
            </span>
            <label
              className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] ${
                isDay ? "text-[#334155]" : "text-slate-300"
              }`}
            >
              Pilih IDE / Agen Coding (Format File Aturan)
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {Object.values(CONNECT_AGENTS).map((ag) => {
              const active = agentKey === ag.key;
              const logo = getAgentLogo(ag.key, isDay);
              return (
                <button
                  key={ag.key}
                  type="button"
                  onClick={() => setAgentKey(ag.key)}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                    active
                      ? isDay
                        ? "border-[#2563eb] bg-blue-50/75 text-[#0f172a] shadow-[0_2px_10px_rgba(37,99,235,0.10)]"
                        : "border-emerald-400/45 bg-emerald-500/[0.10] text-white"
                      : isDay
                        ? "border-[#0f172a]/[0.09] bg-[#f8fafc]/70 text-[#334155] hover:border-[#0f172a]/20 hover:bg-white hover:text-[#0f172a]"
                        : "border-white/10 bg-white/[0.025] text-slate-300 hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border ${
                      logo.framed
                        ? isDay
                          ? "border-[#0f172a]/[0.08] bg-white p-0.5"
                          : "border-white/12 bg-white/[0.06] p-0.5"
                        : active
                          ? isDay
                            ? "border-blue-200 bg-white p-1.5"
                            : "border-emerald-400/30 bg-white/[0.07] p-1.5"
                          : isDay
                            ? "border-[#0f172a]/[0.08] bg-white p-1.5"
                            : "border-white/10 bg-white/[0.05] p-1.5"
                    }`}
                  >
                    <img
                      src={logo.src}
                      alt={ag.label}
                      width={24}
                      height={24}
                      decoding="async"
                      className={`h-full w-full object-contain ${logo.framed ? "rounded-[5px]" : ""}`}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-xs font-semibold">{ag.label}</span>
                      {active && (
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            isDay ? "bg-[#2563eb]" : "bg-emerald-400"
                          }`}
                        />
                      )}
                    </div>
                    <span
                      className={`mt-0.5 block truncate font-mono text-[10px] ${
                        active
                          ? isDay
                            ? "text-[#1d4ed8]"
                            : "text-emerald-300/90"
                          : isDay
                            ? "text-[#64748b]"
                            : "text-slate-500"
                      }`}
                    >
                      {ag.rules}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 03: Target Folder Picker + Input */}
        <div className="mt-5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-5 items-center rounded-md px-1.5 font-mono text-[10px] font-semibold ${
                  isDay ? "bg-[#0f172a] text-white" : "bg-white text-[#090b10]"
                }`}
              >
                03
              </span>
              <label
                htmlFor="connect-project-dir"
                className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] ${
                  isDay ? "text-[#334155]" : "text-slate-300"
                }`}
              >
                Pilih Folder Proyek Lokal
              </label>
            </div>
            <span className={`text-[11px] ${isDay ? "text-[#64748b]" : "text-slate-500"}`}>
              Klik tombol Pilih Folder agar tidak perlu mengetik path manual
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleOpenFolderPicker}
              className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold transition ${
                isDay
                  ? "border-[#0f172a]/15 bg-[#f8fafc] text-[#0f172a] hover:border-[#0f172a]/30 hover:bg-[#f1f5f9]"
                  : "border-white/14 bg-white/[0.06] text-white hover:bg-white/12"
              }`}
            >
              <FolderSearch className="h-4 w-4" />
              <span>Pilih Folder</span>
            </button>

            <div className="relative flex-1">
              <FolderOpen
                className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${
                  isDay ? "text-[#64748b]" : "text-slate-500"
                }`}
              />
              <input
                id="connect-project-dir"
                type="text"
                value={projectDir}
                onChange={(e) => {
                  setProjectDir(e.target.value);
                  if (pickedFolderBanner && e.target.value.trim() !== pickedFolderBanner) {
                    setPickedFolderBanner("");
                  }
                }}
                placeholder="Klik 'Pilih Folder' atau tempel path: D:\PROJECTS\proyek-saya"
                className={`h-10 w-full rounded-xl border pl-9 pr-3 font-mono text-xs outline-none transition ${
                  isDay
                    ? "border-[#0f172a]/[0.11] bg-[#f8fafc] text-[#0f172a] placeholder-[#94a3b8] focus:border-[#2563eb] focus:bg-white"
                    : "border-white/12 bg-[#080a0f] text-white placeholder-slate-500 focus:border-white/25"
                }`}
              />
            </div>

            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleConnectLocal()}
              className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-xs font-semibold transition disabled:opacity-45 ${
                isDay
                  ? "bg-[#0f172a] text-white shadow-[0_8px_20px_rgba(15,23,42,0.18)] hover:bg-[#1e293b]"
                  : "bg-white text-[#090b10] shadow-[0_6px_22px_rgba(255,255,255,0.16)] hover:bg-slate-100"
              }`}
            >
              <Plug className="h-3.5 w-3.5" />
              <span>
                {connecting
                  ? "Menyiapkan & Audit..."
                  : connectMode === "global-mcp"
                    ? "1-Klik Siapkan Folder (Global MCP)"
                    : connectMode === "cli-only"
                      ? "1-Klik Siapkan Folder (Tanpa MCP)"
                      : "1-Klik Connect & Pasang MCP"}
              </span>
            </button>
          </div>

          {pickedFolderBanner && pickedFolderBanner === projectDir.trim() && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl bg-[#16a34a] px-3.5 py-2 text-xs font-semibold text-white">
              <Check className="h-3.5 w-3.5 shrink-0 text-white" />
              <span className="min-w-0 flex-1 truncate">
                Folder terpilih: <code className="font-mono font-bold">{pickedFolderBanner}</code> — siap dihubungkan.
              </span>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <label
              className={`inline-flex cursor-pointer items-center gap-2 text-xs ${
                isDay ? "text-[#475569]" : "text-slate-400"
              }`}
            >
              <input
                type="checkbox"
                checked={includeStarter}
                onChange={(e) => setIncludeStarter(e.target.checked)}
                style={{ colorScheme: isDay ? "light" : "dark" }}
                className={`h-3.5 w-3.5 rounded ${
                  isDay ? "accent-[#2563eb]" : "accent-emerald-400"
                }`}
              />
              <span>
                Salin file fondasi resmi{" "}
                <code
                  className={`rounded px-1 py-0.5 font-mono text-[11px] ${
                    isDay ? "bg-[#f1f5f9] text-[#0f172a]" : "bg-white/10 text-slate-200"
                  }`}
                >
                  starter/
                </code>{" "}
                Next.js Full-Stack jika belum ada (tidak menimpa file yang sudah ada).
              </span>
            </label>

            {projectDir.trim() && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={checkingDoctor || refreshingConn}
                  onClick={() => void handleRunDoctor(false)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition disabled:opacity-45 ${
                    isDay
                      ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#334155] hover:bg-white hover:text-[#0f172a]"
                      : "border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Activity
                    className={`h-3 w-3 ${isDay ? "text-[#2563eb]" : "text-emerald-400"}`}
                  />
                  <span>{checkingDoctor ? "Mengecek..." : "Cek Status Koneksi"}</span>
                </button>
                <button
                  type="button"
                  disabled={checkingDoctor || refreshingConn || resumingConn}
                  onClick={() => void handleRunDoctor(true)}
                  title="Segarkan proses connector lama untuk proyek ini secara otomatis tanpa buka terminal"
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition disabled:opacity-45 ${
                    isDay
                      ? "border-[#0f172a]/[0.10] bg-[#f8fafc] text-[#334155] hover:bg-white hover:text-[#0f172a]"
                      : "border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isDay ? "text-[#2563eb]" : "text-sky-300"} ${
                      refreshingConn ? "animate-spin" : ""
                    }`}
                  />
                  <span>{refreshingConn ? "Menyegarkan..." : "Refresh Koneksi"}</span>
                </button>
                <button
                  type="button"
                  disabled={checkingDoctor || refreshingConn || resumingConn}
                  onClick={() => void handleOneClickResumeFromConnect()}
                  title="Pertahankan batas dan verifikasi, perbarui Worker, lalu salin prompt lanjut"
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition disabled:opacity-45 ${
                    isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      : "border-emerald-400/30 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20"
                  }`}
                >
                  <Wrench
                    className={`h-3 w-3 ${isDay ? "text-emerald-600" : "text-emerald-300"} ${
                      resumingConn ? "animate-spin" : ""
                    }`}
                  />
                  <span>{resumingConn ? "Memulihkan..." : "Pulihkan & Lanjut"}</span>
                </button>
              </div>
            )}
          </div>

          {resumeStatus && <p role="status" className="whitespace-pre-line text-sm">{resumeStatus}</p>}
          {resumeBanner && (
            <div
              className={`mt-3 space-y-2 rounded-2xl border p-3.5 text-xs ${
                isDay
                  ? "border-emerald-200 bg-emerald-50/75 text-emerald-950"
                  : "border-emerald-400/30 bg-emerald-500/10 text-emerald-100"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className={isDay ? "text-emerald-900" : "text-emerald-200"}>
                  Siap Lanjut dari {resumeBanner.nextLabel} (Prompt Tersalin!)
                </strong>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(resumeBanner.prompt);
                    onToast("Prompt Lanjut tersalin!");
                  }}
                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 font-mono text-[10.5px] transition ${
                    isDay
                      ? "border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"
                      : "border-emerald-400/30 bg-black/30 text-emerald-200 hover:bg-black/50"
                  }`}
                >
                  <Copy className="h-3 w-3" />
                  <span>Salin Prompt Lanjut</span>
                </button>
              </div>
              {resumeBanner.recommendations.map(note => <p key={note}>{note}</p>)}
              {resumeBanner.actions.length > 0 && (
                <p
                  className={`text-[11px] ${
                    isDay ? "text-emerald-800" : "text-emerald-100/90"
                  }`}
                >
                  {resumeBanner.actions.join(" · ")}
                </p>
              )}
              <p className={`text-[11px] ${isDay ? "text-[#334155]" : "text-slate-300"}`}>
                Di IDE: klik Refresh/Reconnect MCP (atau Ctrl+Shift+P → Reload Window) lalu tekan
                Ctrl+V di chat agen.
              </p>
            </div>
          )}

          {error && (
            <p
              className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                isDay
                  ? "border-rose-200 bg-rose-50 text-rose-700"
                  : "border-rose-400/30 bg-rose-500/12 text-rose-200"
              }`}
            >
              {error}
            </p>
          )}

          {/* Live Pre-Flight Connection & Audit Verification Wave Banner */}
          {diagnostics && (
            <div
              className={`mt-4 overflow-hidden rounded-2xl border p-4 sm:p-5 ${
                diagnostics.audit.ok
                  ? isDay
                    ? "border-emerald-200 bg-emerald-50/55"
                    : "border-emerald-400/30 bg-[#0b1512]"
                  : isDay
                    ? "border-rose-200 bg-rose-50/75"
                    : "border-rose-400/35 bg-rose-500/10"
              }`}
              style={
                diagnostics.audit.ok
                  ? {
                      backgroundImage: isDay
                        ? "radial-gradient(ellipse 52% 110% at 8% 12%, rgba(16,185,129,0.16) 0%, transparent 72%)"
                        : "radial-gradient(ellipse 52% 110% at 8% 12%, rgba(16,185,129,0.22) 0%, transparent 72%)"
                    }
                  : undefined
              }
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  {diagnostics.audit.ok ? (
                    <div
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${
                        isDay
                          ? "border-emerald-300 bg-white"
                          : "border-emerald-400/35 bg-emerald-500/15"
                      }`}
                    >
                      <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                      </div>
                    </div>
                  ) : (
                    <AlertTriangle
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        isDay ? "text-rose-600" : "text-rose-400"
                      }`}
                    />
                  )}
                  <div>
                    <h3
                      className={`text-sm font-semibold ${
                        isDay ? "text-[#0f172a]" : "text-white"
                      }`}
                    >
                      {diagnostics.audit.ok
                        ? "BERHASIL TERHUBUNG & LOLOS AUDIT (0 ERROR)"
                        : `PERLU PERHATIAN · AUDIT MENEMUKAN ${diagnostics.audit.errors} ERROR`}
                    </h3>
                    <p
                      className={`mt-0.5 text-xs ${
                        isDay ? "text-[#334155]" : "text-slate-300"
                      }`}
                    >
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
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-[#0e0f15] hover:bg-amber-300"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshingConn ? "animate-spin" : ""}`}
                    />
                    <span>1-Klik Refresh Connector</span>
                  </button>
                )}
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div
                  className={`rounded-xl border p-3 ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-white"
                      : "border-white/10 bg-black/35"
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] uppercase ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    1. Audit Rencana
                  </span>
                  <p
                    className={`mt-1 text-xs font-semibold ${
                      diagnostics.audit.ok
                        ? isDay
                          ? "text-emerald-700"
                          : "text-emerald-300"
                        : isDay
                          ? "text-rose-700"
                          : "text-rose-300"
                    }`}
                  >
                    {diagnostics.audit.ok
                      ? `Lolos · ${diagnostics.audit.tasks || plan.tasks?.tasks.length || 0} task · 0 error`
                      : `${diagnostics.audit.errors} error · ${diagnostics.audit.warnings} warning`}
                  </p>
                  <p
                    className={`mt-0.5 font-mono text-[10.5px] ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    {diagnostics.doctor.behaviorTasks} task punya behavior UI
                  </p>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-white"
                      : "border-white/10 bg-black/35"
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] uppercase ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    2. Status Connector IDE
                  </span>
                  <p
                    className={`mt-1 text-xs font-semibold ${
                      diagnostics.doctor.state === "connected_fresh"
                        ? isDay
                          ? "text-emerald-700"
                          : "text-emerald-300"
                        : diagnostics.doctor.state === "stale"
                          ? isDay
                            ? "text-amber-700"
                            : "text-amber-300"
                          : isDay
                            ? "text-[#1d4ed8]"
                            : "text-sky-300"
                    }`}
                  >
                    {diagnostics.doctor.state === "connected_fresh"
                      ? `Aktif & Fresh (PID ${diagnostics.doctor.pid})`
                      : diagnostics.doctor.state === "stale"
                        ? `Connector Lama (PID ${diagnostics.doctor.pid})`
                        : "Siap Menyala Saat Prompt Dikirim"}
                  </p>
                  <p
                    className={`mt-0.5 text-[10.5px] leading-snug ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    {diagnostics.doctor.summary}
                  </p>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    isDay
                      ? "border-[#0f172a]/[0.08] bg-white"
                      : "border-white/10 bg-black/35"
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] uppercase ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    3. Browser Verifikasi UI
                  </span>
                  <p
                    className={`mt-1 text-xs font-semibold ${
                      diagnostics.doctor.browserDetected
                        ? isDay
                          ? "text-emerald-700"
                          : "text-emerald-300"
                        : isDay
                          ? "text-amber-700"
                          : "text-amber-300"
                    }`}
                  >
                    {diagnostics.doctor.browserDetected
                      ? "Browser Siap (Edge/Chrome)"
                      : "Browser belum terdeteksi"}
                  </p>
                  <p
                    className={`mt-0.5 truncate font-mono text-[10.5px] ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    {diagnostics.doctor.browserPath || "Otomatis dipakai worker untuk cek UI"}
                  </p>
                </div>
              </div>

              {diagnostics.mcpCheck && (
                <div
                  className={`mt-3 rounded-xl border p-3.5 ${
                    isDay
                      ? "border-[#0f172a]/[0.09] bg-white/95"
                      : "border-white/10 bg-black/40"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p
                        className={`font-mono text-[10px] font-semibold uppercase tracking-[0.08em] ${
                          isDay ? "text-[#334155]" : "text-slate-300"
                        }`}
                      >
                        Diagnostik MCP 3 Lapis (Mandiri via Node — Tanpa CLI Host)
                      </p>
                      <p
                        className={`mt-0.5 truncate font-mono text-[10.5px] ${
                          isDay ? "text-[#64748b]" : "text-slate-400"
                        }`}
                        title={diagnostics.mcpCheck.nodePath}
                      >
                        Node: {diagnostics.mcpCheck.nodePath} ({diagnostics.mcpCheck.nodeVersion})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          "mcp-check-cmd",
                          "node worker.mjs cli mcp-check",
                          "Perintah diagnostik MCP mandiri"
                        )
                      }
                      className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 font-mono text-[10.5px] transition ${
                        isDay
                          ? "border-[#0f172a]/12 bg-[#f8fafc] text-[#0f172a] hover:bg-white"
                          : "border-white/12 bg-white/[0.06] text-slate-200 hover:bg-white/12"
                      }`}
                    >
                      <Copy className="h-3 w-3" />
                      <span>Salin cli mcp-check</span>
                    </button>
                  </div>

                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div
                      className={`rounded-lg border p-2.5 ${
                        isDay
                          ? "border-[#0f172a]/[0.07] bg-[#f8fafc]"
                          : "border-white/8 bg-white/[0.025]"
                      }`}
                    >
                      <span
                        className={`font-mono text-[9.5px] uppercase ${
                          isDay ? "text-[#64748b]" : "text-slate-400"
                        }`}
                      >
                        Lapis 1 · Config Tersimpan
                      </span>
                      <p
                        className={`mt-0.5 text-[11.5px] font-semibold ${
                          diagnostics.mcpCheck.layers.configSaved.status === "ok"
                            ? isDay
                              ? "text-emerald-700"
                              : "text-emerald-300"
                            : diagnostics.mcpCheck.layers.configSaved.status === "conflict"
                              ? isDay
                                ? "text-rose-700"
                                : "text-rose-300"
                              : isDay
                                ? "text-amber-700"
                                : "text-amber-300"
                        }`}
                      >
                        {diagnostics.mcpCheck.layers.configSaved.status === "ok"
                          ? `OK · ${diagnostics.mcpCheck.layers.configSaved.localCount} lokal, ${diagnostics.mcpCheck.layers.configSaved.globalCount} global`
                          : diagnostics.mcpCheck.layers.configSaved.status === "conflict"
                            ? `Konflik (${diagnostics.mcpCheck.conflicts.length || 1} temuan)`
                            : "Belum ada config MCP"}
                      </p>
                      <p
                        className={`mt-0.5 text-[10.5px] leading-snug ${
                          isDay ? "text-[#475569]" : "text-slate-400"
                        }`}
                      >
                        {diagnostics.mcpCheck.layers.configSaved.summary}
                      </p>
                    </div>

                    <div
                      className={`rounded-lg border p-2.5 ${
                        isDay
                          ? "border-[#0f172a]/[0.07] bg-[#f8fafc]"
                          : "border-white/8 bg-white/[0.025]"
                      }`}
                    >
                      <span
                        className={`font-mono text-[9.5px] uppercase ${
                          isDay ? "text-[#64748b]" : "text-slate-400"
                        }`}
                      >
                        Lapis 2 · Server &amp; Handshake MCP
                      </span>
                      <p
                        className={`mt-0.5 text-[11.5px] font-semibold ${
                          diagnostics.mcpCheck.layers.serverHandshake.ok
                            ? isDay
                              ? "text-emerald-700"
                              : "text-emerald-300"
                            : isDay
                              ? "text-rose-700"
                              : "text-rose-300"
                        }`}
                      >
                        {diagnostics.mcpCheck.layers.serverHandshake.ok
                          ? `Lulus · ${diagnostics.mcpCheck.layers.serverHandshake.toolCount} tool · ${diagnostics.mcpCheck.layers.serverHandshake.latencyMs ?? 0} ms`
                          : "Gagal startup / handshake"}
                      </p>
                      <p
                        className={`mt-0.5 text-[10.5px] leading-snug ${
                          isDay ? "text-[#475569]" : "text-slate-400"
                        }`}
                      >
                        {diagnostics.mcpCheck.layers.serverHandshake.summary}
                      </p>
                    </div>

                    <div
                      className={`rounded-lg border p-2.5 ${
                        isDay
                          ? "border-[#0f172a]/[0.07] bg-[#f8fafc]"
                          : "border-white/8 bg-white/[0.025]"
                      }`}
                    >
                      <span
                        className={`font-mono text-[9.5px] uppercase ${
                          isDay ? "text-[#64748b]" : "text-slate-400"
                        }`}
                      >
                        Lapis 3 · Tool di Sesi Agent
                      </span>
                      <p
                        className={`mt-0.5 text-[11.5px] font-semibold ${
                          isDay ? "text-[#1d4ed8]" : "text-sky-300"
                        }`}
                      >
                        Perlu Konfirmasi Host
                      </p>
                      <p
                        className={`mt-0.5 text-[10.5px] leading-snug ${
                          isDay ? "text-[#475569]" : "text-slate-400"
                        }`}
                      >
                        Server hidup belum menjamin host memuat tool. Jika{" "}
                        <code className="font-mono">plan_status</code> belum muncul di chat,
                        langsung pakai jalur CLI.
                      </p>
                    </div>
                  </div>

                  {diagnostics.mcpCheck.conflicts.length > 0 && (
                    <div
                      className={`mt-2.5 rounded-lg border p-2.5 text-[11px] ${
                        isDay
                          ? "border-rose-200 bg-rose-50 text-rose-800"
                          : "border-rose-400/30 bg-rose-500/12 text-rose-200"
                      }`}
                    >
                      <p className="font-semibold">Konflik Konfigurasi Lokal vs Global Terdeteksi:</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4">
                        {diagnostics.mcpCheck.conflicts.map((cf, i) => (
                          <li key={`${cf.serverName}-${i}`}>{cf.message}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {(agentKey === "codex" ||
                    diagnostics.mcpCheck.configs.some((c) => c.agentKey === "codex")) &&
                    diagnostics.mcpCheck.codexTrust.trusted === false && (
                      <p
                        className={`mt-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                          isDay
                            ? "border-amber-200 bg-amber-50 text-amber-900"
                            : "border-amber-400/25 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        <strong>Info Codex Trust (read-only):</strong>{" "}
                        {diagnostics.mcpCheck.codexTrust.note}
                      </p>
                    )}

                  {(agentKey === "codex" ||
                    diagnostics.mcpCheck.configs.some((c) => c.agentKey === "codex")) &&
                    diagnostics.mcpCheck.codexToolApprovals?.partial && (
                      <p
                        className={`mt-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                          isDay
                            ? "border-amber-200 bg-amber-50 text-amber-900"
                            : "border-amber-400/25 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        <strong>Info Persetujuan Tool Codex (read-only):</strong>{" "}
                        {diagnostics.mcpCheck.codexToolApprovals.note}
                      </p>
                    )}

                  <details className="mt-2.5 text-[11px]">
                    <summary
                      className={`cursor-pointer font-mono text-[10.5px] font-medium ${
                        isDay ? "text-[#334155]" : "text-slate-300"
                      }`}
                    >
                      Detail file config, daftar tool terekspos &amp; catatan Windows/CLI fallback
                    </summary>
                    <div
                      className={`mt-2 space-y-1.5 rounded-lg border p-2.5 font-mono text-[10.5px] ${
                        isDay
                          ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#334155]"
                          : "border-white/10 bg-black/45 text-slate-300"
                      }`}
                    >
                      {diagnostics.mcpCheck.probes.map((p, idx) => (
                        <div key={`${p.scriptPath}-${idx}`}>
                          <span className={p.handshakeOk ? "text-emerald-500" : "text-rose-400"}>
                            [{p.handshakeOk ? "OK" : "GAGAL"}]
                          </span>{" "}
                          {p.label} ({p.latencyMs} ms) —{" "}
                          {p.handshakeOk
                            ? `${p.toolCount} tool: ${p.tools.join(", ")}`
                            : p.error || "handshake gagal"}
                        </div>
                      ))}
                      {diagnostics.mcpCheck.configs.map((c, idx) => (
                        <div key={`${c.path}-${c.serverName}-${idx}`} className="truncate">
                          [{c.scope}/{c.agentKey}] {c.serverName} → {c.targetScript || c.parseError || "-"}
                        </div>
                      ))}
                      {diagnostics.mcpCheck.windowsNotes.map((note, idx) => (
                        <div key={`win-${idx}`} className="font-sans leading-relaxed opacity-90">
                          • {note}
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              )}

              {diagnostics.refreshed && (
                <p
                  className={`mt-2.5 rounded-lg border px-3 py-1.5 text-[11px] ${
                    isDay
                      ? "border-teal-200 bg-teal-50 text-teal-800"
                      : "border-teal-400/25 bg-teal-500/10 text-teal-200"
                  }`}
                >
                  Connector versi lama otomatis disegarkan. Jika IDE tidak menyalakan ulang
                  otomatis, cukup klik Reload MCP di IDE atau langsung kirim Prompt Kickoff.
                </p>
              )}

              {diagnostics.audit.errorLines.length > 0 && (
                <pre
                  className={`mt-2.5 max-h-36 overflow-auto whitespace-pre-wrap rounded-xl border p-3 font-mono text-[11px] ${
                    isDay
                      ? "border-rose-200 bg-white text-rose-800"
                      : "border-rose-400/25 bg-black/45 text-rose-200"
                  }`}
                >
                  {diagnostics.audit.errorLines.join("\n")}
                </pre>
              )}
            </div>
          )}
        </div>

        {/* Receipt & Kickoff Prompt */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div
            className={`rounded-2xl border p-4 ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f8fafc]/80"
                : "border-white/10 bg-[#080a0f]"
            }`}
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <img
                  src={getAgentLogo(activeAgent.key, isDay).src}
                  alt={activeAgent.label}
                  width={16}
                  height={16}
                  decoding="async"
                  className="h-4 w-4 shrink-0 rounded-[3px] object-contain"
                />
                <span
                  className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] ${
                    isDay ? "text-[#1d4ed8]" : "text-sky-300"
                  }`}
                >
                  {connectMode === "cli-only"
                    ? "Perintah Terminal Mandor (Tanpa MCP)"
                    : connectMode === "global-mcp"
                      ? `Global MCP 1x Pasang (${activeAgent.label})`
                      : `Blok MCP (${activeAgent.label})`}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    "mcp",
                    receipt?.mcpSnippet || previewSnippet,
                    connectMode === "cli-only" ? "Perintah Terminal CLI" : "Blok konfigurasi MCP"
                  )
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  isDay
                    ? "border-[#0f172a]/[0.09] bg-white text-[#334155] hover:text-[#0f172a]"
                    : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                {copiedField === "mcp" ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>
                  {copiedField === "mcp"
                    ? "Tersalin"
                    : connectMode === "cli-only"
                      ? "Salin CLI"
                      : "Salin JSON"}
                </span>
              </button>
            </div>
            <pre
              className={`max-h-48 overflow-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-white text-[#0f172a]"
                  : "border-white/[0.08] bg-[#05060a] text-slate-200"
              }`}
            >
              {receipt?.mcpSnippet || previewSnippet}
            </pre>
            <p
              className={`mt-2.5 text-[11px] leading-relaxed ${
                isDay ? "text-[#64748b]" : "text-slate-400"
              }`}
            >
              {receipt?.hint || previewHint}
            </p>
          </div>

          <div
            className={`flex flex-col justify-between rounded-2xl border p-4 ${
              isDay
                ? "border-blue-200/80 bg-blue-50/45"
                : "border-white/12 bg-white/[0.03]"
            }`}
          >
            <div>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] ${
                    isDay ? "text-[#1d4ed8]" : "text-emerald-300"
                  }`}
                >
                  Prompt Kickoff untuk Agen Coding
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      "kickoff",
                      receipt?.kickoffPrompt || previewKickoff,
                      "Prompt Kickoff"
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    isDay
                      ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                      : "bg-white text-[#090b10] hover:bg-slate-100"
                  }`}
                >
                  {copiedField === "kickoff" ? (
                    <Check className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedField === "kickoff" ? "Tersalin!" : "Salin Kickoff"}</span>
                </button>
              </div>
              <p
                className={`rounded-xl border p-3.5 font-mono text-[11px] leading-relaxed ${
                  isDay
                    ? "border-blue-200/70 bg-white text-[#0f172a]"
                    : "border-white/10 bg-[#080a0f] text-slate-100"
                }`}
              >
                {receipt?.kickoffPrompt || previewKickoff}
              </p>
            </div>

            {receipt && (
              <div
                className={`mt-3 space-y-2 rounded-xl border p-3 text-[11px] ${
                  isDay
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                }`}
              >
                <div>
                  <strong className={`block ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                    Berhasil terpasang ({receipt.filesWritten.length} file)
                  </strong>
                  <span
                    className={`block truncate font-mono text-[10.5px] ${
                      isDay ? "text-emerald-800" : "text-emerald-200/85"
                    }`}
                  >
                    {receipt.filesWritten.join(", ")}
                  </span>
                </div>
                {Array.isArray(receipt.autoFixes) && receipt.autoFixes.length > 0 && (
                  <div
                    className={`border-t pt-2 ${
                      isDay ? "border-emerald-200" : "border-emerald-400/20"
                    }`}
                  >
                    <strong
                      className={`block text-[10.5px] uppercase tracking-wider ${
                        isDay ? "text-emerald-700" : "text-emerald-300"
                      }`}
                    >
                      Auto-Patch Kontrak worker.mjs (Siap audit_plan 0 error)
                    </strong>
                    <ul
                      className={`mt-1 space-y-0.5 text-[10.5px] ${
                        isDay ? "text-emerald-900" : "text-emerald-100/90"
                      }`}
                    >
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

      {/* Autopilot Execution Assurance Bento Card */}
      <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span
              className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isDay ? "text-emerald-700" : "text-emerald-300"
              }`}
            >
              Mode Autopilot Berkualitas
            </span>
            <h3
              className={`font-display mt-1 text-base font-bold tracking-[-0.015em] ${
                isDay ? "text-[#0f172a]" : "text-white"
              }`}
            >
              Bisa Langsung Ditinggal dari Task 1 sampai Selesai — Tetap Presisi
            </h3>
            <p className={`mt-1 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
              Begitu Prompt Kickoff dikirim ke IDE, PlanForge menjalankan proyek secara otomatis
              tanpa perlu kamu suruh satu-satu, namun tetap menjaga kualitas tinggi lewat eksekusi
              bertahap.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10.5px] font-medium ${
              isDay
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-emerald-400/30 bg-emerald-500/12 text-emerald-200"
            }`}
          >
            <Zap className="h-3 w-3" />
            <span>1 Trigger -&gt; {plan.tasks?.tasks.length || 0} Task Otomatis</span>
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: <Sparkles className={`h-3.5 w-3.5 ${isDay ? "text-[#2563eb]" : "text-sky-300"}`} />,
              title: "1. Satu Task Per Giliran",
              body: (
                <>
                  AI tidak diberi semua task sekaligus (yang bikin ngawur).{" "}
                  <code className={isDay ? "font-mono text-[#0f172a]" : "font-mono text-white"}>
                    worker.mjs
                  </code>{" "}
                  memberi <strong className={isDay ? "text-[#0f172a]" : "text-white"}>1 task fokus</strong>{" "}
                  lewat{" "}
                  <code className={isDay ? "font-mono text-[#0f172a]" : "font-mono text-white"}>
                    next_task
                  </code>{" "}
                  agar konteks tetap tajam.
                </>
              )
            },
            {
              icon: (
                <ShieldCheck
                  className={`h-3.5 w-3.5 ${isDay ? "text-emerald-600" : "text-emerald-400"}`}
                />
              ),
              title: "2. Bukti Nyata + Cek Browser",
              body: (
                <>
                  Sebelum task dicap selesai, worker sendiri menjalankan build/test dan membuka
                  Edge/Chrome asli untuk memverifikasi tampilan UI (
                  <code className={isDay ? "font-mono text-[#0f172a]" : "font-mono text-white"}>
                    behavior
                  </code>
                  ).
                </>
              )
            },
            {
              icon: <Zap className={`h-3.5 w-3.5 ${isDay ? "text-teal-600" : "text-teal-300"}`} />,
              title: "3. Lanjut Otomatis & Auto-Commit",
              body: (
                <>
                  Worker melaporkan verifikasi dan hasil Git secara terpisah. Auto-commit hanya
                  berlaku untuk perubahan agen yang jelas kepemilikannya.
                </>
              )
            },
            {
              icon: (
                <Activity
                  className={`h-3.5 w-3.5 ${isDay ? "text-amber-600" : "text-amber-300"}`}
                />
              ),
              title: "4. Audit Berkala & Berhenti Aman",
              body: (
                <>
                  Tiap {plan.gates?.fullEvery || 5} task, worker memicu review kualitas
                  otomatis (audit bug, desain anti-slop, refactor minimal-code, performa). Kalau ada
                  kendala nyata, loop berhenti aman tanpa merusak kode.
                </>
              )
            }
          ].map((item) => (
            <div
              key={item.title}
              className={`rounded-2xl border p-4 ${
                isDay
                  ? "border-[#0f172a]/[0.08] bg-[#f8fafc]/80"
                  : "border-white/[0.08] bg-white/[0.025]"
              }`}
            >
              <div
                className={`flex items-center gap-2 text-xs font-semibold ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
              >
                {item.icon}
                <span>{item.title}</span>
              </div>
              <p
                className={`mt-2 text-[11.5px] leading-relaxed ${
                  isDay ? "text-[#475569]" : "text-slate-400"
                }`}
              >
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Secondary Card: Manual Exports & GitHub Handoff */}
      <section className={`${cardCls} rounded-[22px] p-5 sm:p-6`}>
        <div className="mb-4">
          <span
            className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
              isDay ? "text-[#64748b]" : "text-slate-400"
            }`}
          >
            Ekspor Manual &amp; GitHub Handoff
          </span>
          <h3
            className={`font-display mt-1 text-[15px] font-bold tracking-[-0.015em] ${
              isDay ? "text-[#0f172a]" : "text-white"
            }`}
          >
            Unduh Bundel <code>.planforge/</code> (.zip) atau Push ke GitHub
          </h3>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={exportingZip}
            onClick={() => void handleDownloadZip()}
            className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold transition disabled:opacity-45 ${
              isDay
                ? "bg-[#0f172a] text-white shadow-[0_6px_16px_rgba(15,23,42,0.16)] hover:bg-[#1e293b]"
                : "bg-white text-[#090b10] shadow-[0_6px_18px_rgba(255,255,255,0.14)] hover:bg-slate-100"
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exportingZip ? "Mengemas ZIP..." : "Unduh Bundel .planforge/ (.zip)"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
              isDay
                ? "border-[#0f172a]/[0.12] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                : "border-white/15 bg-white/[0.06] text-white hover:bg-white/12"
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Planning Lengkap (.md)</span>
          </button>

          {plan.prd && (
            <button
              type="button"
              onClick={() =>
                void copyText("prd-md", exportPrdToMarkdown(plan.prd!), "PRD Markdown")
              }
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
                isDay
                  ? "border-[#0f172a]/[0.10] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                  : "border-white/12 bg-white/[0.05] text-slate-300 hover:bg-white/12 hover:text-white"
              }`}
            >
              {copiedField === "prd-md" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <FileCode2 className="h-3.5 w-3.5" />
              )}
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
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
              isDay
                ? "border-[#0f172a]/[0.10] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                : "border-white/12 bg-white/[0.05] text-slate-300 hover:bg-white/12 hover:text-white"
            }`}
          >
            {copiedField === "plan-json" ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>Salin plan.json</span>
          </button>
        </div>

        <div
          className={`mt-4 rounded-2xl border p-4 ${
            isDay
              ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
              : "border-white/10 bg-[#080a0f]"
          }`}
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div
              className={`flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] ${
                isDay ? "text-[#475569]" : "text-slate-300"
              }`}
            >
              <FolderGit2 className={`h-3.5 w-3.5 ${isDay ? "text-emerald-600" : "text-emerald-400"}`} />
              <span>Perintah GitHub Handoff Cepat</span>
            </div>
            <button
              type="button"
              onClick={() => void copyText("gh", githubCommands, "Perintah GitHub Handoff")}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                isDay
                  ? "border-[#0f172a]/[0.09] bg-white text-[#334155] hover:text-[#0f172a]"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
              }`}
            >
              {copiedField === "gh" ? (
                <Check className="h-3 w-3 text-emerald-500" />
              ) : (
                <Terminal className="h-3 w-3" />
              )}
              <span>{copiedField === "gh" ? "Tersalin" : "Salin Script"}</span>
            </button>
          </div>
          <pre
            className={`overflow-x-auto font-mono text-[11px] leading-relaxed ${
              isDay ? "text-[#0f172a]" : "text-slate-300"
            }`}
          >
            {githubCommands}
          </pre>
        </div>
      </section>

      {folderModalOpen && (
        <FolderPickerModal
          open={folderModalOpen}
          initialDir={projectDir.trim()}
          surfaceTone={surfaceTone}
          openingOsExplorer={pickingFolder}
          onSelect={handleFolderPicked}
          onOpenOsExplorer={() => void handlePickFolderOsFallback()}
          onClose={() => setFolderModalOpen(false)}
        />
      )}
    </div>
  );
});
