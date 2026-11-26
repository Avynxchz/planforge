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
  savePlanToDb: (next: ActivePlanRecord) => Promise<void>;
  showToast: (msg: string) => void;
}) {
  const [ledgerSync, setLedgerSync] = useState<LedgerSyncState | null>(null);
  const syncedLedgerDirRef = useRef<string>("");
  const savePlanRef = useRef(savePlanToDb);
  savePlanRef.current = savePlanToDb;

  const applyLedgerSnapshot = useCallback(
    (snapshot: MonitorSnapshot, opts?: { notify?: boolean }) => {
      if (snapshot.source !== "worker-ledger" || !snapshot.tasks?.length) return;
      const current = planRef.current;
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
      const projectDir = p.connectMeta?.projectDir?.trim() || "";
      if (!projectDir || !p.tasks?.tasks.length) return;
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
          body: JSON.stringify({
            projectDir,
            fallbackTasks: p.tasks.tasks,
            forceProbe: Boolean(opts?.notify)
          })
        });
        const json = await res.json();
        if (json.ok) {
          const snap = json as MonitorSnapshot;
          if (snap.source === "worker-ledger") {
            applyLedgerSnapshot(snap, opts);
            return;
          }
          if (opts?.notify) {
            showToast("Belum ada file .planforge/state.json di folder proyek.");
          }
        }
      } catch {
        if (opts?.notify) {
          showToast("Gagal membaca ledger proyek dari disk.");
        }
      } finally {
        setLedgerSync((prev) => (prev ? { ...prev, syncing: false } : null));
      }
    },
    [applyLedgerSnapshot, planRef, showToast]
  );

  const connectedProjectDir = plan.connectMeta?.projectDir?.trim() || "";
  const hasPlanTasks = Boolean(plan.tasks?.tasks.length);

  useEffect(() => {
    if (!connectedProjectDir || !hasPlanTasks) {
      syncedLedgerDirRef.current = "";
      setLedgerSync(null);
      return;
    }
    if ((nav === "studio" && studioTab === "tasks") || syncedLedgerDirRef.current !== connectedProjectDir) {
      syncedLedgerDirRef.current = connectedProjectDir;
      void syncPlanTasksFromDisk();
    }
  }, [plan.id, connectedProjectDir, hasPlanTasks, nav, studioTab, syncPlanTasksFromDisk]);

  return { ledgerSync, applyLedgerSnapshot, syncPlanTasksFromDisk };
}
