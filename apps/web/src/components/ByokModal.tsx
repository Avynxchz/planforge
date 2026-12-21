"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  Cpu,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
  Zap
} from "lucide-react";
import { resolveProviderLogo } from "@/lib/ai/brand-logos";
import {
  chunkArray,
  selectAllChatModels,
  selectProbeCandidates,
  sortCatalogByProbe
} from "@/lib/ai/probe-helpers";
import {
  CURATED_MODELS,
  detectProviderFromKey,
  formatModelName,
  PROVIDERS,
  sanitizeApiKey,
  type ModelCatalogItem,
  type ProviderId
} from "@/lib/ai/providers";
import { PlanForgeMark } from "./PlanForgeMark";
import type { PlanForgeTheme } from "@/lib/theme-context";
import { GenerationRouting } from "./byok/GenerationRouting";
import { ByokModelCatalog, type ProbeEntry } from "./byok/ByokModelCatalog";
import type { AuthUser, ByokConfig, ReasoningEffort, StageKey } from "./types";

interface ByokModalProps {
  open: boolean;
  theme?: PlanForgeTheme;
  initialStage?: StageKey;
  user: AuthUser | null;
  config: ByokConfig;
  onChange: (next: ByokConfig) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

const STAGES: Array<{ key: StageKey; num: number; label: string }> = [
  { key: "clarify", num: 1, label: "Clarify" },
  { key: "prd", num: 2, label: "PRD" },
  { key: "blueprint", num: 3, label: "Blueprint" },
  { key: "roadmap", num: 4, label: "Roadmap" },
  { key: "tasks", num: 5, label: "Tasks" },
  { key: "audit", num: 6, label: "Repair" }
];

const QUICK_PROVIDERS: Array<{ id: ProviderId; shortLabel: string }> = [
  { id: "openrouter", shortLabel: "OpenRouter" },
  { id: "nvidia", shortLabel: "NVIDIA NIM" },
  { id: "openai", shortLabel: "OpenAI" },
  { id: "anthropic", shortLabel: "Anthropic" },
  { id: "gemini", shortLabel: "Gemini" },
  { id: "groq", shortLabel: "Groq" },
  { id: "deepseek", shortLabel: "DeepSeek" },
  { id: "ollama", shortLabel: "Ollama" },
  { id: "custom", shortLabel: "Gateway / 9Router" },
  { id: "demo", shortLabel: "Demo" }
];

function supportsExtendedReasoning(modelId: string): boolean {
  return /(^|\/)(o1|o3|o4|gpt-5|codex)|claude-(3[.-]7|4)|sonnet-4|opus-4|deepseek-(r1|v4|reasoner)|gemini-(2\.5|3)|nemotron|qwq|qwen3/i.test(
    modelId
  );
}

export function ByokModal({
  open,
  theme = "night",
  initialStage = "clarify",
  user,
  config,
  onChange,
  onClose,
  onToast
}: ByokModalProps) {
  const isDay = theme === "day";
  const [activeStage, setActiveStage] = useState<StageKey>(initialStage);
  const [showKey, setShowKey] = useState(false);

  // Local input drafts so typing never triggers full WorkspaceShell re-renders per keystroke
  const [keyDraft, setKeyDraft] = useState(config.apiKey);
  const [baseUrlDraft, setBaseUrlDraft] = useState(config.baseUrl);
  const [catalog, setCatalog] = useState<ModelCatalogItem[]>(CURATED_MODELS[config.provider] || []);
  const [search, setSearch] = useState("");
  const [freeOnly, setFreeOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "failed">("all");
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [manualModel, setManualModel] = useState("");

  const [loadingModels, setLoadingModels] = useState(false);
  const [modelState, setModelState] = useState<"idle" | "ok" | "err">("idle");
  const [modelStatus, setModelStatus] = useState("Siap muat katalog via Server Proxy (0 CORS)");
  const [testingModel, setTestingModel] = useState(false);
  const [testState, setTestState] = useState<"idle" | "testing" | "ok" | "err">("idle");
  const [testText, setTestText] = useState("Belum dites");
  const [savingVault, setSavingVault] = useState(false);

  // Batched live scanner state (throttled updates for smooth 60 FPS UI)
  const [probes, setProbes] = useState<Record<string, ProbeEntry>>({});
  const [scanning, setScanning] = useState(false);
  const [scanModeLabel, setScanModeLabel] = useState("Scan Prioritas");
  const [scanProgress, setScanProgress] = useState({ done: 0, total: 0, batch: 1, totalBatches: 1 });
  const [currentlyTesting, setCurrentlyTesting] = useState<string[]>([]);
  const [scanNotice, setScanNotice] = useState("");

  const probeAbortRef = useRef<AbortController | null>(null);
  const probeBufferRef = useRef<Record<string, ProbeEntry>>({});
  const priorProbesRef = useRef<Map<string, ProbeEntry>>(new Map());
  const probesRef = useRef(probes);
  probesRef.current = probes;
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const configRef = useRef(config);
  configRef.current = config;
  const keyDraftRef = useRef(keyDraft);
  keyDraftRef.current = keyDraft;
  const baseUrlDraftRef = useRef(baseUrlDraft);
  baseUrlDraftRef.current = baseUrlDraft;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (open) {
      setActiveStage(initialStage);
      setKeyDraft(config.apiKey);
      setBaseUrlDraft(config.baseUrl);
      setCatalog((prev) => (prev.length ? prev : CURATED_MODELS[config.provider] || []));
    } else {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
        const cur = configRef.current;
        if (keyDraftRef.current !== cur.apiKey || baseUrlDraftRef.current !== cur.baseUrl) {
          onChangeRef.current({
            ...cur,
            apiKey: keyDraftRef.current,
            baseUrl: baseUrlDraftRef.current
          });
        }
      }
      probeAbortRef.current?.abort();
      probeAbortRef.current = null;
      setScanning(false);
      setCurrentlyTesting([]);
    }
  }, [open, initialStage, config.provider]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onChangeRef.current({
          ...configRef.current,
          apiKey: keyDraftRef.current,
          baseUrl: baseUrlDraftRef.current
        });
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      probeAbortRef.current?.abort();
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
        const cur = configRef.current;
        if (keyDraftRef.current !== cur.apiKey || baseUrlDraftRef.current !== cur.baseUrl) {
          onChangeRef.current({
            ...cur,
            apiKey: keyDraftRef.current,
            baseUrl: baseUrlDraftRef.current
          });
        }
      }
    };
  }, []);

  useEffect(() => {
    setVisibleLimit(50);
  }, [search, freeOnly, statusFilter, config.provider]);

  function scheduleFlushProbes() {
    if (flushTimerRef.current) return;
    flushTimerRef.current = setTimeout(() => {
      flushTimerRef.current = null;
      const batch = probeBufferRef.current;
      probeBufferRef.current = {};
      if (Object.keys(batch).length > 0) {
        setProbes((prev) => ({ ...prev, ...batch }));
      }
    }, 140);
  }

  function flushProbesNow() {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    const batch = probeBufferRef.current;
    probeBufferRef.current = {};
    if (Object.keys(batch).length > 0) {
      setProbes((prev) => ({ ...prev, ...batch }));
    }
  }

  function syncDraftToParent(nextKey: string, nextUrl: string, markUnverified = false) {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      const cur = configRef.current;
      onChange({
        ...cur,
        apiKey: nextKey,
        baseUrl: nextUrl,
        verified: markUnverified ? false : cur.verified
      });
    }, 260);
  }

  const allChatModels = useMemo(() => {
    const pool = freeOnly ? catalog.filter((m) => m.free) : catalog;
    return selectAllChatModels({
      provider: config.provider,
      catalog: pool,
      assignedModels: Object.values(config.stageModels)
    });
  }, [config.provider, catalog, freeOnly, config.stageModels]);

  const allChatCount = allChatModels.length;

  const uncheckedChatModels = useMemo(
    () => allChatModels.filter((id) => probes[id]?.state !== "ok" && probes[id]?.state !== "err"),
    [allChatModels, probes]
  );

  const uncheckedCount = uncheckedChatModels.length;

  const probeStats = useMemo(() => {
    let ok = 0;
    let err = 0;
    let fastestModel = "";
    let fastestMs = Infinity;
    for (const [id, entry] of Object.entries(probes)) {
      if (entry.state === "ok") {
        ok++;
        if ((entry.latencyMs ?? Infinity) < fastestMs) {
          fastestMs = entry.latencyMs ?? Infinity;
          fastestModel = id;
        }
      } else if (entry.state === "err") {
        err++;
      }
    }
    return { ok, err, fastestModel, fastestMs: Number.isFinite(fastestMs) ? fastestMs : 0 };
  }, [probes]);

  const activeModel = config.stageModels[activeStage] || config.stageModels.prd || "";
  const hasExtended = supportsExtendedReasoning(activeModel);
  const efforts: ReasoningEffort[] = hasExtended
    ? ["low", "balance", "high", "xhigh", "max"]
    : ["low", "balance", "high"];

  const matchedModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = catalog.filter((m) => {
      if (freeOnly && !m.free) return false;
      if (q && !m.id.toLowerCase().includes(q) && !m.name.toLowerCase().includes(q)) return false;
      if (statusFilter === "active") return probes[m.id]?.state === "ok";
      if (statusFilter === "failed") return probes[m.id]?.state === "err";
      return true;
    });
    return sortCatalogByProbe(matched, probes);
  }, [catalog, search, freeOnly, statusFilter, probes]);

  const gatewayCombos = useMemo(() => catalog.filter(m => m.isCombo), [catalog]);

  const displayedModels = useMemo(
    () => matchedModels.slice(0, visibleLimit),
    [matchedModels, visibleLimit]
  );

  if (!open) return null;

  const profile = PROVIDERS[config.provider];
  const activeProviderLogo = resolveProviderLogo(config.provider, isDay);
  const savedHint = config.savedKeyHints[config.provider] || "";
  const detectedKeyProvider = detectProviderFromKey(keyDraft);
  const hasProviderMismatch =
    Boolean(detectedKeyProvider) &&
    detectedKeyProvider !== config.provider &&
    config.provider !== "custom";

  function closeAndCommit() {
    onChange({ ...configRef.current, apiKey: keyDraft, baseUrl: baseUrlDraft });
    onClose();
  }

  function stopScan() {
    probeAbortRef.current?.abort();
    probeAbortRef.current = null;
    flushProbesNow();
    setScanning(false);
    setCurrentlyTesting([]);
    const restored = new Map(priorProbesRef.current);
    priorProbesRef.current.clear();
    setProbes((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(next)) {
        if (v.state === "pending") {
          const prior = restored.get(k);
          if (prior) {
            next[k] = prior;
          } else {
            delete next[k];
          }
        }
      }
      return next;
    });
  }

  function updateProvider(nextProvider: ProviderId, keepKey = false) {
    if (nextProvider === config.provider) return;
    stopScan();
    const curated = CURATED_MODELS[nextProvider] || [];
    const defaultModel = curated[0]?.id || "";
    const existingDetected = detectProviderFromKey(keyDraft);
    const shouldClearKey =
      !keepKey && nextProvider !== config.provider && (nextProvider === "custom" || config.provider === "custom" || Boolean(existingDetected && existingDetected !== nextProvider));
    const nextKey = shouldClearKey ? "" : keyDraft;
    const nextBase = nextProvider === "custom" ? "" : PROVIDERS[nextProvider].baseUrl;

    setKeyDraft(nextKey);
    setBaseUrlDraft(nextBase);
    setCatalog(curated);
    setProbes({});
    setStatusFilter("all");
    setScanNotice("");
    setScanProgress({ done: 0, total: 0, batch: 1, totalBatches: 1 });
    setTestState("idle");
    setTestText("Belum dites");
    setModelState("idle");
    setModelStatus(
      nextProvider === "demo"
        ? "Mode demo offline aktif (tanpa API key)"
        : `Siap muat katalog ${PROVIDERS[nextProvider].label} tanpa CORS`
    );

    onChange({
      ...configRef.current,
      provider: nextProvider,
      baseUrl: nextBase,
      apiKey: nextKey,
      verified: nextProvider === "demo" || !PROVIDERS[nextProvider].needsKey,
      stageModels: defaultModel || nextProvider === "custom"
        ? {
            clarify: defaultModel,
            prd: defaultModel,
            blueprint: defaultModel,
            roadmap: defaultModel,
            tasks: curated[1]?.id || defaultModel,
            audit: defaultModel
          }
        : configRef.current.stageModels
    });
  }

  function assignModel(modelId: string, applyAll = false) {
    const clean = modelId.trim();
    if (!clean) return;
    const cur = configRef.current;
    const nextModels = applyAll
      ? { clarify: clean, prd: clean, blueprint: clean, roadmap: clean, tasks: clean, audit: clean }
      : { ...cur.stageModels, [activeStage]: clean };
    onChange({ ...cur, apiKey: keyDraft, baseUrl: baseUrlDraft, stageModels: nextModels });
    setManualModel(clean);
  }

  async function runMultiBatchProbe(
    targetModels: string[],
    modeLabel: string,
    overrideConfig?: Pick<ByokConfig, "provider" | "baseUrl" | "apiKey" | "stageModels">
  ) {
    const cfg = overrideConfig || {
      ...configRef.current,
      apiKey: keyDraft,
      baseUrl: baseUrlDraft
    };
    if (cfg.provider === "demo" || targetModels.length === 0) return;

    stopScan();
    const uniqueAll = Array.from(new Set(targetModels));
    const batches = chunkArray(uniqueAll, 20);
    const ctrl = new AbortController();
    probeAbortRef.current = ctrl;

    // Snapshot any existing ok/err entries so stopping or hitting a rate-limit never wipes prior results
    const existingSnapshot = { ...probesRef.current };
    priorProbesRef.current.clear();
    for (const m of uniqueAll) {
      const prev = existingSnapshot[m];
      if (prev && (prev.state === "ok" || prev.state === "err")) {
        priorProbesRef.current.set(m, prev);
      }
    }

    setScanning(true);
    setScanModeLabel(modeLabel);
    setScanNotice("");
    setCurrentlyTesting([]);
    setScanProgress({ done: 0, total: uniqueAll.length, batch: 1, totalBatches: batches.length });

    let completed = 0;
    let fatalMsg = "";
    const batchResults: Record<string, ProbeEntry> = {};
    const inflight = new Set<string>();

    try {
      for (let bIdx = 0; bIdx < batches.length; bIdx++) {
        if (ctrl.signal.aborted || fatalMsg) break;
        const batch = batches[bIdx];
        setScanProgress({
          done: completed,
          total: uniqueAll.length,
          batch: bIdx + 1,
          totalBatches: batches.length
        });

        for (const m of batch) {
          probeBufferRef.current[m] = { state: "pending" };
        }
        scheduleFlushProbes();

        const res = await fetch("/api/ai/probe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            provider: cfg.provider,
            baseUrl: cfg.baseUrl,
            apiKey: sanitizeApiKey(cfg.apiKey),
            models: batch,
            timeoutMs: 14000
          })
        });

        if (!res.ok || !res.body) {
          const errData = await res.json().catch(() => ({}));
          fatalMsg = errData.error || `Scan gagal (HTTP ${res.status})`;
          setScanNotice(fatalMsg);
          break;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const ev = JSON.parse(trimmed) as {
                type: string;
                model?: string;
                ok?: boolean;
                latencyMs?: number;
                reason?: string;
              };

              if (ev.type === "testing" && ev.model) {
                inflight.add(ev.model);
                setCurrentlyTesting(Array.from(inflight).slice(0, 4));
              } else if (ev.type === "result" && ev.model) {
                inflight.delete(ev.model);
                setCurrentlyTesting(Array.from(inflight).slice(0, 4));
                completed++;
                setScanProgress({
                  done: completed,
                  total: uniqueAll.length,
                  batch: bIdx + 1,
                  totalBatches: batches.length
                });

                const entry: ProbeEntry = {
                  state: ev.ok ? "ok" : "err",
                  latencyMs: ev.latencyMs,
                  reason: ev.reason
                };
                batchResults[ev.model] = entry;
                priorProbesRef.current.delete(ev.model);
                probeBufferRef.current[ev.model] = entry;
                scheduleFlushProbes();
              } else if (ev.type === "fatal" && ev.reason) {
                fatalMsg = ev.reason;
                setScanNotice(ev.reason);
                setModelState("err");
                setModelStatus(ev.reason);
              }
            } catch {
              // ignore malformed chunk
            }
          }
        }

        flushProbesNow();
        if (bIdx < batches.length - 1 && !ctrl.signal.aborted && !fatalMsg) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }

      flushProbesNow();
      const restoredOnEnd = new Map(priorProbesRef.current);
      priorProbesRef.current.clear();

      // Build unified merged probe map (existing verified results + new batch results)
      const mergedProbes: Record<string, ProbeEntry> = { ...existingSnapshot, ...batchResults };
      for (const m of uniqueAll) {
        if (!batchResults[m]) {
          const prior = restoredOnEnd.get(m);
          if (prior) {
            mergedProbes[m] = prior;
          } else if (mergedProbes[m]?.state === "pending") {
            delete mergedProbes[m];
          }
        }
      }

      setProbes((prev) => {
        const next = { ...prev, ...batchResults };
        for (const m of uniqueAll) {
          if (next[m]?.state === "pending") {
            const prior = restoredOnEnd.get(m);
            if (prior) {
              next[m] = prior;
            } else {
              delete next[m];
            }
          }
        }
        return next;
      });

      // Compute unified accumulated totals across ALL scanned models (previous + current run)
      let totalActive = 0;
      let overallFastestId = "";
      let overallFastestMs = Infinity;
      const mergedFailedSet = new Set<string>();
      const mergedActiveSet = new Set<string>();
      for (const [id, entry] of Object.entries(mergedProbes)) {
        if (entry.state === "ok") {
          totalActive++;
          mergedActiveSet.add(id);
          if ((entry.latencyMs ?? Infinity) < overallFastestMs) {
            overallFastestMs = entry.latencyMs ?? Infinity;
            overallFastestId = id;
          }
        } else if (entry.state === "err") {
          mergedFailedSet.add(id);
        }
      }

      if (totalActive > 0 && overallFastestId) {
        const latest = configRef.current;
        const nextModels = { ...latest.stageModels };
        let repaired = false;
        for (const st of STAGES) {
          const curM = nextModels[st.key];
          if (!curM || (latest.provider !== "custom" && mergedFailedSet.has(curM) && !mergedActiveSet.has(curM))) {
            nextModels[st.key] = overallFastestId;
            repaired = true;
          }
        }
        onChange({
          ...latest,
          apiKey: keyDraft,
          baseUrl: baseUrlDraft,
          verified: true,
          stageModels: repaired ? nextModels : latest.stageModels
        });
        setTestState("ok");
        setTestText(`Terverifikasi · ${totalActive} model aktif (tercepat ${overallFastestMs} ms)`);
        if (repaired) {
          onToast(`Model yang gagal otomatis diganti ke ${formatModelName(overallFastestId)} (aktif)`);
        }
      } else if (fatalMsg) {
        onChange({ ...configRef.current, verified: false });
      } else if (completed > 0) {
        setScanNotice(
          "Belum ada model aktif dari batch ini. Cek saldo/akses API key kamu atau coba provider lain."
        );
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === "AbortError")) {
        setScanNotice(err instanceof Error ? err.message : String(err));
      }
    } finally {
      flushProbesNow();
      setCurrentlyTesting([]);
      setScanning(false);
      probeAbortRef.current = null;
    }
  }

  async function handleLoadModels() {
    stopScan();
    setLoadingModels(true);
    setModelState("idle");
    setModelStatus("Menghubungi provider lewat server proxy...");
    try {
      const cleanKey = sanitizeApiKey(keyDraft);
      const res = await fetch("/api/ai/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: config.provider,
          baseUrl: baseUrlDraft,
          apiKey: cleanKey
        })
      });
      const data = await res.json();
      if (configRef.current.provider !== config.provider || baseUrlDraftRef.current !== baseUrlDraft || keyDraftRef.current !== keyDraft) return;
      if (!res.ok || !data.ok) {
        setModelState("err");
        setModelStatus(data.error || `Gagal memuat model (HTTP ${res.status})`);
        onChange({ ...configRef.current, apiKey: keyDraft, baseUrl: baseUrlDraft, verified: false });
        return;
      }
      const list = Array.isArray(data.models) ? (data.models as ModelCatalogItem[]) : [];
      setCatalog(list);
      setProbes({});
      setStatusFilter("all");
      setModelState("ok");
      const comboCount = list.filter(m => m.isCombo).length;
      const countLabel = config.provider === "custom"
        ? `${list.length - comboCount} model · ${comboCount} combo`
        : `${list.length} model`;
      setModelStatus(
        `Katalog ${profile.label.split(" ")[0]} termuat · ${countLabel} (${data.source === "live" ? "live API" : "kurasi"})`
      );

      let nextStageModels = configRef.current.stageModels;
      if (list.length > 0) {
        const liveSet = new Set(list.map((m) => m.id));
        const fallbackId = list[0].id;
        const reconciled = { ...configRef.current.stageModels };
        let changed = false;
        for (const st of STAGES) {
          const cur = reconciled[st.key];
          if (!cur || (config.provider !== "custom" && data.source === "live" && list.length >= 5 && !liveSet.has(cur))) {
            reconciled[st.key] = fallbackId;
            changed = true;
          }
        }
        if (changed) nextStageModels = reconciled;
      }

      const updatedConfig: ByokConfig = {
        ...configRef.current,
        apiKey: cleanKey || keyDraft,
        baseUrl: baseUrlDraft,
        verified: data.keyVerified !== false,
        stageModels: nextStageModels
      };
      setKeyDraft(updatedConfig.apiKey);
      onChange(updatedConfig);

      // Listing gateway aliases should never advance a combo's rotation or consume generation tokens.
      if (config.provider === "custom") return;
      const candidates = selectProbeCandidates({
        provider: config.provider,
        catalog: list,
        assignedModels: Object.values(nextStageModels),
        limit: 16
      });
      if (candidates.length > 0) {
        void runMultiBatchProbe(candidates, "Auto-Scan Prioritas", updatedConfig);
      }
    } catch (err) {
      setModelState("err");
      setModelStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingModels(false);
    }
  }

  async function handleTestModel(overrideModel?: string) {
    const targetModel = (overrideModel || activeModel).trim();
    if (!targetModel) {
      setTestState("err");
      setTestText("Pilih model dulu");
      return;
    }
    setTestingModel(true);
    setTestState("testing");
    setTestText(`Menguji ${formatModelName(targetModel)}...`);
    setProbes((prev) => ({ ...prev, [targetModel]: { state: "pending" } }));
    try {
      const res = await fetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: config.provider,
          baseUrl: baseUrlDraft,
          apiKey: sanitizeApiKey(keyDraft),
          model: targetModel
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setTestState("err");
        setTestText(data.error || `Gagal HTTP ${res.status}`);
        setProbes((prev) => ({
          ...prev,
          [targetModel]: {
            state: "err",
            latencyMs: data.latencyMs,
            reason: (data.error || `HTTP ${res.status}`).slice(0, 64)
          }
        }));
        return;
      }
      setTestState("ok");
      const actualModelNote =
        data.modelUsed && data.modelUsed !== targetModel ? ` -> ${data.modelUsed}` : "";
      setTestText(`OK · ${data.latencyMs} ms · ${formatModelName(targetModel)}${actualModelNote}`);
      setProbes((prev) => ({
        ...prev,
        [targetModel]: { state: "ok", latencyMs: data.latencyMs }
      }));
      onChange({ ...configRef.current, apiKey: keyDraft, baseUrl: baseUrlDraft, verified: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestState("err");
      setTestText(msg);
      setProbes((prev) => ({
        ...prev,
        [targetModel]: { state: "err", reason: msg.slice(0, 64) }
      }));
    } finally {
      setTestingModel(false);
    }
  }

  async function handleSaveVault() {
    if (!user) {
      onToast("Masuk akun dulu untuk menyimpan key terenkripsi di server.");
      return;
    }
    if (!keyDraft.trim()) {
      onToast("Isi API key terlebih dahulu sebelum menyimpan ke Vault.");
      return;
    }
    setSavingVault(true);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: config.provider,
          baseUrl: baseUrlDraft,
          apiKey: sanitizeApiKey(keyDraft)
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast(data.error || "Gagal menyimpan key.");
        return;
      }
      onChange({
        ...configRef.current,
        apiKey: keyDraft,
        baseUrl: baseUrlDraft,
        savedKeyHints: { ...configRef.current.savedKeyHints, [config.provider]: data.keyHint }
      });
      onToast(`API key ${profile.label} tersimpan terenkripsi (${data.keyHint})`);
    } finally {
      setSavingVault(false);
    }
  }

  function handleScanVisible() {
    const q = search.trim().toLowerCase();
    const visiblePool = catalog.filter(
      (m) =>
        (!freeOnly || m.free) &&
        (!q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
    );
    const pool = visiblePool.length ? visiblePool : catalog;
    const uncheckedPool = pool.filter(
      (m) => probes[m.id]?.state !== "ok" && probes[m.id]?.state !== "err"
    );
    const candidates = selectProbeCandidates({
      provider: config.provider,
      catalog: uncheckedPool.length ? uncheckedPool : pool,
      assignedModels: q || uncheckedPool.length ? [] : Object.values(config.stageModels),
      limit: 16
    });
    if (!candidates.length) {
      onToast("Tidak ada model chat yang cocok untuk dipindai.");
      return;
    }
    void runMultiBatchProbe(candidates, q ? `Scan "${search.trim()}"` : "Scan Prioritas (16)");
  }

  function handleScanRemaining() {
    if (!uncheckedChatModels.length) {
      onToast("Semua model di katalog sudah dicek.");
      return;
    }
    void runMultiBatchProbe(
      uncheckedChatModels,
      `Scan Sisa (${uncheckedChatModels.length})`
    );
  }

  function handleScanAllModels() {
    if (!allChatModels.length) {
      onToast("Katalog masih kosong — klik Hubungkan & Scan terlebih dahulu.");
      return;
    }
    void runMultiBatchProbe(
      allChatModels,
      freeOnly ? `Scan Ulang Gratis (${allChatModels.length})` : `Scan Semua (${allChatModels.length})`
    );
  }

  const scanPct =
    scanProgress.total > 0 ? Math.round((scanProgress.done / scanProgress.total) * 100) : 0;

  const inputCls = isDay
    ? "rounded-xl border border-[#0f172a]/[0.11] bg-white text-[#0f172a] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] disabled:opacity-55"
    : "rounded-xl border border-white/12 bg-[#080a0f] text-white placeholder-slate-500 outline-none focus:border-white/30 disabled:opacity-55";
  const primaryBtnCls = isDay
    ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
    : "bg-white text-[#090b10] hover:bg-slate-100";
  const secondaryBtnCls = isDay
    ? "border-[#0f172a]/[0.11] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
    : "border-white/14 bg-white/[0.06] text-white hover:bg-white/12";

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 ${
        isDay ? "bg-[#0f172a]/35" : "bg-black/75"
      }`}
      onClick={closeAndCommit}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="BYOK dan Model Studio"
        className={`flex max-h-[92vh] w-full max-w-[940px] flex-col overflow-hidden rounded-[24px] border shadow-2xl ${
          isDay
            ? "border-[#0f172a]/[0.10] bg-white"
            : "border-white/12 bg-[#0c0e14]"
        }`}
        style={{ contain: "layout style" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (Image 1: Emblem + Title + Emerald Badge + Subtitle + Close) */}
        <div
          className={`flex items-center justify-between gap-3 border-b px-6 py-4 ${
            isDay ? "border-[#0f172a]/[0.08]" : "border-white/[0.08]"
          }`}
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                isDay
                  ? "bg-[#0f172a] text-white shadow-sm"
                  : "bg-white text-[#090b10]"
              }`}
            >
              <PlanForgeMark className="h-6 w-6" />
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className={`font-display text-[17px] font-bold tracking-[-0.02em] ${
                    isDay ? "text-[#0f172a]" : "text-white"
                  }`}
                >
                  BYOK &amp; Model Studio
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span>Anti-CORS Proxy + Radar Scanner</span>
                </span>
              </div>
              <p className={`mt-0.5 truncate text-xs ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                Gunakan API key milikmu untuk mengakses model dari berbagai provider atau pilih mode Demo Offline.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeAndCommit}
            aria-label="Tutup BYOK Studio"
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#64748b] hover:text-[#0f172a]"
                : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-6 py-3.5">
          {/* Top 2-Column Provider & Connection Zone (Image 1) */}
          <section className="space-y-3">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
              {/* Left: Provider Dropdown with Brand Logo + Quick-Switch Logo Pills */}
              <div className="space-y-2.5">
                <label className="block">
                  <span
                    className={`mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-[0.1em] ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    Provider AI
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center">
                      {activeProviderLogo ? (
                        <img
                          src={activeProviderLogo.src}
                          alt={activeProviderLogo.brand}
                          width={18}
                          height={18}
                          decoding="async"
                          className="h-[18px] w-[18px] object-contain"
                        />
                      ) : config.provider === "demo" ? (
                        <Sparkles className={`h-4 w-4 ${isDay ? "text-[#2563eb]" : "text-emerald-400"}`} />
                      ) : (
                        <Cpu className={`h-4 w-4 ${isDay ? "text-[#64748b]" : "text-slate-400"}`} />
                      )}
                    </span>
                    <select
                      value={config.provider}
                      onChange={(e) => updateProvider(e.target.value as ProviderId)}
                      className={`h-10 w-full pl-10 pr-3 text-sm font-medium ${inputCls}`}
                    >
                      {Object.values(PROVIDERS).map((p) => (
                        <option
                          key={p.id}
                          value={p.id}
                          className={isDay ? "bg-white text-[#0f172a]" : "bg-[#0c0e14] text-white"}
                        >
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </label>

                {/* Quick-Switch Official Brand Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PROVIDERS.map((qp) => {
                    const active = config.provider === qp.id;
                    const logo = resolveProviderLogo(qp.id, isDay);
                    return (
                      <button
                        key={qp.id}
                        type="button"
                        onClick={() => updateProvider(qp.id)}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors duration-100 ${
                          active
                            ? isDay
                              ? "border-[#2563eb] bg-blue-50 font-semibold text-[#1d4ed8] shadow-[0_0_0_1px_rgba(37,99,235,0.12)]"
                              : "border-emerald-400/50 bg-emerald-500/12 font-semibold text-white"
                            : isDay
                              ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#334155] hover:border-[#0f172a]/20 hover:bg-white"
                              : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/22 hover:text-white"
                        }`}
                      >
                        {logo ? (
                          <img
                            src={logo.src}
                            alt=""
                            width={14}
                            height={14}
                            decoding="async"
                            className="h-3.5 w-3.5 shrink-0 object-contain"
                          />
                        ) : (
                          <Sparkles
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active
                                ? isDay
                                  ? "text-[#2563eb]"
                                  : "text-emerald-300"
                                : isDay
                                  ? "text-[#64748b]"
                                  : "text-slate-400"
                            }`}
                          />
                        )}
                        <span>{qp.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Base URL + API Key + Inline Vault Badge + 3 Action Pills */}
              <div className="space-y-2.5">
                <label className="block">
                  <span
                    className={`mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-[0.1em] ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    Base URL
                  </span>
                  <input
                    type="text"
                    value={baseUrlDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBaseUrlDraft(val);
                      if (config.provider === "custom") {
                        setModelState("idle");
                        setCatalog([]);
                      }
                      syncDraftToParent(keyDraft, val, false);
                    }}
                    disabled={config.provider === "demo"}
                    className={`h-9 w-full px-3 font-mono text-xs ${inputCls}`}
                  />
                </label>

                <div>
                  <span
                    className={`mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-[0.1em] ${
                      isDay ? "text-[#64748b]" : "text-slate-400"
                    }`}
                  >
                    API Key
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[190px] flex-1">
                      <input
                        type={showKey ? "text" : "password"}
                        value={keyDraft}
                        disabled={!profile.needsKey}
                        onChange={(e) => {
                          const val = e.target.value;
                          setKeyDraft(val);
                          if (config.provider === "custom") {
                            setModelState("idle");
                            setCatalog([]);
                          }
                          syncDraftToParent(val, baseUrlDraft, true);
                        }}
                        placeholder={
                          savedHint
                            ? `Tersimpan (${savedHint}) — isi jika ingin ganti`
                            : profile.placeholder
                        }
                        className={`h-9 w-full pl-3 pr-9 font-mono text-xs ${inputCls}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((s) => !s)}
                        aria-label="Tampilkan API key"
                        className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 ${
                          isDay
                            ? "text-[#64748b] hover:bg-[#e2e8f0]/60 hover:text-[#0f172a]"
                            : "text-slate-400 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>

                    {savedHint && (
                      <span
                        className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 font-mono text-[10.5px] font-medium ${
                          isDay
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                        }`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        <span>Vault: {savedHint}</span>
                      </span>
                    )}
                  </div>
                </div>

                {config.provider !== "demo" && (
                  <GenerationRouting
                    config={config}
                    onChange={(next) => onChange({ ...next, apiKey: keyDraft, baseUrl: baseUrlDraft })}
                    inputClass={inputCls}
                  />
                )}
                {/* Action Pills Row */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleLoadModels()}
                    disabled={loadingModels || config.provider === "demo"}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition disabled:opacity-45 ${primaryBtnCls}`}
                  >
                    {loadingModels ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    <span>{config.provider === "custom" ? "Muat model & combo" : "Hubungkan & Scan"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleTestModel()}
                    disabled={testingModel}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition disabled:opacity-45 ${secondaryBtnCls}`}
                  >
                    {testingModel ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5" />
                    )}
                    <span>Test 1 Model</span>
                  </button>

                  {user && profile.needsKey && (
                    <button
                      type="button"
                      onClick={() => void handleSaveVault()}
                      disabled={savingVault || !keyDraft.trim()}
                      title="Simpan terenkripsi AES-256-GCM di server"
                      className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition disabled:opacity-40 ${
                        isDay
                          ? "border-blue-200 bg-blue-50 text-[#1d4ed8] hover:bg-blue-100"
                          : "border-sky-400/35 bg-sky-500/12 text-sky-300 hover:bg-sky-500/20"
                      }`}
                    >
                      {savingVault ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                      <span>Simpan Vault</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {hasProviderMismatch && detectedKeyProvider && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  isDay
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-amber-400/35 bg-amber-500/12 text-amber-200"
                }`}
              >
                <span>
                  Key ini terdeteksi milik{" "}
                  <strong className={isDay ? "text-[#0f172a]" : "text-white"}>
                    {PROVIDERS[detectedKeyProvider].label}
                  </strong>
                  , sedangkan pilihan aktif masih{" "}
                  <strong className={isDay ? "text-[#0f172a]" : "text-white"}>{profile.label}</strong>.
                </span>
                <button
                  type="button"
                  onClick={() => updateProvider(detectedKeyProvider, true)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold ${primaryBtnCls}`}
                >
                  Pindah ke {PROVIDERS[detectedKeyProvider].label}
                </button>
              </div>
            )}

            {/* 2 Compact Status Log Strips Side-by-Side (Image 1) */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div
                className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 font-mono text-[11.5px] ${
                  modelState === "err"
                    ? isDay
                      ? "border-rose-200 bg-rose-50 text-rose-700"
                      : "border-rose-400/30 bg-rose-500/10 text-rose-200"
                    : modelState === "ok"
                      ? isDay
                        ? "border-emerald-200 bg-emerald-50/80 text-emerald-800"
                        : "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                      : isDay
                        ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#475569]"
                        : "border-white/10 bg-white/[0.03] text-slate-300"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      modelState === "err"
                        ? "bg-rose-500"
                        : config.verified
                          ? "bg-emerald-500"
                          : "bg-amber-400"
                    }`}
                  />
                  <span className="truncate">{modelStatus}</span>
                </div>
                {config.provider !== "demo" && (
                  <button
                    type="button"
                    onClick={() => void handleLoadModels()}
                    disabled={loadingModels}
                    title="Muat ulang katalog"
                    className="shrink-0 opacity-65 transition hover:opacity-100 disabled:opacity-30"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingModels ? "animate-spin" : ""}`} />
                  </button>
                )}
              </div>

              <div
                className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 font-mono text-[11.5px] ${
                  testState === "ok"
                    ? isDay
                      ? "border-blue-200 bg-blue-50/80 text-[#1d4ed8]"
                      : "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                    : testState === "err"
                      ? isDay
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-rose-400/30 bg-rose-500/10 text-rose-200"
                      : testState === "testing"
                        ? isDay
                          ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                          : "border-sky-400/30 bg-sky-500/10 text-sky-300"
                        : isDay
                          ? "border-[#0f172a]/[0.08] bg-[#f8fafc] text-[#475569]"
                          : "border-white/10 bg-white/[0.03] text-slate-400"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      testState === "ok"
                        ? isDay
                          ? "bg-[#2563eb]"
                          : "bg-emerald-400"
                        : testState === "err"
                          ? "bg-rose-500"
                          : testState === "testing"
                            ? "animate-pulse bg-sky-500"
                            : "bg-slate-400"
                    }`}
                  />
                  <span className="truncate">{testText}</span>
                </div>
                {testState === "ok" && <Check className="h-3.5 w-3.5 shrink-0" />}
                {testState === "err" && <XCircle className="h-3.5 w-3.5 shrink-0" />}
                {testState === "testing" && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
              </div>
            </div>
          </section>

          {/* Section: Stage Mapping Header + Effort Pill + 5 Horizontal Stage Cards */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className={`text-sm font-bold tracking-[-0.01em] ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  Pemetaan model &amp; radar ketersediaan
                </h3>
                <p className={`text-xs ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                  Model yang aktif otomatis naik ke paling atas, yang tidak bisa ditandai alasannya.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    isDay ? "text-[#64748b]" : "text-slate-500"
                  }`}
                >
                  Effort
                </span>
                <div
                  className={`inline-flex gap-0.5 rounded-full border p-0.5 ${
                    isDay
                      ? "border-[#0f172a]/[0.09] bg-[#f1f5f9]"
                      : "border-white/10 bg-white/[0.04]"
                  }`}
                >
                  {efforts.map((ef) => (
                    <button
                      key={ef}
                      type="button"
                      onClick={() => onChange({ ...configRef.current, apiKey: keyDraft, baseUrl: baseUrlDraft, reasoningEffort: ef })}
                      className={`rounded-full px-3 py-1 text-[11px] font-medium capitalize transition ${
                        config.reasoningEffort === ef
                          ? isDay
                            ? "bg-blue-50 font-semibold text-[#1d4ed8] ring-1 ring-inset ring-blue-200"
                            : "bg-white font-semibold text-[#090b10]"
                          : isDay
                            ? "text-[#475569] hover:text-[#0f172a]"
                            : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {ef === "xhigh" ? "XHigh" : ef}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 6 Horizontal Stage Cards (including V3 Blueprint & SOP) */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {STAGES.map((st) => {
                const sel = st.key === activeStage;
                const mid =
                  config.stageModels[st.key] ||
                  (st.key === "blueprint" ? config.stageModels.prd : "") ||
                  "";
                const p = mid ? probes[mid] : undefined;
                const displayModel =
                  config.provider === "demo"
                    ? "Demo Offline"
                    : mid
                      ? formatModelName(mid)
                      : "Belum dipilih";
                return (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setActiveStage(st.key)}
                    className={`group flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left transition ${
                      sel
                        ? isDay
                          ? "border-[#2563eb] bg-blue-50/75 shadow-[0_0_0_1px_rgba(37,99,235,0.14)]"
                          : "border-emerald-400/50 bg-emerald-500/10 shadow-[0_0_0_1px_rgba(52,211,153,0.18)]"
                        : isDay
                          ? "border-[#0f172a]/[0.09] bg-[#f8fafc] hover:border-[#0f172a]/20 hover:bg-white"
                          : "border-white/10 bg-white/[0.025] hover:border-white/22 hover:bg-white/[0.05]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`grid h-4 w-4 shrink-0 place-items-center rounded-full font-mono text-[9.5px] font-bold ${
                            sel
                              ? isDay
                                ? "bg-[#2563eb] text-white"
                                : "bg-emerald-400 text-[#052e16]"
                              : isDay
                                ? "border border-[#cbd5e1] bg-white text-[#475569]"
                                : "border border-white/15 bg-white/[0.06] text-slate-300"
                          }`}
                        >
                          {st.num}
                        </span>
                        <span
                          className={`font-mono text-[10px] font-bold uppercase tracking-wider ${
                            sel
                              ? isDay
                                ? "text-[#1d4ed8]"
                                : "text-emerald-300"
                              : isDay
                                ? "text-[#334155]"
                                : "text-slate-300"
                          }`}
                        >
                          {st.label}
                        </span>
                      </div>

                      <div className="mt-1 flex items-center gap-1.5">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            p?.state === "ok"
                              ? "bg-emerald-500"
                              : p?.state === "err"
                                ? "bg-rose-500"
                                : p?.state === "pending"
                                  ? "animate-pulse bg-sky-400"
                                  : sel
                                    ? isDay
                                      ? "bg-[#2563eb]"
                                      : "bg-emerald-300"
                                    : isDay
                                      ? "bg-slate-300"
                                      : "bg-slate-600"
                          }`}
                        />
                        <span
                          className={`block truncate text-[11.5px] font-semibold ${
                            sel
                              ? isDay
                                ? "text-[#1d4ed8]"
                                : "text-white"
                              : isDay
                                ? "text-[#475569]"
                                : "text-slate-300"
                          }`}
                        >
                          {displayModel}
                        </span>
                      </div>
                    </div>

                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 transition ${
                        sel
                          ? isDay
                            ? "text-[#2563eb]"
                            : "text-emerald-300"
                          : isDay
                            ? "text-[#94a3b8] group-hover:text-[#475569]"
                            : "text-slate-600 group-hover:text-slate-300"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Radar Bar + Model Catalog + Manual Entry */}
            <ByokModelCatalog
              isDay={isDay}
              provider={config.provider}
              activeStage={activeStage}
              activeModel={activeModel}
              search={search}
              freeOnly={freeOnly}
              statusFilter={statusFilter}
              manualModel={manualModel}
              displayedModels={displayedModels}
              gatewayCombos={gatewayCombos}
              gatewayLoaded={modelState === "ok" && config.provider === "custom"}
              totalMatched={matchedModels.length}
              probes={probes}
              probeStats={probeStats}
              allChatCount={allChatCount}
              uncheckedCount={uncheckedCount}
              scanning={scanning}
              scanModeLabel={scanModeLabel}
              scanPct={scanPct}
              scanProgress={scanProgress}
              currentlyTesting={currentlyTesting}
              scanNotice={scanNotice}
              onSearchChange={setSearch}
              onStatusFilterChange={setStatusFilter}
              onFreeOnlyChange={setFreeOnly}
              onManualModelChange={setManualModel}
              onAssignModel={assignModel}
              onTestModel={(modelId) => void handleTestModel(modelId)}
              onApplyFastest={() => {
                if (!probeStats.fastestModel) return;
                assignModel(probeStats.fastestModel, true);
                onToast(
                  `Semua tahap dipasang ke ${formatModelName(probeStats.fastestModel)} (${probeStats.fastestMs} ms)`
                );
              }}
              onScanVisible={handleScanVisible}
              onScanRemaining={handleScanRemaining}
              onScanAll={handleScanAllModels}
              onStopScan={stopScan}
              onShowMore={() => setVisibleLimit((v) => v + 60)}
            />
          </section>
        </div>

        {/* Footer (Image 1) */}
        <div
          className={`flex items-center justify-between gap-2 border-t px-6 py-3 ${
            isDay ? "border-[#0f172a]/[0.08] bg-[#f8fafc]" : "border-white/[0.08] bg-[#080a0f]"
          }`}
        >
          <div className="flex items-center gap-2 font-mono text-xs">
            <span
              className={`h-2 w-2 rounded-full ${
                config.provider === "demo" || config.verified ? "bg-emerald-500" : "bg-amber-400"
              }`}
            />
            <span className={isDay ? "font-medium text-[#334155]" : "font-medium text-slate-300"}>
              {profile.label} · effort {config.reasoningEffort.toUpperCase()}
              {config.provider !== "demo"
                ? config.outputLimit
                  ? ` · batas ${config.outputLimit} tok`
                  : " · batas otomatis (4096/PRD)"
                : ""}
            </span>
          </div>
          <button
            type="button"
            onClick={closeAndCommit}
            className={`h-9 rounded-full px-5 text-xs font-semibold transition ${primaryBtnCls}`}
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
