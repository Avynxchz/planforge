import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { generateId } from "../crypto.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import {
  applyRefinementWithCascade,
  buildDemoRefinement,
  buildRefinePrompt
} from "../plan-engine/refine.ts";

test("phase5 cascade sync: switching to localStorage purges SQL/API/DB tasks with 0 blockers", () => {
  const fnb = getDemoPlanV2("pos-fnb");
  assert.equal(fnb.prd?.storage_mode, "hybrid");
  assert.ok((fnb.prd?.data_schema.length || 0) >= 3);
  assert.ok((fnb.prd?.api_contracts.length || 0) >= 3);

  const patch = buildDemoRefinement(
    "Ubah jadi client-side saja pakai localStorage tanpa backend dan database",
    fnb
  );
  const res = applyRefinementWithCascade(fnb, patch, "monorepo-fnb");

  assert.equal(res.bundle.prd?.storage_mode, "local_storage");
  assert.equal(res.bundle.prd?.data_schema.length, 0);
  assert.equal(res.bundle.prd?.api_contracts.length, 0);
  assert.ok((res.bundle.prd?.local_storage_schema.length || 0) >= 1);
  assert.equal(res.effectiveStarterId, "");
  assert.ok(
    res.bundle.tasks?.tasks.every((t) => t.layer !== "api" && t.layer !== "data"),
    "All backend api/data tasks must be converted for client-side localStorage"
  );
  assert.equal(res.health.blockers.length, 0, JSON.stringify(res.health.blockers));
  assert.equal(res.health.ready, true);
  assert.ok(res.syncLog.length >= 3);
});

test("phase5 cascade sync: adding & removing features cascades across PRD, Roadmap, and Tasks", () => {
  const fnb = getDemoPlanV2("pos-fnb");
  const baseFeatCount = fnb.prd!.features.length;
  const baseTaskCount = fnb.tasks!.tasks.length;

  // Add a brand-new feature via chat
  const addPatch = buildDemoRefinement("Tambahkan fitur Export PDF Struk", fnb);
  const afterAdd = applyRefinementWithCascade(fnb, addPatch);

  assert.equal(afterAdd.bundle.prd?.features.length, baseFeatCount + 1);
  assert.ok(
    (afterAdd.bundle.tasks?.tasks.length || 0) >= baseTaskCount + 1,
    "Cascade must auto-create starter task for new feature"
  );
  assert.ok(
    afterAdd.bundle.roadmap?.milestones.some((m) =>
      m.feature_refs.some((fr) => /Export PDF Struk/i.test(fr))
    ),
    "Cascade must attach new feature to Roadmap milestone"
  );
  assert.equal(afterAdd.health.blockers.length, 0, JSON.stringify(afterAdd.health.blockers));

  // Now remove that feature via chat and ensure clean cascade cleanup
  const rmPatch = buildDemoRefinement("Hapus fitur Export PDF Struk", afterAdd.bundle);
  const afterRemove = applyRefinementWithCascade(afterAdd.bundle, rmPatch);

  assert.equal(afterRemove.bundle.prd?.features.length, baseFeatCount);
  assert.equal(
    afterRemove.bundle.roadmap?.milestones.some((m) =>
      m.feature_refs.some((fr) => /Export PDF Struk/i.test(fr))
    ),
    false
  );
  assert.equal(
    afterRemove.bundle.tasks?.tasks.some((t) => /Export PDF Struk/i.test(t.feature)),
    false
  );
  assert.equal(afterRemove.health.blockers.length, 0, JSON.stringify(afterRemove.health.blockers));

  // Refine prompt builder check
  const promptMsgs = buildRefinePrompt("Tambahkan dark mode", [], afterRemove.bundle, {});
  assert.equal(promptMsgs.length, 2);
  assert.ok(promptMsgs[1].content.includes("SNAPSHOT RENCANA AKTIF"));
});

test("phase5 db history: persists chat messages, saves revisions, and performs non-destructive rollback", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-v2-p5-"));
  const dbFile = path.join(tmpDir, "phase5.db");
  const prevUrl = process.env.PLANFORGE_DB_URL;
  process.env.PLANFORGE_DB_URL = `file:${dbFile.replace(/\\/g, "/")}`;
  delete (globalThis as Record<string, unknown>).__planforgeDb;

  try {
    const { getDb, getDbClient, schema } = await import("../db/index.ts");
    const {
      appendChatMessage,
      listPlanChatMessages,
      listPlanRevisions,
      restorePlanRevision,
      snapshotPlanRevision
    } = await import("../plan-history.ts");

    const db = await getDb();
    const now = new Date();
    const planId = generateId("pln");
    const guestId = generateId("guest");
    const fnb = getDemoPlanV2("pos-fnb");

    await db.insert(schema.plans).values({
      id: planId,
      userId: null,
      guestId,
      title: fnb.prd!.project_name,
      idea: "Kasir warung FnB",
      domainPack: "pos-fnb",
      starterId: "",
      prdJson: JSON.stringify(fnb.prd),
      roadmapJson: JSON.stringify(fnb.roadmap),
      tasksJson: JSON.stringify(fnb.tasks),
      createdAt: now,
      updatedAt: now
    });

    // Save initial snapshot (hybrid storage)
    const rev1Id = await snapshotPlanRevision(planId, "Sebelum ubah ke localStorage", {
      title: fnb.prd!.project_name,
      domainPack: "pos-fnb",
      starterId: "",
      brief: fnb.brief || null,
      prd: fnb.prd || null,
      roadmap: fnb.roadmap || null,
      tasks: fnb.tasks || null,
      health: null
    });

    // Simulate refinement stored in plans
    const switched = applyRefinementWithCascade(
      fnb,
      buildDemoRefinement("Ubah jadi localStorage tanpa backend", fnb)
    );
    await db
      .update(schema.plans)
      .set({
        prdJson: JSON.stringify(switched.bundle.prd),
        tasksJson: JSON.stringify(switched.bundle.tasks),
        healthJson: JSON.stringify(switched.health),
        updatedAt: new Date()
      })
      .where((await import("drizzle-orm")).eq(schema.plans.id, planId));

    await appendChatMessage(planId, "user", "Ubah jadi localStorage tanpa backend");
    await appendChatMessage(planId, "assistant", switched.reply, {
      appliedPatches: switched.appliedPatches,
      syncLog: switched.syncLog,
      changedStages: switched.changedStages,
      afterScore: switched.health.score,
      revisionId: rev1Id
    });

    const msgsBefore = await listPlanChatMessages(planId);
    assert.equal(msgsBefore.length, 2);
    assert.equal(msgsBefore[1].patchSummary?.afterScore, 100);

    // Unowned stranger guest cannot roll back someone else's session
    assert.equal(await restorePlanRevision(planId, rev1Id, null, generateId("guest")), null);

    // Non-destructive rollback back to rev1Id by owning guest
    const restored = await restorePlanRevision(planId, rev1Id, null, guestId);
    assert.ok(restored);
    assert.equal(restored.snapshot.prd?.storage_mode, "hybrid");
    // Must now have 2 revisions: original rev1 + automatic safety backup!
    assert.equal(restored.revisions.length, 2);
    assert.ok(restored.revisions.some((r) => r.note.startsWith("Backup sebelum pulihkan")));
    // Must append system restore audit message
    assert.equal(restored.messages.length, 3);
    assert.equal(restored.messages[2].role, "system");

    const client = await getDbClient();
    client.close();
    delete (globalThis as Record<string, unknown>).__planforgeDb;
  } finally {
    if (prevUrl === undefined) delete process.env.PLANFORGE_DB_URL;
    else process.env.PLANFORGE_DB_URL = prevUrl;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 80 });
    } catch {
      // ignore Windows SQLite lock
    }
  }
});
