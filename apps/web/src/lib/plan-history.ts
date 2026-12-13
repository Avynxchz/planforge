import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { generateId } from "./crypto.ts";
import { getDb, schema } from "./db/index.ts";
import { extendsPrdPrefix, validPrdParts } from "./plan-engine/prd-sections.ts";
import type { BriefDoc, HealthReport, PrdDoc, RoadmapDoc, TasksDoc } from "./plan-engine/schema.ts";

export interface RevisionSnapshot {
  title: string;
  domainPack: string;
  starterId: string;
  brief: BriefDoc | null;
  prd: PrdDoc | null;
  roadmap: RoadmapDoc | null;
  tasks: TasksDoc | null;
  health: HealthReport | null;
}

export interface RevisionSummary {
  id: string;
  note: string;
  createdAt: string;
  featuresCount: number;
  tasksCount: number;
  storageMode: string;
  score: number | null;
}

export interface ChatPatchSummary {
  appliedPatches: number;
  syncLog: string[];
  changedStages: string[];
  beforeScore?: number;
  afterScore?: number;
  revisionId?: string | null;
}

export interface ChatMessageRecord {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  patchSummary: ChatPatchSummary | null;
  createdAt: string;
}

function safeJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function buildPlanOwnerFilter(userId: string | null, guestId?: string | null) {
  if (userId) return eq(schema.plans.userId, userId);
  if (guestId) return and(isNull(schema.plans.userId), eq(schema.plans.guestId, guestId));
  return null;
}

type PrdState = { prdJson: string | null; prdDraftJson: string | null };
type Draft = { context: string; parts: unknown[] };

// Compare against the state read before generation, not a timestamp or a post-response read.
export function unchangedPrdState(row: PrdState) {
  const { prdJson, prdDraftJson } = schema.plans;
  return and(
    row.prdJson === null ? isNull(prdJson) : eq(prdJson, row.prdJson),
    row.prdDraftJson === null ? isNull(prdDraftJson) : eq(prdDraftJson, row.prdDraftJson)
  );
}

export function extendsPrdDraft(row: PrdState, next: Draft) {
  const saved = safeJson<Draft>(row.prdDraftJson);
  if (saved?.context !== next.context || !Array.isArray(saved.parts)) return true;
  return extendsPrdPrefix(validPrdParts(saved.parts), validPrdParts(next.parts));
}

export async function verifyOwnedPlan(planId: string, userId: string | null, guestId?: string | null) {
  const ownerFilter = buildPlanOwnerFilter(userId, guestId);
  if (!ownerFilter) return null;
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.plans)
    .where(and(eq(schema.plans.id, planId), ownerFilter))
    .limit(1);
  return rows[0] || null;
}

export async function snapshotPlanRevision(
  planId: string,
  note: string,
  snapshot: RevisionSnapshot
): Promise<string> {
  const db = await getDb();
  const id = generateId("rev");
  const now = new Date();
  await db.insert(schema.planRevisions).values({
    id,
    planId,
    note: note.slice(0, 180),
    snapshotJson: JSON.stringify(snapshot),
    createdAt: now
  });

  // Prune old revisions beyond latest 30
  const all = await db
    .select({ id: schema.planRevisions.id })
    .from(schema.planRevisions)
    .where(eq(schema.planRevisions.planId, planId))
    .orderBy(desc(schema.planRevisions.createdAt));

  if (all.length > 30) {
    for (const stale of all.slice(30)) {
      await db.delete(schema.planRevisions).where(eq(schema.planRevisions.id, stale.id));
    }
  }
  return id;
}

export async function listPlanRevisions(planId: string): Promise<RevisionSummary[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.planRevisions)
    .where(eq(schema.planRevisions.planId, planId))
    .orderBy(desc(schema.planRevisions.createdAt))
    .limit(30);

  return rows.map((r) => {
    const snap = safeJson<RevisionSnapshot>(r.snapshotJson);
    return {
      id: r.id,
      note: r.note || "Snapshot revisi",
      createdAt: r.createdAt.toISOString(),
      featuresCount: snap?.prd?.features?.length || 0,
      tasksCount: snap?.tasks?.tasks?.length || 0,
      storageMode: snap?.prd?.storage_mode || "-",
      score: snap?.health?.score ?? null
    };
  });
}

export async function listPlanChatMessages(planId: string): Promise<ChatMessageRecord[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.chatMessages)
    .where(eq(schema.chatMessages.planId, planId))
    .orderBy(asc(schema.chatMessages.createdAt))
    .limit(100);

  return rows.map((r) => ({
    id: r.id,
    role: (r.role === "user" || r.role === "system" ? r.role : "assistant") as
      | "user"
      | "assistant"
      | "system",
    content: r.content,
    patchSummary: safeJson<ChatPatchSummary>(r.patchSummary),
    createdAt: r.createdAt.toISOString()
  }));
}

export async function appendChatMessage(
  planId: string,
  role: "user" | "assistant" | "system",
  content: string,
  patchSummary?: ChatPatchSummary | null
): Promise<ChatMessageRecord> {
  const db = await getDb();
  const id = generateId("msg");
  const now = new Date();
  await db.insert(schema.chatMessages).values({
    id,
    planId,
    role,
    content,
    patchSummary: patchSummary ? JSON.stringify(patchSummary) : null,
    createdAt: now
  });
  return {
    id,
    role,
    content,
    patchSummary: patchSummary || null,
    createdAt: now.toISOString()
  };
}

export async function restorePlanRevision(
  planId: string,
  revisionId: string,
  userId: string | null,
  guestId?: string | null
): Promise<{
  snapshot: RevisionSnapshot;
  revisions: RevisionSummary[];
  messages: ChatMessageRecord[];
} | null> {
  const planRow = await verifyOwnedPlan(planId, userId, guestId);
  if (!planRow) return null;

  const db = await getDb();
  const revRows = await db
    .select()
    .from(schema.planRevisions)
    .where(and(eq(schema.planRevisions.id, revisionId), eq(schema.planRevisions.planId, planId)))
    .limit(1);
  const rev = revRows[0];
  if (!rev) return null;

  const targetSnap = safeJson<RevisionSnapshot>(rev.snapshotJson);
  if (!targetSnap) return null;

  // Save a non-destructive safety backup before restoring
  const currentSnap: RevisionSnapshot = {
    title: planRow.title,
    domainPack: planRow.domainPack,
    starterId: planRow.starterId,
    brief: safeJson<BriefDoc>(planRow.briefJson),
    prd: safeJson<PrdDoc>(planRow.prdJson),
    roadmap: safeJson<RoadmapDoc>(planRow.roadmapJson),
    tasks: safeJson<TasksDoc>(planRow.tasksJson),
    health: safeJson<HealthReport>(planRow.healthJson)
  };
  await snapshotPlanRevision(planId, `Backup sebelum pulihkan: ${rev.note.slice(0, 48)}`, currentSnap);

  await db
    .update(schema.plans)
    .set({
      title: targetSnap.title || planRow.title,
      domainPack: targetSnap.domainPack || planRow.domainPack,
      starterId: targetSnap.starterId ?? planRow.starterId,
      briefJson: targetSnap.brief ? JSON.stringify(targetSnap.brief) : null,
      prdJson: targetSnap.prd ? JSON.stringify(targetSnap.prd) : null,
      roadmapJson: targetSnap.roadmap ? JSON.stringify(targetSnap.roadmap) : null,
      tasksJson: targetSnap.tasks ? JSON.stringify(targetSnap.tasks) : null,
      healthJson: targetSnap.health ? JSON.stringify(targetSnap.health) : null,
      updatedAt: new Date()
    })
    .where(eq(schema.plans.id, planId));

  await appendChatMessage(
    planId,
    "system",
    `Rencana dipulihkan ke revisi "${rev.note}". Backup keadaan sebelumnya otomatis tersimpan di Riwayat Revisi.`,
    {
      appliedPatches: 0,
      syncLog: [`Rollback aman ke snapshot ${revisionId}`],
      changedStages: ["prd", "roadmap", "tasks", "health"]
    }
  );

  const [revisions, messages] = await Promise.all([
    listPlanRevisions(planId),
    listPlanChatMessages(planId)
  ]);

  return { snapshot: targetSnap, revisions, messages };
}

export async function seedInitialPlanHistoryAndSnapshot(opts: {
  planId: string;
  sourceLabel: string;
  userPromptSummary: string;
  assistantSummary: string;
  changedStages?: string[];
  syncLog?: string[];
  snapshotNote: string;
  snapshot: RevisionSnapshot;
}): Promise<{
  messages: ChatMessageRecord[];
  revisions: RevisionSummary[];
}> {
  const existingRevs = await listPlanRevisions(opts.planId);
  const existingMsgs = await listPlanChatMessages(opts.planId);

  let revisionId: string | null = existingRevs[0]?.id || null;
  if (existingRevs.length === 0 || opts.sourceLabel) {
    revisionId = await snapshotPlanRevision(opts.planId, opts.snapshotNote, opts.snapshot);
  }

  if (existingMsgs.length === 0 || /^webchat|^json|^folder/i.test(opts.sourceLabel)) {
    await appendChatMessage(opts.planId, "user", opts.userPromptSummary);
    await appendChatMessage(opts.planId, "assistant", opts.assistantSummary, {
      appliedPatches: 0,
      syncLog: opts.syncLog || [],
      changedStages: opts.changedStages || ["brief", "prd", "roadmap", "tasks", "health"],
      afterScore: opts.snapshot.health?.score ?? undefined,
      revisionId
    });
  }

  const [messages, revisions] = await Promise.all([
    listPlanChatMessages(opts.planId),
    listPlanRevisions(opts.planId)
  ]);
  return { messages, revisions };
}

