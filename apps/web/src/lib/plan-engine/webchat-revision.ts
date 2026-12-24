import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { normalizeRawBehavior } from "./worker-contract.ts";
import { evaluatePlanHealthV2 } from "./health.ts";
import { normId, normalizePlanV2, parsePlanBundle } from "./normalize.ts";
import { applyRefinementWithCascade, findRefineTarget, RefinePatchResponseSchema } from "./refine.ts";
import {
  BlueprintSopSchema, BriefDocSchema, PrdDocSchema, RoadmapDocSchema, TaskItemSchema, TaskBehaviorSchema,
  type PlanBundle, type StarterBlueprintId
} from "./schema.ts";

const nonempty = (doc: object) => Object.keys(doc).length > 0;
const documents = z.object({
  brief: BriefDocSchema.partial().refine(nonempty).optional(),
  prd: PrdDocSchema.partial().extend({
    problem: PrdDocSchema.shape.problem.removeDefault().partial().refine(nonempty).optional(),
    blueprint_sop: BlueprintSopSchema.partial().refine(nonempty).optional()
  }).refine(nonempty).optional(),
  roadmap: RoadmapDocSchema.partial().refine(nonempty).optional(),
  tasks: z.preprocess(value => Array.isArray(value) ? { tasks: value } : value,
    z.object({
      tasks: z.array(TaskItemSchema.extend({
        // Inspect the raw assertion before Zod can discard an unsupported comparator.
        behavior: z.preprocess(normalizeRawBehavior, TaskBehaviorSchema.optional())
      }))
    })).optional()
});

// Reserve explicit IDs first. A position in a shortened list is not a free feature ID.
function assignFeatureIds(features: { id?: unknown }[], existing: string[] = []) {
  const used = new Set(existing.map(id => normId(id, "F")));
  for (const feature of features) {
    if (feature.id != null && typeof feature.id !== "string") return false;
    const id = normId(feature.id, "F");
    if (!id) continue;
    if (used.has(id)) return false;
    used.add(id);
  }
  let i = 1;
  for (const feature of features) {
    if (normId(feature.id, "F")) continue;
    let id;
    do { id = "F-" + String(i++).padStart(3, "0"); } while (used.has(id));
    feature.id = id;
  }
  return true;
}

// Older prompts used op/payload. Translate supplied edits only, never infer missing content.
function adaptLegacyPatches(raw: Record<string, unknown>, base: PlanBundle) {
  if (!Array.isArray(raw.patches) || !raw.patches.some(p => p?.op)) return raw;
  const meta = { ...(raw.prd_meta_updates as Record<string, unknown>) };
  const patches = [];
  for (const patch of raw.patches) {
    if (!patch?.op) {
      patches.push(patch);
      continue;
    }
    const { op, payload } = patch;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    if (op === "switch_storage") {
      if (!payload.storage_mode && !payload.mode) return null;
      meta.storage_mode = payload.storage_mode ?? payload.mode;
    } else if (raw.patches.length === 1 && !raw.prd_meta_updates && op === "regenerate_tasks" && payload.tasks?.length) {
      return { tasks: payload.tasks };
    } else if (raw.patches.length === 1 && !raw.prd_meta_updates && op === "set_tech_stack" && payload.tech_stack?.length) {
      return { prd: { tech_stack: payload.tech_stack } };
    } else if (op === "set_tech_stack" && payload.layer && payload.decision) {
      const action = findRefineTarget(base.prd?.tech_stack ?? [], payload.layer) < 0 ? "add" : "update";
      patches.push({ document: "prd", collection: "tech_stack", action, target_id: payload.layer, object: payload });
    } else if (["add_feature", "update_feature", "remove_feature"].includes(op)) {
      const object = payload.feature ?? payload.changes ?? payload;
      const target_id = payload.target_id ?? payload.feature_id ?? payload.id ?? object.id;
      if (op === "add_feature" ? !object.name : !target_id) return null;
      patches.push({ document: "prd", collection: "features", action: op.split("_")[0], target_id, object });
    } else return null;
  }
  return { ...raw, patches, prd_meta_updates: nonempty(meta) ? meta : raw.prd_meta_updates };
}

export function applyWebChatRevision(base: PlanBundle, raw: unknown, starterId: StarterBlueprintId) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const hasDocs = ["brief", "prd", "roadmap", "tasks"].some(key => Object.hasOwn(raw, key));
  const hasPatch = "patches" in raw || "prd_meta_updates" in raw;
  // The refinement schema supplies defaults for every key. Decide the format before parsing.
  if (hasDocs === hasPatch) return null;
  const input = hasPatch ? adaptLegacyPatches(raw, base) : raw;
  if (!input) return null;
  if ("patches" in input || "prd_meta_updates" in input) {
    const parsed = RefinePatchResponseSchema.safeParse(input);
    if (!parsed.success) return null;
    const additions = [];
    for (const patch of parsed.data.patches) {
      const doc = base[patch.document] as Record<string, unknown> | undefined;
      const collection = doc?.[patch.collection];
      if (!Array.isArray(collection)) return null;
      if (patch.action !== "add" && findRefineTarget(collection, patch.target_id) < 0) return null;
      if (patch.action !== "remove" && (!patch.object || !nonempty(patch.object))) return null;
      if (patch.action === "add" && patch.collection === "features") {
        if (typeof patch.object?.name !== "string" || !patch.object.name.trim()) return null;
        additions.push(patch.object);
      }
    }
    if (!assignFeatureIds(additions, base.prd?.features.map(f => f.id))) return null;
    const result = applyRefinementWithCascade(base, parsed.data, starterId, true);
    if (!result?.appliedPatches || !assignFeatureIds(result.bundle.prd?.features ?? [])) return null;
    return isDeepStrictEqual(result.bundle, normalizePlanV2(base).bundle) ? null : result;
  }

  const parsed = documents.safeParse(input);
  if (!parsed.success) return null;
  const docs = parsed.data;
  if (!docs.prd && !docs.roadmap && !docs.tasks) return null;
  if (docs.prd?.features && !assignFeatureIds(docs.prd.features)) return null;
  const updates = {
    brief: docs.brief && { ...base.brief, ...docs.brief },
    prd: docs.prd && {
      ...base.prd, ...docs.prd,
      ...(docs.prd.problem ? { problem: { ...base.prd?.problem, ...docs.prd.problem } } : {}),
      ...(docs.prd.blueprint_sop ? { blueprint_sop: { ...base.prd?.blueprint_sop, ...docs.prd.blueprint_sop } } : {})
    },
    roadmap: docs.roadmap && { ...base.roadmap, ...docs.roadmap },
    tasks: docs.tasks
  };
  const bundle = parsePlanBundle(updates, base);
  const changedStages = (Object.keys(updates) as (keyof PlanBundle)[]).filter(
    key => updates[key] && !isDeepStrictEqual(updates[key], base[key]) && !isDeepStrictEqual(bundle[key], base[key])
  );
  if (!changedStages.length) return null;
  return {
    bundle, health: evaluatePlanHealthV2(bundle, starterId), effectiveStarterId: starterId,
    reply: "Revisi rencana dari Web Chat berhasil diterapkan.",
    appliedPatches: changedStages.length, changedStages: [...changedStages, "health"],
    syncLog: ["Menerapkan pembaruan dokumen penuh dari Web Chat"]
  };
}
