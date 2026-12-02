import type { ActivePlanRecord } from "../types";
import { PRD_SECTIONS, readPrdPrefix, readPrdSection } from "../../lib/plan-engine/prd-sections.ts";

export interface PrdCheckpoint {
  context: string;
  parts: unknown[];
  raw?: string;
}

export function checkpointKey(plan: ActivePlanRecord) {
  return "pf:prd-parts:v1:" + plan.id;
}

export function loadPrdCheckpoint(plan: ActivePlanRecord): PrdCheckpoint {
  const context = JSON.stringify([plan.idea, plan.audience, plan.constraints, plan.brief, plan.language,
    plan.targetAgent, plan.starterId, plan.domainPack, plan.title]);
  const stored = sessionStorage.getItem(checkpointKey(plan));
  if (stored) {
    const draft: PrdCheckpoint = JSON.parse(stored);
    if (draft.context === context) {
      readPrdPrefix(draft.parts);
      return draft;
    }
  }
  return { context, parts: [] };
}

export async function generatePrdSections(
  plan: ActivePlanRecord,
  send: (parts: unknown[]) => Promise<Response>,
  progress: (label: string) => void
): Promise<Response> {
  const key = checkpointKey(plan);
  const draft = loadPrdCheckpoint(plan);
  for (let index = draft.parts.length; index < PRD_SECTIONS.length; index++) {
    progress(`PRD ${index + 1}/${PRD_SECTIONS.length} · ${PRD_SECTIONS[index].label}`);
    const response = await send(draft.parts);
    if (!response.ok) {
      const error = await response.clone().json().catch(() => null);
      if (typeof error?.raw === "string") {
        draft.raw = error.raw;
        sessionStorage.setItem(key, JSON.stringify(draft));
      }
      return response;
    }
    const result = await response.json();
    draft.parts.push(readPrdSection(index, result.part));
    delete draft.raw;
    sessionStorage.setItem(key, JSON.stringify(draft));
  }
  progress("Menyimpan PRD lengkap");
  return send(draft.parts);
}
