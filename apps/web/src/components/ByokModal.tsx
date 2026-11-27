"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Radar,
  ScanSearch,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  X,
  XCircle,
  Zap
} from "lucide-react";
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
import type { PlanForgeTheme } from "@/lib/theme-context";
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

interface ProbeEntry {
  state: "pending" | "ok" | "err";
  latencyMs?: number;
  reason?: string;
}

const STAGES: Array<{ key: StageKey; label: string }> = [
  { key: "clarify", label: "Clarify" },
  { key: "prd", label: "PRD" },
  { key: "roadmap", label: "Roadmap" },
  { key: "tasks", label: "Tasks" },
  { key: "audit", label: "Repair" }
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

  // Local input drafts so typing NEVER triggers full WorkspaceShell re-renders on every keystroke!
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

  // Batched live scanner state (throttled updates for silky 60 FPS UI)
  const [probes, setProbes] = useState<Record<string, ProbeEntry>>({});
  const [scanning, setScanning] = useState(false);
  const [scanModeLabel, setScanModeLabel] = useState("Scan Prioritas");
  const [scanProgress, setScanProgress] = useState({ done: 0, total: 0, batch: 1, totalBatches: 1 });
  const [currentlyTesting, setCurrentlyTesting] = useState<string[]>([]);
  const [scanNotice, setScanNotice] = useState("");

  const probeAbortRef = useRef<AbortController | null>(null);
  const probeBufferRef = useRef<Record<string, ProbeEntry>>({});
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
    return () => {
      probeAbortRef.current?.abort();
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, []);

  // Reset pagination when filters change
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

  const allChatCount = useMemo(
    () => selectAllChatModels({ provider: config.provider, catalog }).length,
    [config.provider, catalog]
  );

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

  const activeModel = config.stageModels[activeStage] || "";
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

  const displayedModels = useMemo(
    () => matchedModels.slice(0, visibleLimit),
    [matchedModels, visibleLimit]
  );

  if (!open) return null;

  const profile = PROVIDERS[config.provider];
  const savedHint = config.savedKeyHints[config.provider] || "";
  const detectedKeyProvider = detectProviderFromKey(keyDraft);
  const hasProviderMismatch =
    Boolean(detectedKeyProvider) &&
    detectedKeyProvider !== config.provider &&
    config.provider !== "custom";

  function stopScan() {
    probeAbortRef.current?.abort();
    probeAbortRef.current = null;
    flushProbesNow();
    setScanning(false);
    setCurrentlyTesting([]);
    setProbes((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(next)) {
        if (v.state === "pending") delete next[k];
      }
      return next;
    });
  }

  function updateProvider(nextProvider: ProviderId, keepKey = false) {
    stopScan();
    const curated = CURATED_MODELS[nextProvider] || [];
    const defaultModel = curated[0]?.id || "";
    const existingDetected = detectProviderFromKey(keyDraft);
    const shouldClearKey =
      !keepKey && Boolean(existingDetected) && existingDetected !== nextProvider;
    const nextKey = shouldClearKey ? "" : keyDraft;
    const nextBase = PROVIDERS[nextProvider].baseUrl;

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
      stageModels: defaultModel
        ? {
            clarify: defaultModel,
            prd: defaultModel,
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
      ? { clarify: clean, prd: clean, roadmap: clean, tasks: clean, audit: clean }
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

    setScanning(true);
    setScanModeLabel(modeLabel);
    setScanNotice("");
    setCurrentlyTesting([]);
    setScanProgress({ done: 0, total: uniqueAll.length, batch: 1, totalBatches: batches.length });

    let completed = 0;
    let activeFound = 0;
    let fastestId = "";
    let fastestMs = Infinity;
    let fatalMsg = "";
    const failedSet = new Set<string>();
    const activeSet = new Set<string>();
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

                if (ev.ok) {
                  activeFound++;
                  activeSet.add(ev.model);
                  if ((ev.latencyMs ?? Infinity) < fastestMs) {
                    fastestMs = ev.latencyMs ?? Infinity;
                    fastestId = ev.model;
                  }
                } else {
                  failedSet.add(ev.model);
                }

                probeBufferRef.current[ev.model] = {
                  state: ev.ok ? "ok" : "err",
                  latencyMs: ev.latencyMs,
                  reason: ev.reason
                };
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
        // Gentle 250ms breather between batches so provider doesn't burst-429 during Scan Semua
        if (bIdx < batches.length - 1 && !ctrl.signal.aborted && !fatalMsg) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }

      flushProbesNow();
      setProbes((prev) => {
        const next = { ...prev };
        for (const m of uniqueAll) {
          if (next[m]?.state === "pending") delete next[m];
        }
        return next;
      });

      if (activeFound > 0 && fastestId) {
        const latest = configRef.current;
        const nextModels = { ...latest.stageModels };
        let repaired = false;
        for (const st of STAGES) {
          const curM = nextModels[st.key];
          if (!curM || (failedSet.has(curM) && !activeSet.has(curM))) {
            nextModels[st.key] = fastestId;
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
        setTestText(`Terverifikasi · ${activeFound} model aktif (tercepat ${fastestMs} ms)`);
        if (repaired) {
          onToast(`Model yang gagal otomatis diganti ke ${formatModelName(fastestId)} (aktif)`);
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
      setModelStatus(
        `${list.length} model ditemukan (${data.source === "live" ? "live API" : "kurasi"}) — memindai 16 model unggulan...`
      );

      let nextStageModels = configRef.current.stageModels;
      if (list.length > 0) {
        const liveSet = new Set(list.map((m) => m.id));
        const fallbackId = list[0].id;
        const reconciled = { ...configRef.current.stageModels };
        let changed = false;
        for (const st of STAGES) {
          const cur = reconciled[st.key];
          if (!cur || (data.source === "live" && list.length >= 5 && !liveSet.has(cur))) {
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
      setTestText(`Aktif · ${formatModelName(targetModel)} (${data.latencyMs} ms)`);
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
    const candidates = selectProbeCandidates({
      provider: config.provider,
      catalog: visiblePool.length ? visiblePool : catalog,
      assignedModels: q ? [] : Object.values(config.stageModels),
      limit: 16
    });
    if (!candidates.length) {
      onToast("Tidak ada model chat yang cocok untuk dipindai.");
      return;
    }
    void runMultiBatchProbe(candidates, q ? `Scan "${search.trim()}"` : "Scan Prioritas (16)");
  }

  function handleScanAllModels() {
    const pool = freeOnly ? catalog.filter((m) => m.free) : catalog;
    const allTargets = selectAllChatModels({
      provider: config.provider,
      catalog: pool,
      assignedModels: Object.values(config.stageModels)
    });
    if (!allTargets.length) {
      onToast("Katalog masih kosong — klik Hubungkan & Scan Model terlebih dahulu.");
      return;
    }
    void runMultiBatchProbe(
      allTargets,
      freeOnly ? `Scan Semua Gratis (${allTargets.length})` : `Scan Semua Model (${allTargets.length})`
    );
  }

  const scanPct =
    scanProgress.total > 0 ? Math.round((scanProgress.done / scanProgress.total) * 100) : 0;

  const inputCls = isDay
    ? "rounded-xl border border-[#0f172a]/[0.11] bg-white text-[#0f172a] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] disabled:opacity-50"
    : "rounded-xl border border-white/12 bg-[#080a0f] text-white placeholder-slate-500 outline-none focus:border-white/30 disabled:opacity-50";
  const primaryBtnCls = isDay
    ? "bg-[#0f172a] text-white hover:bg-[#1e293b]"
    : "bg-white text-[#090b10] hover:bg-slate-100";
  const secondaryBtnCls = isDay
    ? "border-[#0f172a]/[0.11] bg-white text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
    : "border-white/14 bg-white/[0.06] text-white hover:bg-white/12";

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        isDay ? "bg-[#0f172a]/35" : "bg-black/75"
      }`}
      onClick={() => {
        onChange({ ...configRef.current, apiKey: keyDraft, baseUrl: baseUrlDraft });
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="BYOK dan Model Studio"
        className={`flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[24px] border shadow-2xl ${
          isDay
            ? "border-[#0f172a]/[0.10] bg-white"
            : "border-white/12 bg-[#0c0e14]"
        }`}
        style={{ contain: "layout style" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`flex items-start justify-between gap-3 border-b px-6 py-4 ${
            isDay ? "border-[#0f172a]/[0.08]" : "border-white/[0.08]"
          }`}
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className={`font-display text-base font-bold tracking-[-0.015em] ${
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
            <p className={`mt-0.5 text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}>
              Scan cepat 16 model unggulan atau klik{" "}
              <strong className={isDay ? "text-[#0f172a]" : "text-white"}>Scan Semua</strong> untuk
              memindai seluruh katalog chat secara bertahap.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onChange({ ...configRef.current, apiKey: keyDraft, baseUrl: baseUrlDraft });
              onClose();
            }}
            aria-label="Tutup BYOK Studio"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#64748b] hover:text-[#0f172a]"
                : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Provider & Key Panel */}
          <section
            className={`rounded-2xl border p-4 ${
              isDay
                ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
                : "border-white/10 bg-white/[0.025]"
            }`}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span
                  className={`mb-1 block font-mono text-[10px] uppercase tracking-[0.08em] ${
                    isDay ? "text-[#475569]" : "text-slate-400"
                  }`}
                >
                  Provider AI
                </span>
                <select
                  value={config.provider}
                  onChange={(e) => updateProvider(e.target.value as ProviderId)}
                  className={`w-full px-3 py-2 text-sm ${inputCls}`}
                >
                  {Object.values(PROVIDERS).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span
                  className={`mb-1 block font-mono text-[10px] uppercase tracking-[0.08em] ${
                    isDay ? "text-[#475569]" : "text-slate-400"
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
                    syncDraftToParent(keyDraft, val, false);
                  }}
                  disabled={config.provider === "demo"}
                  className={`w-full px-3 py-2 font-mono text-xs ${inputCls}`}
                />
              </label>
            </div>

            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-[10px] uppercase tracking-[0.08em] ${
                    isDay ? "text-[#475569]" : "text-slate-400"
                  }`}
                >
                  API Key
                </span>
                {savedHint && (
                  <span
                    className={`font-mono text-[11px] ${
                      isDay ? "text-emerald-700" : "text-emerald-300"
                    }`}
                  >
                    Tersimpan di Vault: {savedHint}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <input
                    type={showKey ? "text" : "password"}
                    value={keyDraft}
                    disabled={!profile.needsKey}
                    onChange={(e) => {
                      const val = e.target.value;
                      setKeyDraft(val);
                      syncDraftToParent(val, baseUrlDraft, true);
                    }}
                    placeholder={
                      savedHint
                        ? `Tersimpan (${savedHint}) — isi hanya jika ingin ganti`
                        : profile.placeholder
                    }
                    className={`w-full py-2 pl-3 pr-9 font-mono text-xs ${inputCls}`}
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

                <button
                  type="button"
                  onClick={() => void handleLoadModels()}
                  disabled={loadingModels || config.provider === "demo"}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition disabled:opacity-50 ${primaryBtnCls}`}
                >
                  {loadingModels ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>Hubungkan &amp; Scan</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleTestModel()}
                  disabled={testingModel}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition disabled:opacity-50 ${secondaryBtnCls}`}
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
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-40 ${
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

            {hasProviderMismatch && detectedKeyProvider && (
              <div
                className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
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
                  , sedangkan dropdown masih di{" "}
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

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div
                className={`flex items-start gap-2 rounded-xl border px-3 py-2 font-mono text-[11.5px] leading-relaxed ${
                  modelState === "err"
                    ? isDay
                      ? "border-rose-200 bg-rose-50 text-rose-700"
                      : "border-rose-400/35 bg-rose-500/10 text-rose-200"
                    : modelState === "ok"
                      ? isDay
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                      : isDay
                        ? "border-[#0f172a]/[0.08] bg-white text-[#475569]"
                        : "border-white/10 bg-white/[0.03] text-slate-400"
                }`}
              >
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    modelState === "err"
                      ? "bg-rose-500"
                      : config.verified
                        ? "bg-emerald-500"
                        : "bg-amber-400"
                  }`}
                />
                <span className="break-words">{modelStatus}</span>
              </div>
              <div
                className={`flex items-start gap-2 rounded-xl border px-3 py-2 font-mono text-[11.5px] leading-relaxed ${
                  testState === "ok"
                    ? isDay
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
                    : testState === "err"
                      ? isDay
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-rose-400/35 bg-rose-400/10 text-rose-200"
                      : testState === "testing"
                        ? isDay
                          ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                          : "border-sky-400/35 bg-sky-500/10 text-sky-300"
                        : isDay
                          ? "border-[#0f172a]/[0.08] bg-white text-[#475569]"
                          : "border-white/10 bg-white/[0.03] text-slate-400"
                }`}
              >
                <span className="break-words">{testText}</span>
              </div>
            </div>
          </section>

          {/* Effort Bar + Split Stage Model Picker */}
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className={`text-sm font-semibold ${isDay ? "text-[#0f172a]" : "text-white"}`}>
                  Pemetaan model &amp; radar ketersediaan
                </h3>
                <p className={`text-xs ${isDay ? "text-[#64748b]" : "text-slate-400"}`}>
                  Model yang{" "}
                  <span className={isDay ? "font-semibold text-emerald-700" : "text-emerald-300"}>
                    Aktif
                  </span>{" "}
                  otomatis naik ke paling atas; yang{" "}
                  <span className={isDay ? "font-semibold text-rose-700" : "text-rose-300"}>
                    Tidak bisa
                  </span>{" "}
                  ditandai alasannya.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`font-mono text-[10px] uppercase tracking-wider ${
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
                      onClick={() => onChange({ ...configRef.current, reasoningEffort: ef })}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                        config.reasoningEffort === ef
                          ? isDay
                            ? "bg-[#0f172a] text-white"
                            : "bg-white text-[#090b10]"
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

            <div className="grid grid-cols-1 gap-4 md:grid-cols-[248px_minmax(0,1fr)]">
              {/* Left: 5 Stage Cards */}
              <div className="space-y-1.5">
                {STAGES.map((st) => {
                  const sel = st.key === activeStage;
                  const mid = config.stageModels[st.key] || "";
                  const p = mid ? probes[mid] : undefined;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setActiveStage(st.key)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                        sel
                          ? isDay
                            ? "border-[#2563eb] bg-blue-50/75"
                            : "border-emerald-400/45 bg-emerald-500/10"
                          : isDay
                            ? "border-[#0f172a]/[0.09] bg-[#f8fafc] hover:bg-white"
                            : "border-white/10 bg-white/[0.025] hover:border-white/20"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-mono text-[10px] uppercase tracking-wider ${
                              isDay ? "text-[#64748b]" : "text-slate-500"
                            }`}
                          >
                            {st.label}
                          </span>
                          {p?.state === "ok" && (
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                              title="Model aktif"
                            />
                          )}
                          {p?.state === "err" && (
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-rose-500"
                              title={p.reason || "Gagal"}
                            />
                          )}
                          {p?.state === "pending" && (
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" />
                          )}
                        </div>
                        <span
                          className={`block truncate text-xs font-semibold ${
                            isDay ? "text-[#0f172a]" : "text-white"
                          }`}
                        >
                          {config.provider === "demo"
                            ? "DEMO OFFLINE"
                            : mid
                              ? formatModelName(mid)
                              : "Belum dipilih"}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                          sel
                            ? isDay
                              ? "bg-[#0f172a] text-white"
                              : "bg-white text-[#090b10]"
                            : isDay
                              ? "bg-white text-[#475569]"
                              : "bg-white/[0.06] text-slate-400"
                        }`}
                      >
                        Pilih
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right: Sleek GPU Radar Scanner + Filter + Virtualized-lite Catalog */}
              <div className="flex min-w-0 flex-col gap-2">
                {config.provider !== "demo" && (
                  <div
                    className={`relative overflow-hidden rounded-2xl border p-3.5 transition ${
                      isDay
                        ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                        : "border-white/10 bg-white/[0.025]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3">
                        <div
                          className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
                            isDay
                              ? "border-[#0f172a]/[0.09] bg-white"
                              : "border-white/12 bg-[#080a0f]"
                          }`}
                        >
                          {scanning && (
                            <>
                              <span
                                className={`pf-pulse-ring pointer-events-none absolute inset-1 rounded-full border ${
                                  isDay ? "border-[#2563eb]" : "border-emerald-400"
                                }`}
                              />
                              <span
                                className="pf-radar-sweep pointer-events-none absolute inset-0 rounded-xl"
                                style={{
                                  background: isDay
                                    ? "conic-gradient(from 0deg, transparent 60%, rgba(37,99,235,0.45) 100%)"
                                    : "conic-gradient(from 0deg, transparent 60%, rgba(52,211,153,0.5) 100%)"
                                }}
                              />
                            </>
                          )}
                          <Radar
                            className={`relative z-10 h-4 w-4 ${
                              isDay ? "text-[#2563eb]" : "text-emerald-400"
                            }`}
                          />
                        </div>

                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <strong className={isDay ? "text-[#0f172a]" : "text-white"}>
                              {scanning ? scanModeLabel : "Radar Ketersediaan Model"}
                            </strong>
                            {scanning && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                                  isDay
                                    ? "bg-blue-50 text-[#1d4ed8]"
                                    : "bg-sky-500/15 text-sky-300"
                                }`}
                              >
                                {scanProgress.done}/{scanProgress.total} ({scanPct}%)
                                {scanProgress.totalBatches > 1
                                  ? ` · Batch ${scanProgress.batch}/${scanProgress.totalBatches}`
                                  : ""}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                            <span
                              className={`rounded-full border px-2 py-0.5 ${
                                isDay
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
                              }`}
                            >
                              Aktif: {probeStats.ok}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 ${
                                isDay
                                  ? "border-rose-200 bg-rose-50 text-rose-700"
                                  : "border-rose-400/25 bg-rose-500/10 text-rose-300"
                              }`}
                            >
                              Gagal: {probeStats.err}
                            </span>
                            {probeStats.fastestModel && (
                              <span className={isDay ? "text-[#64748b]" : "text-slate-400"}>
                                Tercepat:{" "}
                                <strong className={isDay ? "text-[#0f172a]" : "text-white"}>
                                  {probeStats.fastestMs} ms
                                </strong>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {probeStats.fastestModel && !scanning && (
                          <button
                            type="button"
                            onClick={() => {
                              assignModel(probeStats.fastestModel, true);
                              onToast(
                                `Semua tahap dipasang ke ${formatModelName(probeStats.fastestModel)} (${probeStats.fastestMs} ms)`
                              );
                            }}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                              isDay
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                : "border-emerald-400/30 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                            }`}
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>Pakai Tercepat</span>
                          </button>
                        )}

                        {scanning ? (
                          <button
                            type="button"
                            onClick={stopScan}
                            className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-500"
                          >
                            <Square className="h-3 w-3 fill-current" />
                            <span>Stop Scan</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={handleScanVisible}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition ${secondaryBtnCls}`}
                            >
                              <Radar className="h-3 w-3" />
                              <span>Scan Tampil</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleScanAllModels}
                              title="Pindai seluruh model chat di katalog secara bertahap (aman dari rate-limit)"
                              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${primaryBtnCls}`}
                            >
                              <ScanSearch className="h-3 w-3" />
                              <span>Scan Semua ({allChatCount})</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {scanning && (
                      <div className="mt-3 space-y-2">
                        <div
                          className={`relative h-1.5 w-full overflow-hidden rounded-full ${
                            isDay ? "bg-[#e2e8f0]" : "bg-white/10"
                          }`}
                        >
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-emerald-400 transition-[width] duration-300"
                            style={{ width: `${Math.max(4, scanPct)}%` }}
                          />
                          <div className="pf-shimmer-bar pointer-events-none absolute inset-y-0 left-0 w-1/3" />
                        </div>

                        {currentlyTesting.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`font-mono text-[10px] uppercase tracking-wider ${
                                isDay ? "text-[#64748b]" : "text-slate-400"
                              }`}
                            >
                              Sedang ping:
                            </span>
                            {currentlyTesting.map((m) => (
                              <span
                                key={m}
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                                  isDay
                                    ? "border-blue-200 bg-white text-[#0f172a]"
                                    : "border-white/12 bg-black/40 text-slate-200"
                                }`}
                              >
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                <span className="max-w-[140px] truncate">{formatModelName(m)}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {scanNotice && (
                      <p
                        className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                          isDay
                            ? "border-amber-200 bg-amber-50 text-amber-900"
                            : "border-amber-400/25 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        {scanNotice}
                      </p>
                    )}
                  </div>
                )}

                {/* Search + Status Filter Tabs + Free Checkbox */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[180px] flex-1">
                    <Search
                      className={`pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 ${
                        isDay ? "text-[#64748b]" : "text-slate-500"
                      }`}
                    />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={`Cari model untuk ${activeStage} (deepseek, qwen, claude, nemotron)...`}
                      className={`w-full py-2 pl-8 pr-3 text-xs ${inputCls}`}
                    />
                  </div>

                  <div
                    className={`inline-flex rounded-full border p-0.5 text-[11px] ${
                      isDay
                        ? "border-[#0f172a]/[0.09] bg-[#f1f5f9]"
                        : "border-white/10 bg-white/[0.04]"
                    }`}
                  >
                    {(
                      [
                        { id: "all", label: "Semua" },
                        { id: "active", label: `Aktif (${probeStats.ok})` },
                        { id: "failed", label: `Gagal (${probeStats.err})` }
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setStatusFilter(t.id)}
                        className={`rounded-full px-2.5 py-1 font-medium transition ${
                          statusFilter === t.id
                            ? isDay
                              ? "bg-[#0f172a] text-white"
                              : "bg-white text-[#090b10]"
                            : isDay
                              ? "text-[#475569] hover:text-[#0f172a]"
                              : "text-slate-400 hover:text-white"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <label
                    className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs ${
                      isDay
                        ? "border-[#0f172a]/[0.09] bg-[#f8fafc] text-[#334155]"
                        : "border-white/10 bg-white/[0.04] text-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={freeOnly}
                      style={{ colorScheme: isDay ? "light" : "dark" }}
                      onChange={(e) => setFreeOnly(e.target.checked)}
                      className={isDay ? "accent-[#2563eb]" : "accent-emerald-400"}
                    />
                    <span>Gratis</span>
                  </label>
                </div>

                {/* Lightweight Model List */}
                <div
                  className={`max-h-64 overflow-y-auto rounded-2xl border p-1.5 ${
                    isDay
                      ? "border-[#0f172a]/[0.09] bg-[#f8fafc]"
                      : "border-white/10 bg-[#080a0f]"
                  }`}
                  style={{ contain: "content" }}
                >
                  {displayedModels.length === 0 ? (
                    <p
                      className={`p-4 text-center font-mono text-xs ${
                        isDay ? "text-[#64748b]" : "text-slate-500"
                      }`}
                    >
                      {statusFilter === "active"
                        ? 'Belum ada model berstatus Aktif di filter ini. Klik "Hubungkan & Scan" atau "Scan Semua".'
                        : statusFilter === "failed"
                          ? "Tidak ada model gagal di filter ini."
                          : 'Tidak ada model cocok. Klik "Hubungkan & Scan" atau tempel ID manual di bawah.'}
                    </p>
                  ) : (
                    <>
                      {displayedModels.map((m) => {
                        const isCur = activeModel === m.id;
                        const probe = probes[m.id];
                        const isFailed = probe?.state === "err";
                        return (
                          <div
                            key={m.id}
                            onClick={(e) => assignModel(m.id, e.ctrlKey || e.metaKey)}
                            className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                              isCur
                                ? isDay
                                  ? "bg-blue-50 ring-1 ring-inset ring-blue-300"
                                  : "bg-emerald-500/12 ring-1 ring-inset ring-emerald-400/35"
                                : isFailed
                                  ? "opacity-70 hover:opacity-100"
                                  : isDay
                                    ? "hover:bg-white"
                                    : "hover:bg-white/[0.05]"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div
                                className={`flex flex-wrap items-center gap-1.5 text-xs font-semibold ${
                                  isDay ? "text-[#0f172a]" : "text-white"
                                }`}
                              >
                                <span className="truncate">{m.name}</span>
                                {m.free && (
                                  <span
                                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                      isDay
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-emerald-400/15 text-emerald-300"
                                    }`}
                                  >
                                    FREE
                                  </span>
                                )}
                                {m.contextLength && (
                                  <span
                                    className={`font-mono text-[10px] font-normal ${
                                      isDay ? "text-[#64748b]" : "text-slate-500"
                                    }`}
                                  >
                                    {Math.round(m.contextLength / 1000)}K
                                  </span>
                                )}
                              </div>
                              <span
                                className={`block truncate font-mono text-[10.5px] ${
                                  isDay ? "text-[#64748b]" : "text-slate-500"
                                }`}
                              >
                                {m.id}
                              </span>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {probe?.state === "ok" ? (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                                    isDay
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                      : "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                                  }`}
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>Aktif · {probe.latencyMs} ms</span>
                                </span>
                              ) : probe?.state === "err" ? (
                                <span
                                  title={probe.reason}
                                  className={`inline-flex max-w-[190px] items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                                    isDay
                                      ? "border-rose-200 bg-rose-50 text-rose-700"
                                      : "border-rose-400/30 bg-rose-500/12 text-rose-300"
                                  }`}
                                >
                                  <XCircle className="h-3 w-3 shrink-0" />
                                  <span className="truncate">{probe.reason || "Tidak bisa"}</span>
                                </span>
                              ) : probe?.state === "pending" ? (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                                    isDay
                                      ? "border-blue-200 bg-blue-50 text-[#1d4ed8]"
                                      : "border-sky-400/30 bg-sky-500/12 text-sky-300"
                                  }`}
                                >
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  <span>Cek...</span>
                                </span>
                              ) : (
                                <span
                                  className={`font-mono text-[10px] ${
                                    isDay ? "text-[#94a3b8]" : "text-slate-600"
                                  }`}
                                >
                                  Belum dicek
                                </span>
                              )}

                              {config.provider !== "demo" && (
                                <button
                                  type="button"
                                  title={`Tes cepat ${m.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleTestModel(m.id);
                                  }}
                                  className={`rounded-lg p-1 opacity-70 transition group-hover:opacity-100 ${
                                    isDay
                                      ? "text-[#475569] hover:bg-[#e2e8f0]/70 hover:text-[#0f172a]"
                                      : "text-slate-400 hover:bg-white/10 hover:text-white"
                                  }`}
                                >
                                  <Zap className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {matchedModels.length > displayedModels.length && (
                        <button
                          type="button"
                          onClick={() => setVisibleLimit((v) => v + 60)}
                          className={`mt-1.5 w-full rounded-xl border py-1.5 text-center font-mono text-[11px] ${secondaryBtnCls}`}
                        >
                          Tampilkan lebih banyak ({matchedModels.length - displayedModels.length}{" "}
                          tersisa)
                        </button>
                      )}
                    </>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <input
                    type="text"
                    value={manualModel}
                    onChange={(e) => setManualModel(e.target.value)}
                    placeholder="Atau tempel ID model manual, mis. nvidia/llama-3.3-nemotron-super-49b-v1"
                    className={`min-w-[200px] flex-1 px-3 py-1.5 font-mono text-xs ${inputCls}`}
                  />
                  <button
                    type="button"
                    onClick={() => assignModel(manualModel, false)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${secondaryBtnCls}`}
                  >
                    Pasang
                  </button>
                  <button
                    type="button"
                    onClick={() => assignModel(manualModel || activeModel, true)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${secondaryBtnCls}`}
                  >
                    Semua tahap
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div
          className={`flex items-center justify-between gap-2 border-t px-6 py-3 ${
            isDay
              ? "border-[#0f172a]/[0.08] bg-[#f8fafc]"
              : "border-white/[0.08] bg-[#080a0f]"
          }`}
        >
          <span
            className={`font-mono text-xs ${isDay ? "text-[#475569]" : "text-slate-400"}`}
          >
            {profile.label} · effort {config.reasoningEffort.toUpperCase()}
          </span>
          <button
            type="button"
            onClick={() => {
              onChange({ ...configRef.current, apiKey: keyDraft, baseUrl: baseUrlDraft });
              onClose();
            }}
            className={`rounded-full px-5 py-1.5 text-xs font-semibold transition ${primaryBtnCls}`}
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
