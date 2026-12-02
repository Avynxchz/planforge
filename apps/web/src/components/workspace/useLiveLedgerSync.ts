"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { mergeDiskStatusesIntoTasks } from "@/lib/plan-engine/monitor-helpers";
import type { MonitorSnapshot } from "../hubs/MonitorHubView";
import type { ActivePlanRecord, NavSection, StudioTab } from "../types";

export interface LedgerSyncState {
  rev: number;
  projectDir: string;
  syncedAt?: string;
  syncing?: boolean;
}

export function useLiveLedgerSync({
  plan,
  planRef,
  nav,
  studioTab,
  setPlan,
  savePlanToDb,
  showToast
}: {
  plan: ActivePlanRecord;
  planRef: MutableRefObject<ActivePlanRecord>;
  nav: NavSection;
  studioTab: StudioTab;
  setPlan: Dispatch<SetStateAction<ActivePlanRecord>>;
  savePlanToDb: (next: ActivePlanRecord) => Promise<boolean | void>;
  showToast: (msg: string) => void;
}) {
  const [ledgerSync, setLedgerSync] = useState<LedgerSyncState | null>(null);
  const syncedLedgerDirRef = useRef<string>("");
  const abortRef = useRef<AbortController | null>(null);
  const savePlanRef = useRef(savePlanToDb);
  savePlanRef.current = savePlanToDb;

  const applyLedgerSnapshot = useCallback(
    (snapshot: MonitorSnapshot, opts?: { notify?: boolean; expectedPlanId?: string }) => {
      if (snapshot.source !== "worker-ledger" || !snapshot.tasks?.length) return;
      const current = planRef.current;
      // Guard against stale async responses after the user switched sessions
      if (opts?.expectedPlanId !== undefined && current.id !== opts.expectedPlanId) return;
      const currentDir = (current.connectMeta?.projectDir || "").trim().toLowerCase();
      const snapDir = (snapshot.projectDir || "").trim().toLowerCase();
      if (currentDir && snapDir && currentDir !== snapDir) return;

      setLedgerSync({
        rev: snapshot.rev || 0,
        projectDir: snapshot.projectDir || current.connectMeta?.projectDir || "",
        syncedAt: snapshot.checkedAt,
        syncing: false
      });
      if (!current.tasks?.tasks.length) return;

      const { updated, changedCount } = mergeDiskStatusesIntoTasks(current.tasks, snapshot.tasks);
      if (changedCount > 0) {
        const nextPlan: ActivePlanRecord = { ...current, tasks: updated };
        setPlan(nextPlan);
        void savePlanRef.current(nextPlan);
        if (opts?.notify) {
          showToast(`Sinkron dari ledger: ${changedCount} status task diperbarui (rev ${snapshot.rev}).`);
        }
      } else if (opts?.notify) {
        showToast(`Status task sudah sinkron dengan ledger (rev ${snapshot.rev}).`);
      }
    },
    [planRef, setPlan, showToast]
  );

  const syncPlanTasksFromDisk = useCallback(
    async (target?: ActivePlanRecord, opts?: { notify?: boolean }) => {
      const p = target || planRef.current;
      const expectedPlanId = p.id;
      const projectDir = p.connectMeta?.projectDir?.trim() || "";
      if (!projectDir || !p.tasks?.tasks.length) return;

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setLedgerSync((prev) => ({
        rev: prev?.projectDir === projectDir ? prev.rev : 0,
        projectDir,
        syncedAt: prev?.syncedAt,
        syncing: true
      }));
      try {
        const res = await fetch("/api/monitor/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            projectDir,
            fallbackTasks: p.tasks.tasks,
            forceProbe: Boolean(opts?.notify)
          })
        });
        const json = await res.json();
        if (ctrl.signal.aborted || planRef.current.id !== expectedPlanId) return;
        if (json.ok) {
          const snap = json as MonitorSnapshot;
          if (snap.source === "worker-ledger") {
            applyLedgerSnapshot(snap, { ...opts, expectedPlanId });
            return;
          }
          if (opts?.notify) {
            showToast("Belum ada file .planforge/state.json di folder proyek.");
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (opts?.notify) {
          showToast("Gagal membaca ledger proyek dari disk.");
        }
      } finally {
        if (abortRef.current === ctrl) {
          abortRef.current = null;
        }
        if (planRef.current.id === expectedPlanId) {
          setLedgerSync((prev) => (prev ? { ...prev, syncing: false } : null));
        }
      }
    },
    [applyLedgerSnapshot, planRef, showToast]
  );

  const connectedProjectDir = plan.connectMeta?.projectDir?.trim() || "";
  const hasPlanTasks = Boolean(plan.tasks?.tasks.length);

  useEffect(() => {
    if (!connectedProjectDir || !hasPlanTasks) {
      abortRef.current?.abort();
      syncedLedgerDirRef.current = "";
      setLedgerSync(null);
      return;
    }
    // Only poll local disk/worker ledger when user is actively viewing Studio -> Tasks
    // (MonitorHubView performs its own on-demand check when nav === "monitor").
    if (nav !== "studio" || studioTab !== "tasks") {
      abortRef.current?.abort();
      return;
    }
    const syncKey = `${plan.id}::${connectedProjectDir}`;
    syncedLedgerDirRef.current = syncKey;
    void syncPlanTasksFromDisk();
    return () => {
      abortRef.current?.abort();
    };
  }, [plan.id, connectedProjectDir, hasPlanTasks, nav, studioTab, syncPlanTasksFromDisk]);

  return { ledgerSync, applyLedgerSnapshot, syncPlanTasksFromDisk };
}
