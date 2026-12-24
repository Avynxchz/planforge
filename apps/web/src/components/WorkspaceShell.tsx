"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  KeyRound,
  RefreshCw,
  X
} from "./studio/StudioIcons";
import {
  formatModelName,
  isLocalLoopbackUrl,
  PROVIDERS,
  type GenerationErrorKind,
  type ProviderId
} from "@/lib/ai/providers";
import { defaultGatesConfig, type ConnectMetaV2, type GatesConfigV2 } from "@/lib/plan-engine/connect-bundle";
import { applyDiscoveryAnswersV2 } from "@/lib/plan-engine/normalize";
import { exportFullPlanMarkdown, slugifyProjectName } from "@/lib/plan-engine/studio-helpers";
import type { BriefDoc, HealthIssue, HealthReport, PlanStageKey, PrdDoc, RoadmapDoc, TaskItem, TasksDoc } from "@/lib/plan-engine/schema";
import type { StarterBlueprint } from "@/lib/plan-engine/starters";
import { usePlanForgeTheme } from "@/lib/theme-context";
import { AtmoCanvas } from "./AtmoCanvas";
import { HomeComposer, type ComposerMode } from "./HomeComposer";
import { Sidebar } from "./Sidebar";
import type { SpotlightTabItem } from "./studio/StudioSpotlightTabs";
import { useLiveLedgerSync } from "./workspace/useLiveLedgerSync";
import {
  BYOK_STORAGE_KEY,
  DEFAULT_BYOK,
  getDiscoveryQuestionCount,
  getNextMissingStage,
  hasBlueprintSop,
  hasUnansweredDiscovery,
  makeBlankPlan
} from "./workspace/workspace-helpers";
import {
  FloatingTopControls,
  WorkspaceHeader,
  type StudioSurfaceTone
} from "./workspace/WorkspaceHeader";
import type { CommandPaletteItem } from "./workspace/WorkspaceOverlays";

const PanelSkeleton = () => (
  <div className="flex min-h-[260px] items-center justify-center rounded-[22px] border border-[var(--pf-border)] bg-[var(--pf-surface-elevated)] p-6 text-xs text-[var(--pf-text-muted)]">
    Memuat modul PlanForge Studio...
  </div>
);

const AgentThinkingStage = dynamic(
  () => import("./workspace/AgentThinkingStage").then((m) => m.AgentThinkingStage),
  { ssr: false }
);
const EmptyStageView = dynamic(
  () => import("./workspace/WorkspaceOverlays").then((m) => m.EmptyStageView),
  { ssr: false }
);
const CommandPaletteModal = dynamic(
  () => import("./workspace/WorkspaceOverlays").then((m) => m.CommandPaletteModal),
  { ssr: false }
);
const GuideDrawer = dynamic(
  () => import("./workspace/WorkspaceOverlays").then((m) => m.GuideDrawer),
  { ssr: false }
);
const ConfirmDialog = dynamic(
  () => import("./ConfirmDialog").then((m) => m.ConfirmDialog),
  { ssr: false }
);
const StudioSpotlightTabs = dynamic(
  () => import("./studio/StudioSpotlightTabs").then((m) => m.StudioSpotlightTabs),
  { ssr: false }
);
const BriefStudioView = dynamic(
  () => import("./studio/BriefHealthViews").then((m) => m.BriefStudioView),
  { ssr: false, loading: PanelSkeleton }
);
const HealthStudioView = dynamic(
  () => import("./studio/BriefHealthViews").then((m) => m.HealthStudioView),
  { ssr: false, loading: PanelSkeleton }
);

const AuthModal = dynamic(() => import("./AuthModal").then((m) => m.AuthModal), { ssr: false });
const ByokModal = dynamic(() => import("./ByokModal").then((m) => m.ByokModal), { ssr: false });
const WebChatModal = dynamic(() => import("./WebChatModal").then((m) => m.WebChatModal), { ssr: false });
const FolderPickerModal = dynamic(
  () => import("./modals/FolderPickerModal").then((m) => m.FolderPickerModal),
  { ssr: false }
);
const DiscoveryWizard = dynamic(
  () => import("./DiscoveryWizard").then((m) => m.DiscoveryWizard),
  { ssr: false, loading: PanelSkeleton }
);
const PrdStudioView = dynamic(
  () => import("./studio/PrdStudioView").then((m) => m.PrdStudioView),
  { ssr: false, loading: PanelSkeleton }
);
const BlueprintSopView = dynamic(
  () => import("./studio/BlueprintSopView").then((m) => m.BlueprintSopView),
  { ssr: false, loading: PanelSkeleton }
);
const RoadmapFlowView = dynamic(
  () => import("./studio/RoadmapFlowView").then((m) => m.RoadmapFlowView),
  { ssr: false, loading: PanelSkeleton }
);
const TasksBoardView = dynamic(
  () => import("./studio/TasksBoardView").then((m) => m.TasksBoardView),
  { ssr: false, loading: PanelSkeleton }
);
const ChatRefineView = dynamic(
  () => import("./studio/ChatRefineView").then((m) => m.ChatRefineView),
  { ssr: false, loading: PanelSkeleton }
);
const ConnectHubView = dynamic(
  () => import("./hubs/ConnectHubView").then((m) => m.ConnectHubView),
  { ssr: false, loading: PanelSkeleton }
);
const MonitorHubView = dynamic(
  () => import("./hubs/MonitorHubView").then((m) => m.MonitorHubView),
  { ssr: false, loading: PanelSkeleton }
);
const GatesHubView = dynamic(
  () => import("./hubs/GatesHubView").then((m) => m.GatesHubView),
  { ssr: false, loading: PanelSkeleton }
);
const TemplatesHubView = dynamic(
  () => import("./hubs/TemplatesHubView").then((m) => m.TemplatesHubView),
  { ssr: false, loading: PanelSkeleton }
);
import type { WebChatImportedPayload } from "./WebChatModal";
import type {
  ActivePlanRecord,
  AuthUser,
  ByokConfig,
  ChatMessageItem,
  NavSection,
  PrdDraftSnapshot,
  RevisionItem,
  SessionSummary,
  StageKey,
  StudioTab
} from "./types";

import { PRD_SECTIONS } from "../lib/plan-engine/prd-sections";
import { PlanningRouter } from "../lib/plan-engine/connection-pool";
import {
  clearAllPrdCheckpoints,
  clearPrdCheckpoint,
  generatePrdSections,
  loadPrdCheckpoint
} from "./workspace/prd-checkpoint";
import { PrdRecovery } from "./workspace/PrdRecovery";

interface RunErrorState {
  stage: StageKey;
  message: string;
  errorKind?: GenerationErrorKind;
  errorLabel?: string;
  recoverySteps?: string[];
  modelRequested?: string;
  modelUsed?: string;
  maxTokensSent?: number | null;
  reasoningEffortSent?: string | null;
  finishReason?: string;
  affordableTokens?: number | null;
  upstreamStatus?: number;
}

class StageApiError extends Error {
  meta: Omit<RunErrorState, "stage" | "message">;
  constructor(message: string, meta: Omit<RunErrorState, "stage" | "message">) {
    super(message);
    this.meta = meta;
  }
}

export function WorkspaceShell() {
  const { theme, toggleTheme } = usePlanForgeTheme();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [plan, setPlan] = useState<ActivePlanRecord>(() => makeBlankPlan());
  const [nav, setNav] = useState<NavSection>("home");
  const [studioTab, setStudioTab] = useState<StudioTab>("brief");
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const [mobileSideOpen, setMobileSideOpen] = useState(false);

  const [byok, setByok] = useState<ByokConfig>(DEFAULT_BYOK);
  const lastLiveProviderRef = useRef<ProviderId>("openrouter");

  const [byokOpen, setByokOpen] = useState(false);
  const [byokStage, setByokStage] = useState<StageKey>("clarify");
  const [webChatMode, setWebChatMode] = useState(false);
  const [webChatOpen, setWebChatOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [openFolderModalOpen, setOpenFolderModalOpen] = useState(false);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [cmdkQuery, setCmdkQuery] = useState("");
  const [pendingDeleteSession, setPendingDeleteSession] = useState<{ id: string; title: string } | null>(null);
  const [deletingSession, setDeletingSession] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Generation state
  const [runningStage, setRunningStage] = useState<StageKey | null>(null);
  const [fixingIssueId, setFixingIssueId] = useState<string | null>(null);
  const [runProgressMsg, setRunProgressMsg] = useState("");
  const [runError, setRunError] = useState<RunErrorState | null>(null);
  const [pendingDiscovery, setPendingDiscovery] = useState<BriefDoc | null>(null);
  const [focusFeature, setFocusFeature] = useState<string | null>(null);
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);
  const [refining, setRefining] = useState(false);
  const [restoringRevId, setRestoringRevId] = useState<string | null>(null);
  const [downloadingStudioZip, setDownloadingStudioZip] = useState(false);
  const planRef = useRef(plan);
  planRef.current = plan;
  const abortRef = useRef<AbortController | null>(null);
  const saved = useRef<{ plan: ActivePlanRecord; revision: string } | null>(null);
  const pendingWrite = useRef(Promise.resolve(true));
  const [saveError, setSaveError] = useState("");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToast("");
    }, 2800);
  }, []);

  // Load non-secret BYOK preferences from localStorage (keys themselves stay in memory or encrypted server vault)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(BYOK_STORAGE_KEY) || "null");
      if (saved && typeof saved === "object") {
        setByok((prev) => {
          const nextProv: ProviderId =
            saved.provider && PROVIDERS[saved.provider as ProviderId] ? saved.provider : prev.provider;
          const nextBase =
            nextProv === "demo"
              ? "demo"
              : saved.baseUrl && saved.baseUrl !== "demo"
                ? saved.baseUrl
                : PROVIDERS[nextProv].baseUrl;
          return {
            ...prev,
            provider: nextProv,
            baseUrl: nextBase,
            reasoningEffort: saved.reasoningEffort || prev.reasoningEffort,
            outputLimit: Number.isInteger(saved.outputLimit) && saved.outputLimit > 0 ? saved.outputLimit : undefined,
            interactiveClarify: saved.interactiveClarify !== false,
            stageModels: saved.stageModels
              ? {
                  ...prev.stageModels,
                  ...saved.stageModels,
                  blueprint:
                    saved.stageModels.blueprint ||
                    saved.stageModels.prd ||
                    prev.stageModels.blueprint
                }
              : prev.stageModels
          };
        });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          BYOK_STORAGE_KEY,
          JSON.stringify({
            provider: byok.provider,
            baseUrl: byok.baseUrl,
            reasoningEffort: byok.reasoningEffort,
            outputLimit: byok.outputLimit,
            interactiveClarify: byok.interactiveClarify,
            stageModels: byok.stageModels
          })
        );
        if (byok.provider !== "demo") lastLiveProviderRef.current = byok.provider;
      } catch {
        // ignore
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [byok.provider, byok.baseUrl, byok.reasoningEffort, byok.outputLimit, byok.interactiveClarify, byok.stageModels]);

  const refreshSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/plans", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && Array.isArray(data.sessions)) {
        setSessions(data.sessions);
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshSavedKeyHints = useCallback(async () => {
    try {
      const res = await fetch("/api/keys", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && Array.isArray(data.keys)) {
        const hints: Record<string, string> = {};
        for (const k of data.keys) hints[k.provider] = k.keyHint;
        setByok((prev) => ({ ...prev, savedKeyHints: hints }));
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshPlanHistory = useCallback(async (planId: string) => {
    if (!planId) {
      setChatMessages([]);
      setRevisions([]);
      return;
    }
    try {
      const res = await fetch(`/api/plans/${planId}/chat`, { cache: "no-store" });
      const data = await res.json();
      if (planRef.current.id !== planId) return;
      if (data.ok) {
        setChatMessages(Array.isArray(data.messages) ? data.messages : []);
        setRevisions(Array.isArray(data.revisions) ? data.revisions : []);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void refreshPlanHistory(plan.id);
  }, [plan.id, refreshPlanHistory]);

  // Initial bootstrap: Auth + Saved Keys + DB Sessions in parallel (zero waterfall)
  useEffect(() => {
    void (async () => {
      const [meOutcome] = await Promise.allSettled([
        fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()),
        refreshSessions()
      ]);
      if (meOutcome.status === "fulfilled" && meOutcome.value?.ok && meOutcome.value?.user) {
        setUser(meOutcome.value.user);
        void refreshSavedKeyHints();
      }
    })();
  }, [refreshSessions, refreshSavedKeyHints]);

  // Global keyboard shortcuts (Ctrl+K, Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdkOpen((v) => !v);
        setCmdkQuery("");
      } else if (e.key === "Escape") {
        setCmdkOpen(false);
        setGuideOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function ensurePersistedPlan(current: ActivePlanRecord): Promise<ActivePlanRecord> {
    if (current.id) return current;
    const res = await fetch("/api/plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: current.title,
        idea: current.idea,
        domainPack: current.domainPack,
        starterId: current.starterId,
        language: current.language,
        targetAgent: current.targetAgent,
        audience: current.audience,
        constraints: current.constraints
      })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "Gagal membuat sesi baru.");
    if (planRef.current !== current) throw new Error("Input berubah saat membuat sesi. Coba lagi dengan perubahan terbaru.");
    const created: ActivePlanRecord = { ...current, id: data.plan.id, title: data.plan.title };
    saved.current = { plan: { ...created, brief: null, prd: null, roadmap: null, tasks: null, gates: null, health: null, connectMeta: null }, revision: data.plan.updatedAt };
    planRef.current = created;
    setPlan(created);
    void refreshSessions();
    return created;
  }

  function acceptPlan(next: ActivePlanRecord, revision: string) {
    saved.current = { plan: next, revision };
    planRef.current = next;
    setPlan(next);
    setSaveError("");
  }

  function savePlanToDb(next: ActivePlanRecord): Promise<boolean> {
    const session = saved.current;
    if (!next.id || !session || session.plan.id !== next.id) {
      setSaveError("Sesi belum tersedia.");
      return Promise.resolve(false);
    }
    cancelPendingAutosave();
    planRef.current = next;
    const write = async () => {
      if (saved.current !== session) return false;
      const changes = Object.fromEntries(Object.entries(next).filter(([key, value]) =>
        key !== "id" && value !== session.plan[key as keyof ActivePlanRecord]
      ));
      if (!Object.keys(changes).length) {
        setSaveError("");
        return planRef.current === next;
      }
      try {
        const res = await fetch('/api/plans/' + next.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...changes, revision: session.revision })
        });
        const data = await res.json();
        if (saved.current !== session) return false;
        if (!res.ok || !data.ok || !data.revision) throw new Error(data.error || "Gagal menyimpan sesi.");
        session.revision = data.revision;
        session.plan = next;
        setSaveError("");
        void refreshSessions();
        return planRef.current === next;
      } catch (err) {
        if (saved.current === session) setSaveError(err instanceof Error ? err.message : "Gagal menyimpan sesi.");
        return false;
      }
    };
    pendingWrite.current = pendingWrite.current.then(write);
    return pendingWrite.current;
  }

  async function flushEdits() {
    let current = planRef.current;
    if (!current.id) {
      if (JSON.stringify(current) === JSON.stringify(makeBlankPlan())) return true;
      try {
        current = await ensurePersistedPlan(current);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : "Gagal membuat sesi.");
        return false;
      }
    }
    return await savePlanToDb(current) && current === planRef.current;
  }

  function handleUpdatePlanField(patch: Partial<ActivePlanRecord>) {
    setPlan((prev) => {
      const next = { ...prev, ...patch };
      planRef.current = next;
      if (next.id) {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        const expectedId = next.id;
        saveTimerRef.current = setTimeout(() => {
          saveTimerRef.current = null;
          if (planRef.current.id === expectedId) {
            void savePlanToDb(planRef.current);
          }
        }, 500);
      }
      return next;
    });
  }

  function cancelPendingAutosave() {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }

  async function handleNewPlan() {
    if (runningStage || refining) {
      showToast("Tunggu proses selesai atau klik Stop sebelum buat sesi baru.");
      return;
    }
    cancelPendingAutosave();
    if (!(await flushEdits())) return;
    setPendingDiscovery(null);
    setRunError(null);
    setFocusFeature(null);
    setFocusTaskId(null);
    setChatMessages([]);
    setRevisions([]);
    const fresh = makeBlankPlan("");
    planRef.current = fresh;
    setPlan(fresh);
    setNav("home");
    showToast("Sesi baru siap.");
  }

  async function handleSelectSession(id: string) {
    if (runningStage || refining) {
      showToast("Tunggu proses selesai atau klik Stop sebelum berpindah sesi.");
      return;
    }
    if (!(await flushEdits())) return;
    const previous = planRef.current;
    try {
      const res = await fetch(`/api/plans/${id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || "Gagal membuka sesi.");
        return;
      }
      if (planRef.current !== previous) return;
      const p = data.plan;
      const loaded: ActivePlanRecord = {
        id: p.id,
        title: p.title || "Sesi baru",
        idea: p.idea || "",
        domainPack: p.domainPack || "auto",
        starterId: p.starterId || "",
        language: p.language || "Bahasa Indonesia",
        targetAgent: p.targetAgent || "Antigravity",
        audience: p.audience || "",
        constraints: p.constraints || "",
        status: p.status || "draft",
        brief: p.brief || null,
        prd: p.prd || null,
        prdDraft: p.prdDraft || null,
        roadmap: p.roadmap || null,
        tasks: p.tasks || null,
        health: p.health || null,
        gates: p.gates || defaultGatesConfig("agy"),
        connectMeta: p.connectMeta || null
      };
      const restoredCheckpoint = !loaded.prd ? loadPrdCheckpoint(loaded) : null;
      const hasSavedPrdProgress = Boolean(
        restoredCheckpoint && (restoredCheckpoint.parts.length > 0 || restoredCheckpoint.raw !== undefined)
      );
      setPendingDiscovery(
        !hasSavedPrdProgress && byok.interactiveClarify && hasUnansweredDiscovery(loaded.brief, loaded.prd)
          ? loaded.brief
          : null
      );
      setRunError(null);
      setFocusFeature(null);
      setFocusTaskId(null);
      acceptPlan(loaded, p.updatedAt);
      if (loaded.prd || loaded.tasks || loaded.brief) {
        setNav("studio");
        setStudioTab(
          hasSavedPrdProgress
            ? "prd"
            : loaded.brief
              ? "brief"
              : loaded.prd
                ? "prd"
                : "tasks"
        );
      } else {
        setNav("home");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  }

  function handleDeleteSession(id: string) {
    if (runningStage || refining) {
      showToast("Hentikan pipeline sebelum menghapus sesi.");
      return;
    }
    const target = sessions.find((s) => s.id === id);
    setPendingDeleteSession({
      id,
      title: target?.title || (plan.id === id ? plan.title : "Sesi proyek")
    });
  }

  async function confirmDeleteSession() {
    if (!pendingDeleteSession || deletingSession) return;
    const { id } = pendingDeleteSession;
    setDeletingSession(true);
    try {
      if (plan.id === id) cancelPendingAutosave();
      const res = await fetch(`/api/plans/${id}`, { method: "DELETE" });
      if (!res.ok) {
        showToast("Gagal menghapus sesi proyek.");
        return;
      }
      if (plan.id === id) {
        const fresh = makeBlankPlan("");
        planRef.current = fresh;
        setPlan(fresh);
        setNav("home");
      }
      setPendingDeleteSession(null);
      await refreshSessions();
      showToast("Sesi dihapus");
    } catch {
      showToast("Gagal menghapus sesi proyek.");
    } finally {
      setDeletingSession(false);
    }
  }

  async function callStageApi(
    stage: PlanStageKey,
    currentPlan: ActivePlanRecord,
    activeByok: ByokConfig,
    signal: AbortSignal,
    router: PlanningRouter,
    opts?: { replaceTasks?: boolean; milestoneIndex?: number; progressMsg?: string }
  ): Promise<ActivePlanRecord> {
    setRunningStage(stage);
    const labelMap: Record<PlanStageKey, string> = {
      clarify: "Sedang menyusun Brief 5-Poros & Discovery...",
      prd: "Sedang merancang PRD, Alur & Design Direction...",
      blueprint: "Merancang Blueprint Arsitektur, Gembok Database & SOP Anti-Bug...",
      roadmap: "Memetakan Roadmap Contract-First Vertical Slice...",
      tasks: "Menyusun Resep Task Eksekusi..."
    };
    setRunProgressMsg(opts?.progressMsg || labelMap[stage]);

    const stageModel =
      activeByok.stageModels[stage] ||
      (stage === "blueprint" ? activeByok.stageModels.prd : "") ||
      activeByok.stageModels.prd ||
      "";

    let progress = opts?.progressMsg || labelMap[stage];
    const primary = { provider: activeByok.provider, baseUrl: activeByok.baseUrl, apiKey: activeByok.apiKey, model: stageModel };
    let expected = currentPlan;
    let revision = saved.current?.revision;
    const send = (connection: typeof primary, prdParts?: unknown[], prdDraftContext?: string) => fetch("/api/plan/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        stage, sessionId: currentPlan.id, revision, replaceTasks: opts?.replaceTasks, ...connection,
        maxTokens: activeByok.outputLimit || (prdParts ? 4096 : 12288),
        enforceTokenLimit: Boolean(activeByok.outputLimit),
        prdParts,
        prdDraftContext: prdDraftContext || "",
        reasoningEffort: activeByok.reasoningEffort,
        milestoneIndex: opts?.milestoneIndex,
        config: {
          idea: currentPlan.idea,
          projectName: currentPlan.title === "Sesi baru" ? "" : currentPlan.title,
          audience: currentPlan.audience,
          constraints: currentPlan.constraints,
          language: currentPlan.language,
          targetAgent: currentPlan.targetAgent,
          domainPack: currentPlan.domainPack,
          starterId: currentPlan.starterId
        },
        docs: {
          brief: currentPlan.brief,
          prd: currentPlan.prd,
          roadmap: currentPlan.roadmap,
          tasks: currentPlan.tasks
        }
      })
    });
    const generate = (prdParts?: unknown[], prdDraftContext?: string) => {
      if (prdParts?.length === PRD_SECTIONS.length) return send(primary, prdParts, prdDraftContext);
      return router.request(primary, activeByok.backups || [], activeByok.routingMode || "primary",
        connection => send(connection, prdParts, prdDraftContext), label => setRunProgressMsg(progress + " · " + label));
    };
    const sliced = stage === "prd" && activeByok.provider !== "demo";
    const res = sliced ? await generatePrdSections(
      currentPlan,
      generate,
      message => {
        progress = message;
        setRunProgressMsg(message);
      },
      (nextDraft, committed) => {
        if (planRef.current !== expected) throw new Error("Sesi berubah selama proses PRD. Periksa perubahan lokal.");
        const synced = { ...expected, prdDraft: nextDraft };
        expected = synced;
        if (committed) {
          revision = committed;
          saved.current = { plan: synced, revision };
        }
        planRef.current = synced;
        setPlan(synced);
      }
    ) : await generate();

    const rawText = await res.text();
    let data: {
      ok?: boolean;
      error?: string;
      errorKind?: GenerationErrorKind;
      errorLabel?: string;
      recoverySteps?: string[];
      modelRequested?: string;
      modelUsed?: string;
      maxTokensSent?: number | null;
      reasoningEffortSent?: string | null;
      finishReason?: string;
      affordableTokens?: number | null;
      upstreamStatus?: number;
      revision?: string;
      status?: string;
      title?: string;
      domainPack?: ActivePlanRecord["domainPack"];
      prd?: ActivePlanRecord["prd"];
      bundle?: {
        brief?: ActivePlanRecord["brief"];
        prd?: ActivePlanRecord["prd"];
        roadmap?: ActivePlanRecord["roadmap"];
        tasks?: ActivePlanRecord["tasks"];
      };
      health?: ActivePlanRecord["health"];
    } = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw new Error(
        `Server mengembalikan respons tidak valid (HTTP ${res.status}): ${rawText.slice(0, 180) || "empty response"}`
      );
    }

    if (!res.ok || !data.ok) {
      throw new StageApiError(data.error || `Tahap ${stage} gagal (HTTP ${res.status})`, {
        errorKind: data.errorKind,
        errorLabel: data.errorLabel,
        recoverySteps: Array.isArray(data.recoverySteps) ? data.recoverySteps : undefined,
        modelRequested: data.modelRequested || stageModel,
        modelUsed: data.modelUsed,
        maxTokensSent: data.maxTokensSent ?? (activeByok.outputLimit || (sliced ? 4096 : 12288)),
        reasoningEffortSent: data.reasoningEffortSent ?? (activeByok.reasoningEffort !== "balance" ? activeByok.reasoningEffort : null),
        finishReason: data.finishReason,
        affordableTokens: data.affordableTokens ?? null,
        upstreamStatus: data.upstreamStatus ?? (res.status >= 400 ? res.status : undefined)
      });
    }

    if (!data.revision || planRef.current !== expected) {
      throw new Error("Sesi berubah selama proses. Periksa perubahan lokal sebelum memuat ulang.");
    }
    if (sliced) clearPrdCheckpoint(currentPlan);
    const nextPrd = data.bundle?.prd || data.prd || currentPlan.prd;
    const updated: ActivePlanRecord = {
      ...currentPlan,
      title: data.title ||
        nextPrd?.project_name ||
        data.bundle?.brief?.project_name ||
        currentPlan.title,
      domainPack: currentPlan.domainPack === "auto" ? data.domainPack || "auto" : currentPlan.domainPack,
      brief: data.bundle?.brief || currentPlan.brief,
      prd: nextPrd,
      prdDraft: stage === "prd" ? null : currentPlan.prdDraft,
      roadmap: data.bundle?.roadmap || currentPlan.roadmap,
      tasks: data.bundle?.tasks || currentPlan.tasks,
      health: data.health || currentPlan.health,
      status: data.status || currentPlan.status
    };
    acceptPlan(updated, data.revision);
    void refreshSessions();
    return updated;
  }

  async function runPipelineFrom(
    startStage: PlanStageKey,
    initialPlan: ActivePlanRecord,
    activeByok: ByokConfig,
    skipDiscoveryPause = false,
    opts?: { singleStageOnly?: boolean }
  ) {
    if (abortRef.current) {
      showToast("Pipeline masih berjalan. Klik Stop terlebih dahulu jika ingin mengulang.");
      return;
    }
    if (!initialPlan.idea.trim()) {
      showToast("Tulis ide proyek terlebih dahulu.");
      return;
    }
    const prof = PROVIDERS[activeByok.provider];
    const hasKey =
      activeByok.provider === "demo" ||
      !prof.needsKey ||
      (activeByok.provider === "custom" && isLocalLoopbackUrl(activeByok.baseUrl)) ||
      Boolean(activeByok.apiKey.trim()) ||
      Boolean(activeByok.savedKeyHints[activeByok.provider]);

    if (!hasKey) {
      setByokStage(startStage);
      setByokOpen(true);
      showToast(`Isi API key ${prof.label} di BYOK Studio atau pilih mode Demo.`);
      return;
    }

    cancelPendingAutosave();
    setRunError(null);
    setPendingDiscovery(null);
    setNav("studio");

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    let current = initialPlan;
    const stages: PlanStageKey[] = opts?.singleStageOnly
      ? [startStage]
      : ["clarify", "prd", "blueprint", "roadmap", "tasks"];
    const startIdx = opts?.singleStageOnly ? 0 : Math.max(0, stages.indexOf(startStage));
    const router = new PlanningRouter();
    let activeStage: PlanStageKey = startStage;

    try {
      setRunningStage(startStage);
      current = await ensurePersistedPlan(initialPlan);
      if (!(await savePlanToDb(current))) return;
      for (let i = startIdx; i < stages.length; i++) {
        const st = stages[i];
        activeStage = st;
        const resumeAt = st === "tasks" && activeByok.provider !== "demo" && /^tasks:\d+$/.test(current.status)
          ? Number(current.status.slice(6)) : 0;
        const replaceTasks = st === "tasks" && Boolean(current.tasks?.tasks.length) && !resumeAt;
        if (replaceTasks && !window.confirm("Buat ulang Tasks dan ganti semua task yang sudah tersimpan?")) return;

        if (
          st === "tasks" &&
          activeByok.provider !== "demo" &&
          current.roadmap &&
          current.roadmap.milestones.length > 1
        ) {
          const milestones = current.roadmap.milestones;
          if (resumeAt >= milestones.length) throw new Error("Roadmap berubah. Periksa milestone sebelum melanjutkan.");
          for (let mIdx = resumeAt; mIdx < milestones.length; mIdx++) {
            const ms = milestones[mIdx];
            current = await callStageApi("tasks", current, activeByok, ctrl.signal, router, {
              milestoneIndex: mIdx,
              replaceTasks,
              progressMsg: `Menyusun Resep Task Milestone ${mIdx + 1}/${milestones.length}: ${ms.title}...`
            });
            setStudioTab("tasks");
          }
          continue;
        }

        current = await callStageApi(st, current, activeByok, ctrl.signal, router, { replaceTasks });
        if (st === "clarify") {
          setStudioTab("brief");
          if (
            !opts?.singleStageOnly &&
            activeByok.interactiveClarify &&
            !skipDiscoveryPause &&
            current.brief &&
            getDiscoveryQuestionCount(current.brief) > 0
          ) {
            setPendingDiscovery(current.brief);
            setRunningStage(null);
            setRunProgressMsg("");
            return;
          }
        } else if (st === "prd") {
          setStudioTab("prd");
        } else if (st === "blueprint") {
          setStudioTab("blueprint");
        } else if (st === "roadmap") {
          setStudioTab("roadmap");
        } else if (st === "tasks") {
          setStudioTab("tasks");
        }
      }

      // Automatic 0-click surgical auto-repair if blockers remain after full BYOK run
      if (
        !opts?.singleStageOnly &&
        activeByok.provider !== "demo" &&
        current.prd &&
        current.health &&
        current.health.blockers.length > 0 &&
        !ctrl.signal.aborted
      ) {
        try {
          setRunningStage("audit");
          setRunProgressMsg(
            `Menjalankan Auto-Repair otomatis untuk ${current.health.blockers.length} blocker...`
          );
          const repRes = await fetch("/api/plan/repair", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: ctrl.signal,
            body: JSON.stringify({
              provider: activeByok.provider,
              baseUrl: activeByok.baseUrl,
              apiKey: activeByok.apiKey,
              model: activeByok.stageModels.audit || activeByok.stageModels.prd || "",
              reasoningEffort: activeByok.reasoningEffort,
              config: {
                idea: current.idea,
                projectName: current.title,
                domainPack: current.domainPack,
                starterId: current.starterId
              },
              docs: {
                brief: current.brief,
                prd: current.prd,
                roadmap: current.roadmap,
                tasks: current.tasks
              }
            })
          });
          const repData = await repRes.json().catch(() => null);
          if (repRes.ok && repData?.ok && repData.bundle) {
            if (planRef.current !== current) return;
            current = {
              ...current,
              brief: repData.bundle.brief || current.brief,
              prd: repData.bundle.prd || current.prd,
              roadmap: repData.bundle.roadmap || current.roadmap,
              tasks: repData.bundle.tasks || current.tasks,
              health: repData.health || current.health
            };
            setPlan(current);
            if (!(await savePlanToDb(current))) return;
          }
        } catch {
          // non-blocking auto-repair
        }
      }

      if (!opts?.singleStageOnly && stages[stages.length - 1] === "tasks") {
        setStudioTab(
          current.health && !current.health.ready
            ? "health"
            : current.brief
              ? "brief"
              : "tasks"
        );
      }

      if (!opts?.singleStageOnly && current.id && current.tasks?.tasks.length) {
        try {
          const seedRes = await fetch(`/api/plans/${current.id}/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "seed",
              sourceLabel: activeByok.provider === "demo" ? "Demo Offline" : `BYOK (${PROVIDERS[activeByok.provider].label})`,
              userPromptSummary: `[Generate Rencana] ${current.idea}`,
              assistantSummary: `Rencana "${current.title}" selesai dibangun: ${current.prd?.features.length || 0} fitur · ${current.tasks.tasks.length} task (Skor Health ${current.health?.score ?? 100}/100).`,
              snapshotNote: `Rencana awal (${activeByok.provider === "demo" ? "Demo" : "BYOK"})`
            })
          });
          const seedData = await seedRes.json().catch(() => null);
          if (seedData?.ok && planRef.current.id === current.id) {
            if (Array.isArray(seedData.messages)) setChatMessages(seedData.messages);
            if (Array.isArray(seedData.revisions)) setRevisions(seedData.revisions);
          }
        } catch {
          // non-blocking seed
        }
      }

      showToast(
        opts?.singleStageOnly && startStage === "blueprint"
          ? "Blueprint Teknis & 7 Pilar SOP berhasil diperbarui!"
          : "Rencana proyek V3 berhasil dibangun & tersimpan di database!"
      );
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        showToast("Pipeline dihentikan. Tahap yang sudah selesai tetap tersimpan.");
      } else {
        const message = err instanceof Error ? err.message : String(err);
        if (activeStage === "prd") setStudioTab("prd");
        if (err instanceof StageApiError) {
          setRunError({ stage: activeStage, message, ...err.meta });
        } else {
          setRunError({ stage: activeStage, message });
        }
      }
    } finally {
      setRunningStage(null);
      setRunProgressMsg("");
      abortRef.current = null;
    }
  }

  async function handleDiscoveryComplete(answers: Array<{ question_id: string; answer: string }>) {
    if (!plan.brief) return;
    const answeredBrief = applyDiscoveryAnswersV2(plan.brief, answers);
    const updated: ActivePlanRecord = { ...plan, brief: answeredBrief };
    setPlan(updated);
    setPendingDiscovery(null);
    if (!(await savePlanToDb(updated))) return;
    await runPipelineFrom("prd", updated, byok, true);
  }

  async function handleWebChatImported(imported: WebChatImportedPayload) {
    try {
      const targetId = imported.planId || "";
      const base = targetId ? { ...plan, id: targetId } : await ensurePersistedPlan(plan);
      const nextTitle =
        imported.title ||
        imported.bundle.prd?.project_name ||
        imported.bundle.brief?.project_name ||
        base.title;
      const updated: ActivePlanRecord = {
        ...base,
        title: nextTitle,
        idea:
          base.idea.trim() ||
          imported.bundle.prd?.one_liner ||
          imported.bundle.brief?.one_liner ||
          nextTitle,
        domainPack: base.domainPack === "auto" ? imported.domainPack : base.domainPack,
        brief: imported.bundle.brief || base.brief,
        prd: imported.bundle.prd || base.prd,
        roadmap: imported.bundle.roadmap || base.roadmap,
        tasks: imported.bundle.tasks || base.tasks,
        health: imported.health,
        status: "ready"
      };
      planRef.current = updated;
      setPlan(updated);
      setPendingDiscovery(null);
      setRunError(null);
      setWebChatOpen(false);
      if (Array.isArray(imported.messages)) setChatMessages(imported.messages);
      if (Array.isArray(imported.revisions)) setRevisions(imported.revisions);

      if (imported.planId && imported.revision) {
        acceptPlan(updated, imported.revision);
        await refreshSessions();
      } else {
        const savedOk = await savePlanToDb(updated);
        if (!savedOk) {
          return;
        }
      }
      setNav("studio");
      setStudioTab(
        imported.health && !imported.health.ready
          ? "health"
          : updated.brief
            ? "brief"
            : updated.prd
              ? "prd"
              : "tasks"
      );
      showToast(
        `Impor Web Chat tersimpan ke Recent Sessions: ${imported.stats.features} fitur · ${imported.stats.tasks} task (Skor Health ${imported.stats.healthScore}).`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan hasil impor Web Chat.");
    }
  }

  async function handleQuickDemo(domain: "pos-fnb" | "game-3d") {
    if (!(await flushEdits())) return;
    const demoByok: ByokConfig = { ...byok, provider: "demo", baseUrl: "demo", verified: true };
    setByok(demoByok);
    const seedIdea =
      domain === "game-3d"
        ? "Game 3D eksplorasi antariksa di browser pakai Three.js 60 FPS tanpa backend dan simpan progres di localStorage."
        : "Aplikasi kasir warung FnB di HP dengan QR menu, snapshot harga, rekap omzet harian CSV, dan mode offline-first.";
    const fresh: ActivePlanRecord = {
      ...makeBlankPlan(""),
      idea: seedIdea,
      domainPack: domain
    };
    planRef.current = fresh;
    setPlan(fresh);
    await runPipelineFrom("clarify", fresh, demoByok, true);
  }

  async function handleAutoRepair(targetIssue?: HealthIssue) {
    if (!plan.prd || !plan.health) return;
    if (abortRef.current || runningStage) {
      showToast("Pipeline masih berjalan. Klik Stop terlebih dahulu.");
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunningStage("audit");
    setFixingIssueId(targetIssue?.id || null);
    setRunProgressMsg(
      targetIssue
        ? `Memperbaiki ${targetIssue.code}${targetIssue.targetId ? ` (${targetIssue.targetId})` : ""}...`
        : "Menjalankan 1-Klik Auto-Repair (anti-CJK + Cherry-Pick)..."
    );
    setRunError(null);
    try {
      const res = await fetch("/api/plan/repair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          provider: byok.provider,
          baseUrl: byok.baseUrl,
          apiKey: byok.apiKey,
          model: byok.stageModels.audit || byok.stageModels.prd,
          reasoningEffort: byok.reasoningEffort,
          targetIssue: targetIssue || undefined,
          config: {
            idea: plan.idea,
            projectName: plan.title,
            domainPack: plan.domainPack,
            starterId: plan.starterId
          },
          docs: {
            brief: plan.brief,
            prd: plan.prd,
            roadmap: plan.roadmap,
            tasks: plan.tasks
          }
        })
      });
      const data = await res.json();
      if (ctrl.signal.aborted || planRef.current !== plan) return;
      if (!res.ok || !data.ok) {
        setRunError({ stage: "audit", message: data.error || "Auto-Repair gagal." });
        return;
      }
      const next: ActivePlanRecord = {
        ...planRef.current,
        brief: data.bundle?.brief || planRef.current.brief,
        prd: data.bundle?.prd || planRef.current.prd,
        roadmap: data.bundle?.roadmap || planRef.current.roadmap,
        tasks: data.bundle?.tasks || planRef.current.tasks,
        health: data.health || planRef.current.health
      };
      setPlan(next);
      if (!(await savePlanToDb(next))) return;
      const summary = data.summary || {};
      const beforeSc =
        typeof summary.beforeScore === "number"
          ? summary.beforeScore
          : planRef.current.health?.score ?? 0;
      const afterSc =
        typeof summary.afterScore === "number"
          ? summary.afterScore
          : data.health?.score ?? beforeSc;
      const afterBlk = summary.afterBlockers ?? data.health?.blockers?.length ?? 0;
      showToast(
        targetIssue
          ? `Perbaikan ${targetIssue.code} selesai: Skor ${beforeSc} -> ${afterSc} (${afterBlk} blocker).`
          : `Auto-Repair selesai: Skor ${beforeSc} -> ${afterSc} · ${summary.beforeBlockers ?? 0} -> ${afterBlk} blocker.`
      );
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        showToast("Auto-Repair dihentikan oleh pengguna.");
      } else {
        setRunError({ stage: "audit", message: err instanceof Error ? err.message : "Auto-Repair gagal." });
      }
    } finally {
      setRunningStage(null);
      setFixingIssueId(null);
      setRunProgressMsg("");
      if (abortRef.current === ctrl) abortRef.current = null;
    }
  }

  async function handleReevaluateHealth() {
    if (!plan.prd && !plan.tasks && !plan.roadmap) return;
    try {
      const res = await fetch("/api/plan/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          starterId: plan.starterId,
          docs: {
            brief: plan.brief,
            prd: plan.prd,
            roadmap: plan.roadmap,
            tasks: plan.tasks
          }
        })
      });
      const data = await res.json();
      if (planRef.current !== plan) return;
      if (!res.ok || !data.ok) {
        showToast(data.error || "Gagal mengecek Health.");
        return;
      }
      const next: ActivePlanRecord = {
        ...plan,
        brief: data.bundle?.brief || plan.brief,
        prd: data.bundle?.prd || plan.prd,
        roadmap: data.bundle?.roadmap || plan.roadmap,
        tasks: data.bundle?.tasks || plan.tasks,
        health: data.health || plan.health
      };
      setPlan(next);
      if (!(await savePlanToDb(next))) return;
      showToast(
        `Health diperbarui: skor ${data.health?.score ?? 0} (${data.health?.blockers?.length ?? 0} blocker).`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleUpdateTaskStatus(taskId: string, nextStatus: TaskItem["status"]) {
    if (!plan.tasks) return;
    const updatedTasks = plan.tasks.tasks.map((t) =>
      t.id === taskId ? { ...t, status: nextStatus } : t
    );
    const next: ActivePlanRecord = {
      ...plan,
      tasks: { ...plan.tasks, tasks: updatedTasks }
    };
    setPlan(next);
    if (!(await savePlanToDb(next))) return;
    showToast(`${taskId} -> ${nextStatus}`);
  }

  async function syncHealthSilently(next: ActivePlanRecord) {
    if (!next.prd && !next.roadmap && !next.tasks) return;
    try {
      const res = await fetch("/api/plan/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          starterId: next.starterId,
          docs: {
            brief: next.brief,
            prd: next.prd,
            roadmap: next.roadmap,
            tasks: next.tasks
          }
        })
      });
      const data = await res.json();
      if (planRef.current !== next) return;
      if (res.ok && data.ok && data.health) {
        const synced: ActivePlanRecord = { ...planRef.current, health: data.health };
        setPlan(synced);
        void savePlanToDb(synced);
      }
    } catch {
      // non-blocking health sync
    }
  }

  async function handleSaveBrief(nextBrief: BriefDoc) {
    const nextTitle =
      nextBrief.project_name.trim() && nextBrief.project_name.trim() !== "Proyek Baru"
        ? nextBrief.project_name.trim()
        : plan.title;
    const next: ActivePlanRecord = {
      ...plan,
      title: nextTitle,
      brief: nextBrief
    };
    setPlan(next);
    if (!(await savePlanToDb(next))) return;
    showToast("Perubahan Brief tersimpan ke database.");
    void syncHealthSilently(next);
  }

  async function handleSavePrd(nextPrd: PrdDoc) {
    const nextTitle =
      nextPrd.project_name.trim() && nextPrd.project_name.trim() !== "Proyek Baru"
        ? nextPrd.project_name.trim()
        : plan.title;
    const next: ActivePlanRecord = {
      ...plan,
      title: nextTitle,
      prd: nextPrd
    };
    setPlan(next);
    if (!(await savePlanToDb(next))) return;
    showToast("Perubahan PRD tersimpan.");
    void syncHealthSilently(next);
  }

  async function handleSaveTask(updatedTask: TaskItem) {
    if (!plan.tasks) return;
    const nextTasks = plan.tasks.tasks.map((t) => (t.id === updatedTask.id ? updatedTask : t));
    const next: ActivePlanRecord = {
      ...plan,
      tasks: { ...plan.tasks, tasks: nextTasks }
    };
    setPlan(next);
    if (!(await savePlanToDb(next))) return;
    showToast(`Perubahan ${updatedTask.id} tersimpan ke database.`);
    void syncHealthSilently(next);
  }

  async function handleSaveMilestone(updatedMilestone: RoadmapDoc["milestones"][number]) {
    if (!plan.roadmap) return;
    const nextMilestones = plan.roadmap.milestones.map((m) =>
      m.id === updatedMilestone.id ? updatedMilestone : m
    );
    const next: ActivePlanRecord = {
      ...plan,
      roadmap: { ...plan.roadmap, milestones: nextMilestones }
    };
    setPlan(next);
    if (!(await savePlanToDb(next))) return;
    showToast(`Perubahan ${updatedMilestone.id} tersimpan ke database.`);
    void syncHealthSilently(next);
  }

  function handleJumpHealthIssue(issue: HealthIssue) {
    if (issue.code === "missing-blueprint-sop") {
      setStudioTab("blueprint");
    } else if (issue.stage === "tasks") {
      setFocusTaskId(issue.targetId || null);
      setStudioTab("tasks");
    } else if (issue.stage === "roadmap") {
      setStudioTab("roadmap");
    } else {
      setStudioTab("prd");
    }
  }

  async function handleSendRefine(message: string) {
    if (!plan.prd || refining) return;
    const prof = PROVIDERS[byok.provider];
    const hasKey =
      byok.provider === "demo" ||
      !prof.needsKey ||
      Boolean(byok.apiKey.trim()) ||
      Boolean(byok.savedKeyHints[byok.provider]);

    if (!hasKey) {
      setByokStage("prd");
      setByokOpen(true);
      showToast(`Isi API key ${prof.label} di BYOK Studio atau aktifkan mode Demo.`);
      return;
    }

    setRefining(true);
    try {
      const persisted = await ensurePersistedPlan(plan);
      if (!(await flushEdits())) return;
      const res = await fetch("/api/plan/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: persisted.id,
          revision: saved.current?.revision,
          message,
          provider: byok.provider,
          baseUrl: byok.baseUrl,
          apiKey: byok.apiKey,
          model: byok.stageModels.prd || byok.stageModels.audit || "",
          reasoningEffort: byok.reasoningEffort,
          config: {
            projectName: persisted.title,
            domainPack: persisted.domainPack,
            starterId: persisted.starterId,
            language: persisted.language,
            targetAgent: persisted.targetAgent
          },
          docs: {
            brief: persisted.brief,
            prd: persisted.prd,
            roadmap: persisted.roadmap,
            tasks: persisted.tasks
          }
        })
      });
      const data = await res.json();
      if (planRef.current !== persisted) return;
      if (!res.ok || !data.ok) {
        showToast(data.error || "Revisi chat gagal dijalankan.");
        return;
      }

      const next: ActivePlanRecord = {
        ...persisted,
        title: data.bundle?.prd?.project_name || persisted.title,
        starterId: data.effectiveStarterId ?? persisted.starterId,
        brief: data.bundle?.brief || persisted.brief,
        prd: data.bundle?.prd || persisted.prd,
        roadmap: data.bundle?.roadmap || persisted.roadmap,
        tasks: data.bundle?.tasks || persisted.tasks,
        health: data.health || persisted.health
      };
      acceptPlan(next, data.revision);
      if (Array.isArray(data.messages)) setChatMessages(data.messages);
      if (Array.isArray(data.revisions)) setRevisions(data.revisions);
      await refreshSessions();
      showToast(
        `Auto-Sync selesai (${(data.changedStages || []).join(", ") || "PRD"}) · Health ${data.afterScore ?? next.health?.score ?? 100}`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setRefining(false);
    }
  }

  async function handleWebChatRevise(instruction: string, rawText: string): Promise<boolean> {
    if (!plan.prd || refining) return false;
    setRefining(true);
    try {
      const persisted = await ensurePersistedPlan(plan);
      if (!(await flushEdits())) return false;
      const res = await fetch(`/api/plans/${persisted.id}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "webchat-revise",
          revision: saved.current?.revision,
          instruction,
          rawText
        })
      });
      const data = await res.json();
      if (planRef.current !== persisted) return false;
      if (!res.ok || !data.ok) {
        showToast(data.error || "Gagal menerapkan JSON revisi Web Chat.");
        return false;
      }
      const next: ActivePlanRecord = {
        ...persisted,
        title: data.bundle?.prd?.project_name || persisted.title,
        starterId: data.effectiveStarterId ?? persisted.starterId,
        brief: data.bundle?.brief || persisted.brief,
        prd: data.bundle?.prd || persisted.prd,
        roadmap: data.bundle?.roadmap || persisted.roadmap,
        tasks: data.bundle?.tasks || persisted.tasks,
        health: data.health || persisted.health
      };
      acceptPlan(next, data.revision);
      if (Array.isArray(data.messages)) setChatMessages(data.messages);
      if (Array.isArray(data.revisions)) setRevisions(data.revisions);
      await refreshSessions();
      showToast(`Revisi Web Chat diterapkan & snapshot tersimpan · Health ${data.afterScore ?? 100}`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menerapkan revisi Web Chat.");
      return false;
    } finally {
      setRefining(false);
    }
  }

  async function handleOpenFromFolder(projectDir: string) {
    if (runningStage || refining || !(await flushEdits())) return;
    setOpenFolderModalOpen(false);
    try {
      const previous = planRef.current;
      const open = async (replaceId?: string, revision?: string) => {
        const response = await fetch("/api/plans/open-folder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectDir, replaceId, revision })
        });
        return { res: response, data: await response.json() };
      };
      let { res, data } = await open();
      if (planRef.current !== previous) return;
      if (res.status === 409 && data.code === "folder_connected") {
        const replace = window.confirm("Ganti rencana, draf PRD, dan pengaturan sesi Studio dengan isi folder? Pilih Batal untuk membuka sesi Studio tanpa menggantinya.");
        if (!replace) return handleSelectSession(data.planId);
        ({ res, data } = await open(data.planId, data.revision));
        if (planRef.current !== previous) return;
      }
      if (!res.ok || !data.ok) {
        showToast(data.error || "Gagal memuat sesi dari folder lokal.");
        return;
      }
      const p = data.plan;
      const loaded: ActivePlanRecord = {
        id: p.id,
        title: p.title || "Proyek Lokal",
        idea: p.idea || "",
        domainPack: p.domainPack || "auto",
        starterId: p.starterId || "",
        language: p.language || "Bahasa Indonesia",
        targetAgent: p.targetAgent || "Antigravity IDE",
        audience: p.audience || "",
        constraints: p.constraints || "",
        status: p.status || "ready",
        brief: p.brief || null,
        prd: p.prd || null,
        roadmap: p.roadmap || null,
        tasks: p.tasks || null,
        health: p.health || null,
        gates: p.gates || defaultGatesConfig("agy"),
        connectMeta: p.connectMeta || null
      };
      acceptPlan(loaded, p.updatedAt);
      setPendingDiscovery(null);
      setRunError(null);
      if (Array.isArray(data.messages)) setChatMessages(data.messages);
      if (Array.isArray(data.revisions)) setRevisions(data.revisions);
      await refreshSessions();
      setNav(loaded.connectMeta?.projectDir ? "monitor" : "studio");
      showToast(
        data.reusedExisting
          ? `Proyek "${loaded.title}" disinkronkan dari folder!`
          : `Proyek "${loaded.title}" dipulihkan ke Recent Sessions!`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal membuka folder proyek.");
    }
  }

  async function handleRestoreRevision(revisionId: string) {
    if (!plan.id || restoringRevId) return;
    if (!(await flushEdits())) return;
    setRestoringRevId(revisionId);
    try {
      const res = await fetch(`/api/plans/${plan.id}/revisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", revisionId, revision: saved.current?.revision })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || "Gagal memulihkan revisi.");
        return;
      }
      if (planRef.current !== plan) return;
      const snap = data.snapshot;
      acceptPlan({
        ...plan,
        title: snap.title || plan.title,
        domainPack: snap.domainPack || plan.domainPack,
        starterId: snap.starterId ?? plan.starterId,
        brief: snap.brief || null,
        prd: snap.prd || null,
        roadmap: snap.roadmap || null,
        tasks: snap.tasks || null,
        health: snap.health || null
      }, data.revision);
      if (Array.isArray(data.revisions)) setRevisions(data.revisions);
      if (Array.isArray(data.messages)) setChatMessages(data.messages);
      await refreshSessions();
      showToast("Revisi dipulihkan — backup keadaan sebelumnya tersimpan aman.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setRestoringRevId(null);
    }
  }

  function handleDownloadPlanMarkdown() {
    const cur = planRef.current;
    if (!cur.brief && !cur.prd && !cur.roadmap && !cur.tasks?.tasks.length) {
      showToast("Belum ada dokumen planning untuk diunduh.");
      return;
    }
    const slug = slugifyProjectName(cur.prd?.project_name || cur.brief?.project_name || cur.title);
    const md = exportFullPlanMarkdown(
      { brief: cur.brief, prd: cur.prd, roadmap: cur.roadmap, tasks: cur.tasks },
      { title: cur.title, idea: cur.idea, domainPack: cur.domainPack, starterId: cur.starterId }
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
    showToast(`Planning lengkap planforge-${slug}.md diunduh`);
  }

  async function handleDownloadPlanZip() {
    const cur = planRef.current;
    if (!cur.brief && !cur.prd && !cur.roadmap && !cur.tasks?.tasks.length) {
      showToast("Belum ada dokumen planning untuk diunduh.");
      return;
    }
    if (downloadingStudioZip) return;
    setDownloadingStudioZip(true);
    try {
      const slug = slugifyProjectName(cur.prd?.project_name || cur.brief?.project_name || cur.title);
      const agentKey = cur.connectMeta?.agentKey || "codex";
      const res = await fetch("/api/connect/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cur.title,
          idea: cur.idea,
          starterId: cur.starterId,
          domainPack: cur.domainPack,
          agentKey,
          connectMode: cur.connectMeta?.connectMode || "cli-only",
          gates: cur.gates || defaultGatesConfig(agentKey),
          docs: {
            brief: cur.brief,
            prd: cur.prd,
            roadmap: cur.roadmap,
            tasks: cur.tasks
          }
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Gagal membuat arsip ZIP.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `planforge-${slug}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Bundel portabel planforge-${slug}.zip diunduh`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengunduh ZIP.");
    } finally {
      setDownloadingStudioZip(false);
    }
  }

  async function handleManualSnapshot() {
    if (!plan.id) {
      showToast("Simpan atau bangun rencana terlebih dahulu.");
      return;
    }
    try {
      const res = await fetch(`/api/plans/${plan.id}/revisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "snapshot", note: `Snapshot manual (${plan.prd?.storage_mode || "draft"})` })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || "Gagal menyimpan snapshot.");
        return;
      }
      if (Array.isArray(data.revisions)) setRevisions(data.revisions);
      showToast("Snapshot revisi manual tersimpan.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  }

  function handleSaveGates(nextGates: GatesConfigV2) {
    handleUpdatePlanField({ gates: nextGates });
  }

  function handleConnectedMeta(
    meta: ConnectMetaV2,
    updatedTasks?: TasksDoc | null,
    updatedHealth?: HealthReport | null
  ) {
    const patch: Partial<ActivePlanRecord> = { connectMeta: meta };
    if (updatedTasks) patch.tasks = updatedTasks;
    if (updatedHealth) patch.health = updatedHealth;
    if (planRef.current !== plan) {
      setSaveError("Folder terhubung, tetapi sesi berubah. Buka kembali folder untuk sinkronisasi.");
      return;
    }
    const next = { ...plan, ...patch };
    setPlan(next);
    void savePlanToDb(next);
  }

  const { ledgerSync, applyLedgerSnapshot, syncPlanTasksFromDisk } = useLiveLedgerSync({
    plan,
    planRef,
    nav,
    studioTab,
    setPlan,
    savePlanToDb,
    showToast
  });

  async function handleUseStarterTemplate(starter: StarterBlueprint) {
    if (runningStage || refining) {
      showToast("Tunggu proses selesai sebelum membuat sesi baru dari template.");
      return;
    }
    if (!(await flushEdits())) return;
    const fresh: ActivePlanRecord = {
      ...makeBlankPlan(""),
      starterId: starter.id,
      domainPack: starter.recommendedDomains[0] || "auto"
    };
    setPendingDiscovery(null);
    setRunError(null);
    setChatMessages([]);
    setRevisions([]);
    setPlan(fresh);
    setNav("home");
    showToast(`Starter "${starter.name}" terkunci untuk sesi baru`);
  }

  async function handleLogout() {
    if (!(await flushEdits())) return;
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // proceed clearing local client session state even if offline
    }
    abortRef.current?.abort();
    clearAllPrdCheckpoints();
    setUser(null);
    setByok((prev) => ({ ...prev, backups: [], routingMode: "primary", savedKeyHints: {} }));
    setPlan(makeBlankPlan(""));
    setChatMessages([]);
    setRevisions([]);
    setNav("home");
    await refreshSessions();
    showToast("Keluar dari akun — kembali ke Workspace Lokal");
  }

  const activeStageForTab: StageKey =
    studioTab === "brief"
      ? "clarify"
      : studioTab === "health"
        ? "audit"
        : studioTab === "chat"
          ? "prd"
          : studioTab;
  const activeTabModelId =
    byok.provider === "demo"
      ? "DEMO OFFLINE"
      : formatModelName(byok.stageModels[activeStageForTab] || byok.stageModels.prd || "");

  const cmdkItems = useMemo(() => {
    if (!cmdkOpen) return [];
    const base: CommandPaletteItem[] = [
      { label: "+ New Plan (Buat Sesi Proyek Baru)", tag: "Sesi", run: () => void handleNewPlan() },
      { label: "Buka Proyek dari Folder Lokal (.planforge/)", tag: "Sesi", run: () => setOpenFolderModalOpen(true) },
      { label: "Plan Studio · Brief", tag: "Studio", run: () => { setNav("studio"); setStudioTab("brief"); } },
      { label: "Plan Studio · PRD & Alur Produk", tag: "Studio", run: () => { setNav("studio"); setStudioTab("prd"); } },
      { label: "Plan Studio · Blueprint & SOP (7 Pilar V3)", tag: "Studio", run: () => { setNav("studio"); setStudioTab("blueprint"); } },
      { label: "Plan Studio · Roadmap", tag: "Studio", run: () => { setNav("studio"); setStudioTab("roadmap"); } },
      { label: "Plan Studio · Tasks", tag: "Studio", run: () => { setNav("studio"); setStudioTab("tasks"); } },
      { label: "Plan Studio · Health v2", tag: "Studio", run: () => { setNav("studio"); setStudioTab("health"); } },
      { label: "Plan Studio · Chat & Revisi (Auto-Sync)", tag: "Studio", run: () => { setNav("studio"); setStudioTab("chat"); } },
      { label: "Unduh Planning Lengkap (.md)", tag: "Ekspor", run: () => handleDownloadPlanMarkdown() },
      { label: "Unduh Bundel Planning Portabel (.zip)", tag: "Ekspor", run: () => void handleDownloadPlanZip() },
      { label: "Connect Hub (1-Klik MCP & Ekspor ZIP)", tag: "Hub", run: () => setNav("connect") },
      { label: "Execution Monitor Live", tag: "Hub", run: () => setNav("monitor") },
      { label: "Gates & Prompts (Watchlist + Hard Gates)", tag: "Hub", run: () => setNav("gates") },
      { label: "Starter Templates Catalog (5 Blueprint)", tag: "Hub", run: () => setNav("templates") },
      { label: "Buka BYOK & Model Studio (Anti-CORS)", tag: "Modal", run: () => setByokOpen(true) },
      {
        label: "Mode Web Chat Gratis (1-Shot Claude / DeepSeek / Kimi / Qwen)",
        tag: "Gratis",
        run: () => {
          setWebChatMode(true);
          setWebChatOpen(true);
        }
      },
      { label: user ? "Keluar Akun" : "Masuk / Daftar Akun", tag: "Akun", run: () => (user ? void handleLogout() : setAuthOpen(true)) }
    ];
    for (const s of sessions) {
      base.push({
        id: `session:${s.id}`,
        label: `Sesi: ${s.title}${s.id === plan.id ? " (aktif)" : ""}`,
        tag: "Sesi",
        run: () => void handleSelectSession(s.id)
      });
    }
    const q = cmdkQuery.trim().toLowerCase();
    return base.filter((it) => !q || it.label.toLowerCase().includes(q) || it.tag.toLowerCase().includes(q));
  }, [cmdkOpen, sessions, plan.id, user, cmdkQuery]);

  const atmoMode = nav === "home" ? "home" : runningStage ? "generating" : "workspace";
  const activeTaskCount = plan.tasks?.tasks.length || 0;
  const activeDoneTaskCount = (plan.tasks?.tasks || []).filter((t) => t.status === "selesai").length;
  const composerMode: ComposerMode = webChatMode
    ? "webchat"
    : byok.provider === "demo"
      ? "demo"
      : "byok";

  // Full Dual-Theme Studio Activation: 100% of PlanForge v2 screens support Day & Night
  const isDaySurfaceReady = true;
  const surfaceTone: StudioSurfaceTone = theme === "night" ? "night" : "day";

  const studioTabs: SpotlightTabItem[] = useMemo(
    () => [
      { id: "brief", label: "Brief", done: Boolean(plan.brief), stage: "clarify" },
      { id: "prd", label: "PRD", done: Boolean(plan.prd), stage: "prd" },
      {
        id: "blueprint",
        label: "Blueprint & SOP",
        done: hasBlueprintSop(plan.prd),
        warn: Boolean(plan.prd && !hasBlueprintSop(plan.prd)),
        stage: "blueprint"
      },
      { id: "roadmap", label: "Roadmap", done: Boolean(plan.roadmap), stage: "roadmap" },
      { id: "tasks", label: "Tasks", done: Boolean(plan.tasks?.tasks.length), stage: "tasks" },
      {
        id: "health",
        label: "Health",
        done: Boolean(plan.health?.ready),
        warn: Boolean(plan.health && !plan.health.ready),
        stage: "audit"
      },
      {
        id: "chat",
        label: revisions.length > 0 ? `Chat & Revisi (${revisions.length})` : "Chat & Revisi",
        done: chatMessages.length > 0,
        stage: "prd"
      }
    ],
    [plan.brief, plan.prd, plan.roadmap, plan.tasks, plan.health, revisions.length, chatMessages.length]
  );

  // Stabilize callbacks for memoized Sidebar & FloatingTopControls so typing in HomeComposer
  // or 1s pipeline elapsed ticks never cascade re-renders into the persistent chrome.
  const shellActionRef = useRef({
    handleNewPlan,
    handleSelectSession,
    handleDeleteSession,
    handleLogout
  });
  shellActionRef.current = {
    handleNewPlan,
    handleSelectSession,
    handleDeleteSession,
    handleLogout
  };

  const onToggleCollapse = useCallback(() => setSideCollapsed((c) => !c), []);
  const onCloseMobileSidebar = useCallback(() => setMobileSideOpen(false), []);
  const onOpenCmdkPalette = useCallback(() => {
    setCmdkQuery("");
    setCmdkOpen(true);
  }, []);
  const onSidebarNewPlan = useCallback(() => {
    void shellActionRef.current.handleNewPlan();
  }, []);
  const onSidebarNavigate = useCallback((dest: NavSection) => setNav(dest), []);
  const onSidebarSelectSession = useCallback((id: string) => {
    void shellActionRef.current.handleSelectSession(id);
  }, []);
  const onSidebarDeleteSession = useCallback((id: string) => {
    shellActionRef.current.handleDeleteSession(id);
  }, []);
  const onOpenByokModal = useCallback(() => {
    setByokStage(runError?.stage || (nav === "studio" ? activeStageForTab : "prd"));
    setByokOpen(true);
  }, [runError?.stage, nav, activeStageForTab]);
  const onOpenAuthModal = useCallback(() => setAuthOpen(true), []);
  const onSidebarLogout = useCallback(() => {
    void shellActionRef.current.handleLogout();
  }, []);
  const onOpenGuideDrawer = useCallback(() => setGuideOpen(true), []);
  const onOpenResponsiveSidebar = useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) setMobileSideOpen(true);
    else setSideCollapsed(false);
  }, []);

  const hasConfiguredByok =
    byok.provider === "demo" ||
    !PROVIDERS[byok.provider].needsKey ||
    (byok.provider === "custom" && isLocalLoopbackUrl(byok.baseUrl)) ||
    Boolean(byok.apiKey.trim()) ||
    Boolean(byok.savedKeyHints[byok.provider]);

  const onSidebarOpenFolderSession = useCallback(() => {
    setOpenFolderModalOpen(true);
  }, []);

  const studioActionLabel =
    studioTab === "health"
      ? "Auto-Repair"
      : studioTab === "chat"
        ? "Simpan Snapshot"
        : "Buat ulang";

  const emptyWrapperCls =
    surfaceTone === "day"
      ? "pf-kiln-card-day rounded-[22px] p-6"
      : "pf-kiln-card-night rounded-[22px] p-6";

  return (
    <div className="relative flex h-[100dvh] w-full overflow-hidden">
      <AtmoCanvas mode={atmoMode} theme={theme} />

      <Sidebar
        collapsed={sideCollapsed}
        mobileOpen={mobileSideOpen}
        nav={nav}
        theme={theme}
        useDaySurface={isDaySurfaceReady}
        onToggleTheme={toggleTheme}
        user={user}
        sessions={sessions}
        activePlanId={plan.id || null}
        activeTaskCount={activeTaskCount}
        activeDoneTaskCount={activeDoneTaskCount}
        byok={byok}
        running={Boolean(runningStage)}
        onCollapse={onToggleCollapse}
        onCloseMobile={onCloseMobileSidebar}
        onOpenCmdk={onOpenCmdkPalette}
        onNewPlan={onSidebarNewPlan}
        onOpenFolderSession={onSidebarOpenFolderSession}
        onNavigate={onSidebarNavigate}
        onSelectSession={onSidebarSelectSession}
        onDeleteSession={onSidebarDeleteSession}
        onOpenByok={onOpenByokModal}
        onOpenAuth={onOpenAuthModal}
        onLogout={onSidebarLogout}
        onOpenGuide={onOpenGuideDrawer}
      />

      {/* Main Content Stage */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col overflow-hidden">
        <FloatingTopControls
          sideCollapsed={sideCollapsed}
          isDaylight={isDaySurfaceReady}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenSidebar={onOpenResponsiveSidebar}
          onOpenGuide={onOpenGuideDrawer}
        />

        <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          {nav === "home" ? (
            <HomeComposer
              plan={plan}
              byok={byok}
              theme={theme}
              composerMode={composerMode}
              running={Boolean(runningStage)}
              onUpdatePlanField={handleUpdatePlanField}
              onSelectMode={(mode) => {
                if (mode === "webchat") {
                  setWebChatMode(true);
                  return;
                }
                setWebChatMode(false);
                const nextProv: ProviderId =
                  mode === "demo"
                    ? "demo"
                    : lastLiveProviderRef.current === "demo"
                      ? "openrouter"
                      : lastLiveProviderRef.current;
                setByok((prev) => ({
                  ...prev,
                  provider: nextProv,
                  baseUrl: PROVIDERS[nextProv].baseUrl,
                  verified: nextProv === "demo" || !PROVIDERS[nextProv].needsKey
                }));
              }}
              onToggleInteractiveClarify={(val) =>
                setByok((prev) => ({ ...prev, interactiveClarify: val }))
              }
              onOpenByok={() => setByokOpen(true)}
              onGenerate={(ideaOverride) => {
                const effectivePlan =
                  typeof ideaOverride === "string" && ideaOverride !== plan.idea
                    ? { ...plan, idea: ideaOverride }
                    : plan;
                if (effectivePlan !== plan) {
                  setPlan(effectivePlan);
                  planRef.current = effectivePlan;
                }
                if (webChatMode) {
                  setWebChatOpen(true);
                  return;
                }
                void runPipelineFrom("clarify", effectivePlan, byok, false);
              }}
              onQuickDemo={(domain) => {
                setWebChatMode(false);
                void handleQuickDemo(domain);
              }}
            />
          ) : (
            <div className="mx-auto w-full max-w-[1380px] px-3.5 pb-16 pt-14 sm:px-5">
              {((nav !== "gates" && nav !== "templates") || Boolean(runningStage)) && (
                <WorkspaceHeader
                  nav={nav}
                  plan={plan}
                  byok={byok}
                  surfaceTone={surfaceTone}
                  runningStage={runningStage}
                  pendingDiscovery={pendingDiscovery}
                  onStop={() => abortRef.current?.abort()}
                  onNavigate={onSidebarNavigate}
                  onOpenConnect={() => setNav("connect")}
                  onOpenDiscovery={(brief) => {
                    setStudioTab("brief");
                    setPendingDiscovery(brief);
                  }}
                  onRunNextStage={(nextStage) =>
                    void runPipelineFrom(nextStage, plan, byok, nextStage !== "clarify")
                  }
                  onDownloadMd={handleDownloadPlanMarkdown}
                  onDownloadZip={() => void handleDownloadPlanZip()}
                  downloadingZip={downloadingStudioZip}
                />
              )}

              {runningStage && (
                <AgentThinkingStage
                  runningStage={runningStage}
                  runProgressMsg={runProgressMsg}
                  byok={byok}
                  plan={plan}
                  surfaceTone={surfaceTone}
                />
              )}

              {/* [C0] Plan Studio Spotlight Tab Bar + Per-Stage Model & Regen Controls */}
              {nav === "studio" && (
                <>
                  <StudioSpotlightTabs
                    tabs={studioTabs}
                    activeTab={studioTab}
                    runningStage={runningStage}
                    surfaceTone={surfaceTone}
                    activeTabModelId={activeTabModelId}
                    actionDisabled={Boolean(runningStage) || refining}
                    actionLabel={studioActionLabel}
                    onSelectTab={setStudioTab}
                    onOpenModelPicker={() => {
                      setByokStage(activeStageForTab);
                      setByokOpen(true);
                    }}
                    onRunStageAction={() => {
                      if (studioTab === "health") {
                        void handleAutoRepair();
                      } else if (studioTab === "chat") {
                        void handleManualSnapshot();
                      } else if (studioTab === "blueprint") {
                        void runPipelineFrom("blueprint", plan, byok, true, { singleStageOnly: true });
                      } else {
                        void runPipelineFrom(
                          activeStageForTab as PlanStageKey,
                          plan,
                          byok,
                          studioTab !== "brief"
                        );
                      }
                    }}
                  />

                  {studioTab === "prd" && !runningStage && plan.id && (
                    <PrdRecovery
                      key={plan.id}
                      plan={plan}
                      failed={runError?.stage === "prd"}
                      surfaceTone={surfaceTone}
                      outputLimit={byok.outputLimit}
                      onLocalSave={(nextDraft: PrdDraftSnapshot) => {
                        setRunError(prev => (prev?.stage === "prd" ? null : prev));
                        const synced: ActivePlanRecord = { ...planRef.current, prdDraft: nextDraft };
                        planRef.current = synced;
                        setPlan(synced);
                        void savePlanToDb(synced);
                      }}
                      onResume={() => void runPipelineFrom("prd", planRef.current, byok, true)}
                    />
                  )}
                  {/* Non-blocking Error Recovery Banner (NEVER hides completed Brief/PRD/Roadmap tabs!) */}
                  {runError && (
                    <div
                      className={`mb-4 rounded-[22px] border p-5 ${
                        surfaceTone === "day"
                          ? "border-rose-200 bg-rose-50/85 text-slate-950"
                          : "border-rose-400/30 bg-[#180c10] text-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase ${
                                surfaceTone === "day"
                                  ? "border-rose-300 bg-white text-slate-700"
                                  : "border-rose-400/35 bg-rose-500/15 text-slate-300"
                              }`}
                            >
                              <AlertTriangle className="h-3 w-3" />
                              Tahap {runError.stage} berhenti
                            </span>
                            {runError.errorLabel && (
                              <span
                                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                                  surfaceTone === "day"
                                    ? "border-amber-300 bg-amber-50 text-slate-900"
                                    : "border-amber-400/35 bg-amber-500/15 text-slate-200"
                                }`}
                              >
                                {runError.errorLabel}
                              </span>
                            )}
                            {(plan.brief || plan.prd || plan.roadmap) && (
                              <span
                                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] ${
                                  surfaceTone === "day"
                                    ? "border-emerald-200 bg-emerald-50 text-slate-700"
                                    : "border-emerald-400/30 bg-emerald-500/12 text-slate-300"
                                }`}
                              >
                                Sudah jadi &amp; tersimpan:{" "}
                                {[
                                  plan.brief ? "Brief" : "",
                                  plan.prd ? "PRD" : "",
                                  hasBlueprintSop(plan.prd) ? "Blueprint & SOP" : "",
                                  plan.roadmap ? "Roadmap" : "",
                                  plan.tasks?.tasks.length ? `Tasks (${plan.tasks.tasks.length})` : ""
                                ]
                                  .filter(Boolean)
                                  .join(", ")}
                              </span>
                            )}
                          </div>
                          <h2
                            className={`mt-2 text-base font-semibold ${
                              surfaceTone === "day" ? "text-[#0f172a]" : "text-white"
                            }`}
                          >
                            Generate terhenti di tahap {runError.stage}
                          </h2>
                          <p
                            className={`mt-1 text-xs ${
                              surfaceTone === "day" ? "text-[#475569]" : "text-slate-300"
                            }`}
                          >
                            Dokumen tahap sebelumnya dan bagian PRD yang sudah selesai tetap aman. Ikuti langkah pemulihan di bawah lalu lanjutkan langsung dari tahap <strong>{runError.stage}</strong>.
                          </p>
                          {(runError.modelRequested || runError.maxTokensSent || runError.reasoningEffortSent) && (
                            <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px]">
                              {runError.modelRequested && (
                                <span
                                  className={`rounded-md border px-2 py-0.5 ${
                                    surfaceTone === "day"
                                      ? "border-[#0f172a]/12 bg-white text-[#334155]"
                                      : "border-white/15 bg-black/40 text-slate-200"
                                  }`}
                                >
                                  Model diminta: {runError.modelRequested}
                                </span>
                              )}
                              {runError.modelUsed && runError.modelUsed !== runError.modelRequested && (
                                <span
                                  className={`rounded-md border px-2 py-0.5 font-semibold ${
                                    surfaceTone === "day"
                                      ? "border-blue-300 bg-blue-50 text-slate-900"
                                      : "border-sky-400/40 bg-sky-500/15 text-slate-200"
                                  }`}
                                >
                                  Model menjawab: {runError.modelUsed}
                                </span>
                              )}
                              {runError.maxTokensSent && (
                                <span
                                  className={`rounded-md border px-2 py-0.5 ${
                                    surfaceTone === "day"
                                      ? "border-[#0f172a]/12 bg-white text-[#334155]"
                                      : "border-white/15 bg-black/40 text-slate-200"
                                  }`}
                                >
                                  Batas output: {runError.maxTokensSent} token
                                </span>
                              )}
                              {runError.reasoningEffortSent && (
                                <span
                                  className={`rounded-md border px-2 py-0.5 ${
                                    surfaceTone === "day"
                                      ? "border-[#0f172a]/12 bg-white text-[#334155]"
                                      : "border-white/15 bg-black/40 text-slate-200"
                                  }`}
                                >
                                  Effort terkirim: {runError.reasoningEffortSent}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setRunError(null)}
                          title="Tutup pesan error"
                          className={`rounded-full p-1.5 ${
                            surfaceTone === "day"
                              ? "text-[#64748b] hover:bg-rose-100 hover:text-[#0f172a]"
                              : "text-slate-400 hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <pre
                        className={`mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-xl border p-3 font-mono text-xs ${
                          surfaceTone === "day"
                            ? "border-rose-200 bg-white text-slate-800"
                            : "border-rose-400/25 bg-black/50 text-slate-200"
                        }`}
                      >
                        {runError.message}
                      </pre>
                      {runError.recoverySteps && runError.recoverySteps.length > 0 && (
                        <div
                          className={`mt-3 rounded-xl border p-3 text-xs ${
                            surfaceTone === "day"
                              ? "border-[#0f172a]/10 bg-white/90 text-[#1e293b]"
                              : "border-white/12 bg-black/35 text-slate-200"
                          }`}
                        >
                          <p className="font-semibold">Langkah pemulihan yang disarankan:</p>
                          <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                            {runError.recoverySteps.map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ol>
                        </div>
                      )}
                      <div className="mt-3.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            runError.stage === "audit"
                              ? void handleAutoRepair()
                              : void runPipelineFrom(runError.stage as PlanStageKey, planRef.current, byok, true)
                          }
                          className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold ${
                            surfaceTone === "day"
                              ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
                              : "bg-white text-[#090b10] hover:bg-slate-100"
                          }`}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Coba lagi tahap {runError.stage}</span>
                        </button>
                        {runError.affordableTokens && runError.affordableTokens >= 256 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextLimit = runError.affordableTokens!;
                              setByok((prev) => ({ ...prev, outputLimit: nextLimit }));
                              showToast(`Batas output disetel ke ${nextLimit} token. Klik "Coba lagi" untuk melanjutkan.`);
                            }}
                            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold ${
                              surfaceTone === "day"
                                ? "border-amber-400 bg-amber-50 text-slate-900 hover:bg-amber-100"
                                : "border-amber-400/45 bg-amber-500/15 text-slate-200 hover:bg-amber-500/25"
                            }`}
                          >
                            <span>Setel batas output ke {runError.affordableTokens} token</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setByokStage(runError.stage);
                            setByokOpen(true);
                          }}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-medium ${
                            surfaceTone === "day"
                              ? "border-[#0f172a]/[0.12] bg-white text-[#334155] hover:text-[#0f172a]"
                              : "border-white/15 bg-white/[0.06] text-white hover:bg-white/12"
                          }`}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>Ganti model tahap {runError.stage}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Main Studio Body: Discovery Wizard / Live Preview Content */}
                  {pendingDiscovery ? (
                    <DiscoveryWizard
                      brief={pendingDiscovery}
                      surfaceTone={surfaceTone}
                      onSubmit={(ans) => void handleDiscoveryComplete(ans)}
                      onSkipAll={() => void handleDiscoveryComplete([])}
                    />
                  ) : (
                    <div>
                      {studioTab === "brief" &&
                        (plan.brief ? (
                          <BriefStudioView
                            key={plan.id || "draft-brief"}
                            brief={plan.brief}
                            surfaceTone={surfaceTone}
                            onReopenDiscovery={() => setPendingDiscovery(plan.brief)}
                            onSaveBrief={(nextBrief) => void handleSaveBrief(nextBrief)}
                          />
                        ) : !runningStage ? (
                          <div className={emptyWrapperCls}>
                            <EmptyStageView
                              label="Brief belum dibuat"
                              desc="Mulai generate dari ide proyekmu untuk menyusun brief 5 poros, first win, dan pertanyaan discovery interaktif."
                              surfaceTone={surfaceTone}
                              onRun={() => void runPipelineFrom("clarify", plan, byok, false)}
                              onPickModel={() => {
                                setByokStage("clarify");
                                setByokOpen(true);
                              }}
                            />
                          </div>
                        ) : null)}

                      {studioTab === "prd" &&
                        (plan.prd ? (
                          <PrdStudioView
                            key={plan.id || "draft-prd"}
                            prd={plan.prd}
                            tasksDoc={plan.tasks}
                            surfaceTone={surfaceTone}
                            onJumpToRoadmap={(featName) => {
                              setFocusFeature(featName || null);
                              setStudioTab("roadmap");
                            }}
                            onJumpToBlueprint={() => setStudioTab("blueprint")}
                            onSavePrd={(nextPrd) => void handleSavePrd(nextPrd)}
                            onToast={showToast}
                          />
                        ) : !runningStage ? (
                          <div className={emptyWrapperCls}>
                            <EmptyStageView
                              label="PRD belum dibuat"
                              desc="Dokumen spesifikasi produk lengkap dengan Sticky Daftar Isi, diagram Mermaid Sequence/ERD, API contracts, dan folder tree akan tampil di sini."
                              surfaceTone={surfaceTone}
                              onRun={() => {
                                const st = getNextMissingStage(plan);
                                void runPipelineFrom(st, plan, byok, st !== "clarify");
                              }}
                              onPickModel={() => {
                                setByokStage("prd");
                                setByokOpen(true);
                              }}
                            />
                          </div>
                        ) : null)}

                      {studioTab === "blueprint" &&
                        (plan.prd ? (
                          <BlueprintSopView
                            key={plan.id || "draft-blueprint"}
                            prd={plan.prd}
                            surfaceTone={surfaceTone}
                            runningBlueprint={runningStage === "blueprint"}
                            onRegenerateBlueprint={() =>
                              void runPipelineFrom("blueprint", plan, byok, true, { singleStageOnly: true })
                            }
                            onToast={showToast}
                          />
                        ) : !runningStage ? (
                          <div className={emptyWrapperCls}>
                            <EmptyStageView
                              label="Blueprint & SOP belum dibuat"
                              desc="Bangun PRD terlebih dahulu lalu PlanForge V3 akan menyusun 7 Pilar Pro-Builder SOP: rasionalisasi stack, gembok database anti-bentrok, state machine, kontrak 5 kondisi UI, matriks konflik, dan rencana rollback."
                              surfaceTone={surfaceTone}
                              onRun={() => {
                                const st = getNextMissingStage(plan);
                                void runPipelineFrom(st, plan, byok, st !== "clarify");
                              }}
                              onPickModel={() => {
                                setByokStage("blueprint");
                                setByokOpen(true);
                              }}
                            />
                          </div>
                        ) : null)}

                      {studioTab === "roadmap" &&
                        (plan.roadmap ? (
                          <RoadmapFlowView
                            key={plan.id || "draft-roadmap"}
                            prd={plan.prd}
                            roadmap={plan.roadmap}
                            tasksDoc={plan.tasks}
                            surfaceTone={surfaceTone}
                            initialFocusFeature={focusFeature}
                            onOpenTask={(taskId) => {
                              setFocusTaskId(taskId);
                              setStudioTab("tasks");
                            }}
                            onSaveMilestone={(m) => void handleSaveMilestone(m)}
                          />
                        ) : !runningStage ? (
                          <div className={emptyWrapperCls}>
                            <EmptyStageView
                              label="Roadmap belum dibuat"
                              desc="Interactive Node Graph (React Flow) dari akar proyek ke Milestone (M-xxx) dan Fitur beserta Feature Spec Drawer akan tampil di sini."
                              surfaceTone={surfaceTone}
                              onRun={() => {
                                const st = getNextMissingStage(plan);
                                void runPipelineFrom(st, plan, byok, st !== "clarify");
                              }}
                              onPickModel={() => {
                                setByokStage("roadmap");
                                setByokOpen(true);
                              }}
                            />
                          </div>
                        ) : null)}

                      {studioTab === "tasks" &&
                        (plan.tasks?.tasks.length ? (
                          <TasksBoardView
                            key={plan.id || "draft-tasks"}
                            tasksDoc={plan.tasks}
                            prd={plan.prd}
                            targetAgent={plan.targetAgent}
                            surfaceTone={surfaceTone}
                            initialFocusTaskId={focusTaskId}
                            ledgerSync={plan.connectMeta?.projectDir ? ledgerSync : null}
                            onSyncFromDisk={
                              plan.connectMeta?.projectDir
                                ? () => void syncPlanTasksFromDisk(plan, { notify: true })
                                : undefined
                            }
                            onUpdateTaskStatus={handleUpdateTaskStatus}
                            onSaveTask={(t) => void handleSaveTask(t)}
                            onToast={showToast}
                          />
                        ) : !runningStage ? (
                          <div className={emptyWrapperCls}>
                            <EmptyStageView
                              label="Daftar task belum dibuat"
                              desc="Papan Kanban & List View (T-001 dst) lengkap dengan status persisten, perintah verifikasi, dan Copyable Prompt agen akan tampil di sini."
                              surfaceTone={surfaceTone}
                              onRun={() => {
                                const st = getNextMissingStage(plan);
                                void runPipelineFrom(st, plan, byok, st !== "clarify");
                              }}
                              onPickModel={() => {
                                setByokStage("tasks");
                                setByokOpen(true);
                              }}
                            />
                          </div>
                        ) : null)}

                      {studioTab === "health" &&
                        (plan.health ? (
                          <HealthStudioView
                            health={plan.health}
                            running={Boolean(runningStage)}
                            fixingIssueId={fixingIssueId}
                            surfaceTone={surfaceTone}
                            onAutoRepair={() => void handleAutoRepair()}
                            onFixIssue={(issue) => void handleAutoRepair(issue)}
                            onReevaluate={() => void handleReevaluateHealth()}
                            onPickAuditModel={() => {
                              setByokStage("audit");
                              setByokOpen(true);
                            }}
                            onJumpIssue={handleJumpHealthIssue}
                          />
                        ) : !runningStage ? (
                          <div className={emptyWrapperCls}>
                            <EmptyStageView
                              label="Belum ada laporan Health"
                              desc="Smart Health v2 akan otomatis mengevaluasi kelengkapan & sinkronisasi setelah rencana dibuat."
                              surfaceTone={surfaceTone}
                              onRun={() => {
                                const st = getNextMissingStage(plan);
                                void runPipelineFrom(st, plan, byok, st !== "clarify");
                              }}
                              onPickModel={() => {
                                setByokStage("audit");
                                setByokOpen(true);
                              }}
                            />
                          </div>
                        ) : null)}

                      {studioTab === "chat" &&
                        (plan.prd ? (
                          <ChatRefineView
                            key={plan.id || "draft-chat"}
                            brief={plan.brief}
                            prd={plan.prd}
                            roadmap={plan.roadmap}
                            tasksDoc={plan.tasks}
                            modelLabel={activeTabModelId || "Pilih model"}
                            hasByokKey={hasConfiguredByok}
                            messages={chatMessages}
                            revisions={revisions}
                            sending={refining}
                            restoringId={restoringRevId}
                            surfaceTone={surfaceTone}
                            onSendMessage={(msg) => void handleSendRefine(msg)}
                            onWebChatRevise={handleWebChatRevise}
                            onRestoreRevision={(revId) => void handleRestoreRevision(revId)}
                            onSaveManualSnapshot={() => void handleManualSnapshot()}
                            onOpenByok={() => {
                              setByokStage("prd");
                              setByokOpen(true);
                            }}
                            onJumpTab={(t) => setStudioTab(t)}
                          />
                        ) : !runningStage ? (
                          <div className={emptyWrapperCls}>
                            <EmptyStageView
                              label="Bangun PRD dulu sebelum revisi chat"
                              desc="Setelah PRD dan rencana awal tersedia, kamu bisa merevisi fitur, tech stack, atau storage mode lewat Chat dengan Auto-Sync Cascade & Riwayat Revisi."
                              surfaceTone={surfaceTone}
                              onRun={() => {
                                const st = getNextMissingStage(plan);
                                void runPipelineFrom(st, plan, byok, st !== "clarify");
                              }}
                              onPickModel={() => {
                                setByokStage("prd");
                                setByokOpen(true);
                              }}
                            />
                          </div>
                        ) : null)}
                    </div>
                  )}
                </>
              )}

              {nav === "connect" && (
                <ConnectHubView
                  plan={plan}
                  surfaceTone={surfaceTone}
                  onConnected={handleConnectedMeta}
                  onJumpToHealth={() => {
                    setNav("studio");
                    setStudioTab("health");
                  }}
                  onJumpToMonitor={() => setNav("monitor")}
                  onJumpToStudio={() => setNav("studio")}
                  onToast={showToast}
                />
              )}

              {nav === "monitor" && (
                <MonitorHubView
                  plan={plan}
                  surfaceTone={surfaceTone}
                  onOpenConnect={() => setNav("connect")}
                  onOpenFolderSession={onSidebarOpenFolderSession}
                  onHandoffApplied={(meta, targetLabel) => {
                    handleUpdatePlanField({ connectMeta: meta, targetAgent: targetLabel });
                  }}
                  onOpenTask={(taskId) => {
                    setFocusTaskId(taskId);
                    setNav("studio");
                    setStudioTab("tasks");
                  }}
                  onLedgerSync={(snap) => applyLedgerSnapshot(snap)}
                  onToast={showToast}
                />
              )}

              {nav === "gates" && (
                <GatesHubView
                  key={plan.id || "draft-gates"}
                  projectTitle={plan.title || "Proyek baru"}
                  projectSubtitle={
                    plan.prd?.one_liner || plan.brief?.one_liner || plan.idea || "Atur aturan wajib proyek, gerbang terminal, budget, dan prompt review agen."
                  }
                  hideHeader={Boolean(runningStage)}
                  gates={plan.gates || defaultGatesConfig("agy")}
                  taskCount={activeTaskCount}
                  surfaceTone={surfaceTone}
                  onSaveGates={handleSaveGates}
                  onToast={showToast}
                />
              )}

              {nav === "templates" && (
                <TemplatesHubView
                  activeStarterId={plan.starterId}
                  hideHeader={Boolean(runningStage)}
                  surfaceTone={surfaceTone}
                  onUseStarter={handleUseStarterTemplate}
                  onToast={showToast}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals & Drawers — strictly conditionally mounted (0 JS / 0 hooks / 0 listeners when closed) */}
      {byokOpen && (
        <ByokModal
          open={byokOpen}
          theme={theme}
          initialStage={byokStage}
          user={user}
          config={byok}
          onChange={setByok}
          onClose={() => setByokOpen(false)}
          onToast={showToast}
        />
      )}

      {webChatOpen && (
        <WebChatModal
          open={webChatOpen}
          theme={theme}
          plan={plan}
          revision={saved.current?.revision}
          includeDiscoveryDefault={byok.interactiveClarify}
          onClose={() => setWebChatOpen(false)}
          onImported={(res) => void handleWebChatImported(res)}
          onToast={showToast}
        />
      )}

      {authOpen && (
        <AuthModal
          open={authOpen}
          theme={theme}
          onClose={() => setAuthOpen(false)}
          onAuthenticated={(u) => {
            setUser(u);
            void refreshSessions();
            void refreshSavedKeyHints();
            showToast(`Selamat datang, ${u.name}!`);
          }}
        />
      )}

      {pendingDeleteSession && (
        <ConfirmDialog
          open={Boolean(pendingDeleteSession)}
          theme={theme}
          title="Hapus sesi proyek?"
          description={`Sesi "${pendingDeleteSession?.title || "Sesi proyek"}" beserta seluruh dokumen Brief, PRD, Roadmap, Tasks, dan riwayat chat-nya akan dihapus permanen.`}
          confirmLabel="Hapus Sesi"
          cancelLabel="Batal"
          danger
          busy={deletingSession}
          onConfirm={() => void confirmDeleteSession()}
          onCancel={() => {
            if (!deletingSession) setPendingDeleteSession(null);
          }}
        />
      )}

      {cmdkOpen && (
        <CommandPaletteModal
          open={cmdkOpen}
          theme={theme}
          query={cmdkQuery}
          items={cmdkItems}
          onQueryChange={setCmdkQuery}
          onClose={() => setCmdkOpen(false)}
        />
      )}

      {guideOpen && (
        <GuideDrawer open={guideOpen} theme={theme} onClose={() => setGuideOpen(false)} />
      )}

      {openFolderModalOpen && (
        <FolderPickerModal
          open={openFolderModalOpen}
          initialDir={plan.connectMeta?.projectDir || ""}
          surfaceTone={surfaceTone}
          onSelect={(dirPath) => void handleOpenFromFolder(dirPath)}
          onClose={() => setOpenFolderModalOpen(false)}
        />
      )}

      {/* Floating Toast */}
      {saveError && (
        <div role="alert" className="fixed bottom-5 left-1/2 z-[200] w-[min(92vw,36rem)] -translate-x-1/2 rounded-xl bg-red-950 p-4 text-sm text-white shadow-lg">
          <strong>Perubahan belum disimpan.</strong> {saveError}
          <div className="mt-2 flex gap-4 underline">
            <button type="button" onClick={() => void flushEdits()}>Coba simpan lagi</button>
            <button type="button" onClick={() => {
              const link = document.createElement("a");
              link.href = URL.createObjectURL(new Blob([JSON.stringify(planRef.current, null, 2)], { type: "application/json" }));
              link.download = "perubahan-lokal.json";
              link.click();
              URL.revokeObjectURL(link.href);
            }}>Unduh perubahan lokal</button>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border px-4 py-2 text-xs font-medium shadow-xl ${
            theme === "day"
              ? "border-[#0f172a]/[0.12] bg-[#0f172a] text-white"
              : "border-white/15 bg-[#141720] text-white"
          }`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
