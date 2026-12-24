import type { ActivePlanRecord, PrdDraftSnapshot } from "../types";
import { extendsPrdPrefix, PRD_SECTIONS, readPrdSection, validPrdParts } from "../../lib/plan-engine/prd-sections.ts";

export interface PrdCheckpoint extends PrdDraftSnapshot {
  invalidatedByContextChange?: boolean;
}

export function checkpointKey(plan: Pick<ActivePlanRecord, "id">) {
  return "pf:prd-parts:v1:" + plan.id;
}

function stableNormalize(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map((item) => stableNormalize(item));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = stableNormalize(v);
    }
    return out;
  }
  return value;
}

export function buildPrdCheckpointContext(plan: ActivePlanRecord): string {
  return JSON.stringify(
    stableNormalize({
      v: 2,
      idea: (plan.idea || "").trim(),
      audience: (plan.audience || "").trim(),
      constraints: (plan.constraints || "").trim(),
      brief: plan.brief ?? null,
      language: plan.language || "Bahasa Indonesia",
      starterId: plan.starterId || "",
      domainPack: plan.domainPack || "auto"
    })
  );
}

function legacyPrdCheckpointContext(plan: ActivePlanRecord): string {
  return JSON.stringify([
    plan.idea,
    plan.audience,
    plan.constraints,
    plan.brief,
    plan.language,
    plan.targetAgent,
    plan.starterId,
    plan.domainPack,
    plan.title
  ]);
}

function getStorageSafe(kind: "local" | "session"): Storage | null {
  try {
    const g = globalThis as unknown as { localStorage?: Storage; sessionStorage?: Storage };
    const store = kind === "local" ? g.localStorage : g.sessionStorage;
    if (store && typeof store.getItem === "function" && typeof store.setItem === "function") {
      return store;
    }
  } catch {
    // ignore inaccessible storage
  }
  return null;
}

function readStorageDraft(kind: "local" | "session", key: string): PrdDraftSnapshot | null {
  const store = getStorageSafe(kind);
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PrdDraftSnapshot>;
    if (!parsed || typeof parsed !== "object" || typeof parsed.context !== "string" || !Array.isArray(parsed.parts)) {
      return null;
    }
    return {
      context: parsed.context,
      parts: parsed.parts,
      ...(typeof parsed.raw === "string" ? { raw: parsed.raw } : {})
    };
  } catch {
    return null;
  }
}

export function savePrdCheckpoint(plan: Pick<ActivePlanRecord, "id">, draft: PrdDraftSnapshot): void {
  if (!plan.id) return;
  const key = checkpointKey(plan);
  const payload: PrdDraftSnapshot = {
    context: draft.context,
    parts: draft.parts,
    ...(typeof draft.raw === "string" ? { raw: draft.raw } : {})
  };
  const serialized = JSON.stringify(payload);
  for (const kind of ["session", "local"] as const) {
    const store = getStorageSafe(kind);
    if (!store) continue;
    try {
      store.setItem(key, serialized);
    } catch {
      // ignore quota / storage errors
    }
  }
}

export function clearPrdCheckpoint(plan: Pick<ActivePlanRecord, "id">): void {
  if (!plan.id) return;
  const key = checkpointKey(plan);
  for (const kind of ["session", "local"] as const) {
    const store = getStorageSafe(kind);
    if (!store) continue;
    try {
      store.removeItem?.(key);
    } catch {
      // ignore
    }
  }
}

export function clearAllPrdCheckpoints(): void {
  for (const kind of ["session", "local"] as const) {
    const store = getStorageSafe(kind);
    if (!store) continue;
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < (store.length || 0); i++) {
        const k = store.key?.(i);
        if (k && k.startsWith("pf:prd-parts:")) keysToRemove.push(k);
      }
      for (const k of keysToRemove) store.removeItem?.(k);
    } catch {
      // ignore
    }
  }
}

export function loadPrdCheckpoint(plan: ActivePlanRecord): PrdCheckpoint {
  const context = buildPrdCheckpointContext(plan);
  const legacyContext = legacyPrdCheckpointContext(plan);
  const key = checkpointKey(plan);

  const candidates: PrdDraftSnapshot[] = [];
  const fromSession = plan.id ? readStorageDraft("session", key) : null;
  const fromLocal = plan.id ? readStorageDraft("local", key) : null;
  const fromDb =
    plan.prdDraft && typeof plan.prdDraft.context === "string" && Array.isArray(plan.prdDraft.parts)
      ? plan.prdDraft
      : null;

  if (fromDb) candidates.push(fromDb);
  if (fromSession) candidates.push(fromSession);
  if (fromLocal) candidates.push(fromLocal);

  let committed: unknown[] = [];
  let conflict = false;
  let best: PrdDraftSnapshot | null = null;
  let sawMismatchedDraft = false;
  let migratedLegacy = false;

  for (const cand of candidates) {
    const matchesCurrent = cand.context === context;
    const matchesLegacy = cand.context === legacyContext;
    if (!matchesCurrent && !matchesLegacy) {
      if (cand.parts.length > 0 || cand.raw !== undefined) {
        sawMismatchedDraft = true;
      }
      continue;
    }
    const validParts = validPrdParts(cand.parts);
    if (cand === fromDb) committed = validParts;
    else if (!extendsPrdPrefix(committed, validParts)) {
      conflict = true;
      continue;
    }
    const normalized: PrdDraftSnapshot = {
      context,
      parts: validParts,
      ...(typeof cand.raw === "string" ? { raw: cand.raw } : {})
    };
    if (matchesLegacy && !matchesCurrent) migratedLegacy = true;
    if (
      !best ||
      normalized.parts.length > best.parts.length ||
      (normalized.parts.length === best.parts.length && normalized.raw !== undefined && best.raw === undefined)
    ) {
      best = normalized;
    }
  }

  if (best) {
    if (conflict || migratedLegacy || (fromDb && (!fromLocal || fromLocal.parts.length < best.parts.length))) {
      savePrdCheckpoint(plan, best);
    }
    return best;
  }

  return sawMismatchedDraft
    ? { context, parts: [], invalidatedByContextChange: true }
    : { context, parts: [] };
}

export async function generatePrdSections(
  plan: ActivePlanRecord,
  send: (parts: unknown[], context: string) => Promise<Response>,
  progress: (label: string) => void,
  onCheckpointChange?: (draft: PrdDraftSnapshot, revision?: string) => void
): Promise<Response> {
  const loaded = loadPrdCheckpoint(plan);
  const draft: PrdDraftSnapshot = {
    context: loaded.context,
    parts: [...loaded.parts],
    ...(typeof loaded.raw === "string" ? { raw: loaded.raw } : {})
  };
  for (let index = draft.parts.length; index < PRD_SECTIONS.length; index++) {
    progress(`PRD ${index + 1}/${PRD_SECTIONS.length} · ${PRD_SECTIONS[index].label}`);
    const response = await send(draft.parts, draft.context);
    if (!response.ok) {
      const error = await response.clone().json().catch(() => null);
      if (typeof error?.raw === "string") {
        draft.raw = error.raw;
        savePrdCheckpoint(plan, draft);
        onCheckpointChange?.({ ...draft, parts: [...draft.parts] });
      }
      return response;
    }
    const result = await response.json();
    draft.parts.push(readPrdSection(index, result.part));
    delete draft.raw;
    savePrdCheckpoint(plan, draft);
    onCheckpointChange?.({ context: draft.context, parts: [...draft.parts] }, result.revision);
  }
  progress("Menyimpan PRD lengkap");
  return send(draft.parts, draft.context);
}
