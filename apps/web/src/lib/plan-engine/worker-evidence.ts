import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import type { PlanBundle } from "./schema.ts";
import type { LedgerTaskEntry, WorkerHistoryEntry, WorkerStateDisk } from "./monitor-helpers.ts";

// These functions are also embedded in the standalone Supervisor. Pass dependencies
// explicitly so the production bundler cannot introduce references to its modules.
export function withProjectWriter<T>(root: string, io: typeof fs, nonce: string, write: () => T): T {
  const dir = root + "/.planforge";
  io.mkdirSync(dir, { recursive: true });
  if (io.lstatSync(dir).isSymbolicLink()) throw Error("Folder kontrol tidak aman");
  // Publish a unique intent BEFORE checking peers. Of two overlapping writers,
  // at least the later one sees the other. Never unlink a shared lock or steal
  // a live owner's lock on timeout. Process death releases the exclusion.
  const own = ".writer-" + process.pid + "-" + nonce;
  const marker = dir + "/" + own;
  const deadline = Date.now() + 10000;
  do {
    io.writeFileSync(marker, "", { flag: "wx" });
    try {
      const busy = io.readdirSync(dir).some(name => {
        const match = /^\.writer-(\d+)-[0-9a-f-]+$/.exec(name);
        if (!match || name === own) return false;
        try { process.kill(Number(match[1]), 0); return true; }
        catch (err) { return (err as NodeJS.ErrnoException).code !== "ESRCH"; }
      });
      if (!busy) return write();
    } finally { io.unlinkSync(marker); }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15 + Math.random() * 50);
  } while (Date.now() < deadline);
  throw Error("Ledger sedang ditulis. Coba lagi.");
}

export function projectWrite<T>(root: string, write: () => T) {
  return withProjectWriter(root, fs, randomUUID(), write);
}

export interface TaskGateTierInput {
  id: string;
  layer?: string;
  milestone_ref?: string;
}

/**
 * Two-Tier Hard Gates policy:
 * - Full hard checks (including heavy `npm run build` / `output: "standalone"`):
 *   run on T-001 / scaffold, deploy layer, milestone-end tasks, the final task, or GILIRAN.
 * - Fast hard checks (`tsc --noEmit` + `npm test`, skipping redundant `npm run build`):
 *   run on intermediate tasks to avoid 90-150s build bottlenecks on every single step.
 */
export function shouldRunFullHardGates(params: {
  taskId: string;
  isGiliran?: boolean;
  index?: number;
  tasks: TaskGateTierInput[];
  twoTierEnabled?: boolean;
}): boolean {
  if (params.twoTierEnabled === false) return true;
  if (params.isGiliran || /^GILIRAN-/i.test(params.taskId)) return true;

  const list = params.tasks || [];
  const idx = params.index ?? list.findIndex((t) => String(t.id || "").toUpperCase() === params.taskId.toUpperCase());
  if (idx <= 0) return true; // T-001 / scaffold or unknown task -> full
  if (idx === list.length - 1) return true; // final task -> full

  const current = list[idx];
  const layer = String(current.layer || "").toLowerCase();
  if (layer === "scaffold" || layer === "deploy" || layer === "build") return true;

  // Milestone boundary -> full build check
  const next = list[idx + 1];
  if (current.milestone_ref && next?.milestone_ref && current.milestone_ref !== next.milestone_ref) {
    return true;
  }

  return false;
}

interface Policy {
  hard?: Array<{ id: string; enabled?: boolean; blocking?: boolean; cmd?: string; metrics?: unknown; autoOff?: boolean }>;
  reviews?: Array<{ id: string; tier?: string; enabled?: boolean; prompt?: string; independent?: boolean }>;
  limits?: { twoTierHardGates?: boolean; dedupeCommands?: boolean };
}

export function reconcileEvidence(
  root: string, plan: PlanBundle, state: WorkerStateDisk, policy: Policy,
  io: typeof fs, digest: (value: string | Buffer) => string, tier: typeof shouldRunFullHardGates
) {
  const stable = (value: unknown): unknown => Array.isArray(value) ? value.map(stable) :
    value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, stable(item)])) : value;
  const hash = (value: unknown) => digest(JSON.stringify(stable(value)));
  const tasks = plan.tasks?.tasks ?? [];
  const entries = state.tasks ??= {};
  const ids = new Set(tasks.map(t => t.id));
  if (ids.size !== tasks.length || tasks.some(t => typeof t.id !== "string" || !t.id || t.id in Object.prototype)) {
    throw Error("ID task tidak valid atau duplikat");
  }

  let scripts: Record<string, string> = {};
  try { scripts = JSON.parse(io.readFileSync(root + "/package.json", "utf8")).scripts || {}; } catch { /* no npm scripts */ }
  // Legacy projects without hard[] inherit the core's default npm gates.
  const defaults = ["build", "test", "lint"].filter(id => Object.hasOwn(scripts, id)).map(id =>
    ({ id, cmd: id === "test" ? "npm test" : "npm run " + id, enabled: true, blocking: id !== "lint" }));
  const rules: NonNullable<Policy["hard"]> = policy.hard ?? defaults;
  function scriptFor(cmd: string) {
    const shell = cmd.replace(/^\s*(shell|bash|perintah|command|cmd)\s*:?\s*/i, "");
    const words = /^\s*(?:npm|yarn|pnpm|bun)\b([\s\S]*)$/.exec(shell)?.[1];
    const name = words?.trim().split(/\s+/).find(w => !w.startsWith("-") && w !== "run");
    return name ? ["pre" + name, name, "post" + name].map(k => Object.hasOwn(scripts, k) ? scripts[k] : null) : null;
  }
  const hard = rules.filter(h => h && (h.enabled || h.autoOff)).map(h => {
    const tsc = h.id === "tsc" && io.existsSync(root + "/tsconfig.json") &&
      io.existsSync(root + "/node_modules/.bin/" + (process.platform === "win32" ? "tsc.cmd" : "tsc"));
    return { id: h.id, cmd: h.cmd, enabled: !!h.enabled, autoOff: !!h.autoOff,
      blocking: h.blocking !== false, metrics: h.metrics, tsc, script: scriptFor(h.cmd || "") };
  });
  // The core supplies these full steps when reviews is absent. Keep the app
  // projection and generated runner on the same legacy policy identity.
  const full = policy.reviews?.filter(r => r.enabled && r.tier === "full") ??
    ["audit", "fixbug", "refactor", "perf"].map(id => ({ id, inherited: true }));
  const steps = full.map(r => r.id);
  const dedupe = policy.limits?.dedupeCommands !== false;
  const hardContract = hash([hard, dedupe]);
  const reviewPolicy = hash(["review-v2", full, hardContract]);
  const prd = plan.prd;
  const shared = hash([prd?.non_functional, prd?.data_schema, prd?.local_storage_schema, prd?.api_contracts,
    prd?.architecture_summary, prd?.storage_mode, prd?.tech_stack, prd?.blueprint_sop]);
  const contracts = new Map<string, string>();
  const fullTiers = new Set<string>();
  tasks.forEach((task, i) => {
    const { priority, status, size, agent_hint, ...spec } = task;
    const fullTier = tier({ taskId: task.id, index: i, tasks, twoTierEnabled: policy.limits?.twoTierHardGates });
    if (fullTier) fullTiers.add(task.id);
    const commands = String(task.verification || "").split(/[\r\n]+/).concat(task.behavior?.server?.cmd || "");
    const milestone = plan.roadmap?.milestones?.find(m => m.id === task.milestone_ref);
    const refs = task.requirement_refs?.length ? task.requirement_refs : milestone?.requirement_refs;
    const requirements = prd?.requirements?.filter(r => !refs?.length || refs.includes(r.id));
    const features = prd?.features?.filter(f => f.id === task.feature || f.name === task.feature);
    contracts.set(task.id, hash([dedupe ? "task-v1" : "task-no-reuse-v2", spec, requirements, features, shared, commands.map(scriptFor),
      milestone?.outcome, milestone?.exit_criteria, hard.filter(h => fullTier || h.id !== "build")]));
    if (!entries[task.id]) entries[task.id] = { status: "belum mulai", tries: 0 };
  });

  function retire(id: string, reason: string) {
    const s = entries[id];
    if (s.finishedAt || s.gate || s.commit || s.git || s.evidence?.status === "verified" || s.status === "selesai") {
      const { status, gate, finishedAt, evidence, note, commit, git } = s;
      (state.history ??= []).push({ task: id, at: finishedAt, status: "historis", note: reason,
        previous: { status, gate, finishedAt, evidence, note, commit, git } });
    }
    delete s.finishedAt;
    delete s.gate;
    delete s.commit;
    delete s.git;
    if (s.pendingReview) {
      state.sinceFull = Math.max(0, (state.sinceFull || 0) - 1);
      const turn = state.giliran;
      if (turn && !turn.coverage && !turn.gagal && !state.fullHalt)
        turn.recheck = [...new Set([...(turn.recheck || []), id])];
    }
    delete s.pendingReview;
    s.evidence = { status: reason };
    s.note = "Bukti verifikasi: " + reason + ". Jalankan verifikasi ulang.";
    if (!["terkendala", "gagal"].includes(s.status || "")) s.status = "dikerjakan";
  }

  const seal = (id: string, s: LedgerTaskEntry, jobId: string) =>
    hash([contracts.get(id), jobId, s.finishedAt, s.gate]);
  // A dead recheck is an outstanding obligation. Only retire the exact prior
  // certificate it challenged. A newer publication is never affected.
  const jobFile = root + "/.planforge/verify-job.json";
  const last = io.existsSync(jobFile) ? JSON.parse(io.readFileSync(jobFile, "utf8")) : null;
  if (last?.priorJobId || (last?.isGiliran && last.id === state.giliran?.id && last.challenged)) {
    let interrupted = last.status === "failed" && !last.verified;
    if (last.status === "running" && last.pid > 0) {
      try { process.kill(last.pid, 0); }
      catch (err) { interrupted = (err as NodeJS.ErrnoException).code === "ESRCH"; }
    }
    if (interrupted) {
      const challenged = last.isGiliran ? last.challenged : [[last.id, last.priorJobId]];
      for (const [id, previous] of challenged) {
        if (previous && entries[id]?.evidence?.jobId === previous) retire(id, "interrupted");
      }
    }
  }
  const current = new Set<string>();
  for (const [id, s] of Object.entries(entries)) {
    if (!ids.has(id)) {
      // The legacy dispatcher checks every blocked row, including removed IDs.
      (state.history ??= []).push({ task: id, at: s.finishedAt, status: "historis", note: "removed", previous: s });
      if (s.pendingReview) state.sinceFull = Math.max(0, (state.sinceFull || 0) - 1);
      delete entries[id];
      continue;
    }
    const e = s.evidence;
    const gate = typeof s.gate === "object" && s.gate;
    const done = ["selesai", "done"].includes(String(s.status).trim().toLowerCase());
    if (done && e?.status === "verified" && e.jobId && s.finishedAt && contracts.has(id) &&
        e.contract === contracts.get(id) && gate && gate.verify?.pass && !gate.verify.dilewati &&
        (gate.behavior?.dilewati ? !gate.behavior.wajib : gate.behavior?.pass === true) &&
        !gate.verify.hasil?.some(row => row.cached && row.status !== "reused") &&
        (!gate.fullContract || gate.fullContract === hardContract) &&
        gate.hard?.every(h => h.blocking === false || (h.pass === true && !h.deferred) ||
          (h.id === "build" && h.status === "deferred" && !fullTiers.has(id))) &&
        hard.every(h => !h.enabled || !h.blocking || gate.hard?.some(g => g.id === h.id && g.blocking !== false)) &&
        e.seal === seal(id, s, e.jobId)) {
      current.add(id);
    } else if (done || e?.status === "verified" || s.finishedAt) {
      retire(id, e?.contract ? "invalidated" : "insufficient");
    } else if (e?.contract && contracts.get(id) !== e.contract) {
      retire(id, "invalidated");
    }
  }
  // A verified dependency must itself still be current. Iterate to a fixed
  // point even if imported tasks are out of order.
  let changed;
  do {
    changed = false;
    for (const task of tasks) {
      if (current.has(task.id) && task.depends_on?.some(id => !current.has(id))) {
        retire(task.id, "dependency");
        current.delete(task.id);
        changed = true;
      }
    }
  } while (changed);
  state.doneTasks = current.size;
  // Bind each obligation to the exact task attempt. A later successful
  // re-verification of the same contract creates a new obligation.
  function coverage(list: string[]): [string, string, string][] {
    return list.map(id => [id, contracts.get(id) || "", entries[id]?.evidence?.jobId || ""]);
  }
  function review(id: string, list: string[]) {
    return hash([id, reviewPolicy, coverage(list)]);
  }
  function reviewSeal(h: WorkerHistoryEntry) {
    return hash([h.jobId, h.gate, h.contract, h.coverage, h.candidate, h.cek, h.checks, h.out, h.assurance, h.final]);
  }
  // Read source bytes at review boundaries and only for a potential shared
  // command. Dependency trees, Next output and runtime logs are outside the
  // candidate. Include dist and coverage, which may contain execution inputs.
  let tree: string | undefined;
  function candidate(contract: string, refresh = false) {
    if (tree && !refresh) return hash([contract, tree]);
    const files: unknown[] = [];
    function visit(dir: string) {
      for (const name of io.readdirSync(root + "/" + dir).sort()) {
        const rel = dir + name;
        if (dir === ".planforge/" && !["SOP.md", "DESIGN.md", "worker-core.mjs"].includes(name)) continue;
        if (name === ".git" || name === "node_modules" || rel === ".next") continue;
        const file = root + "/" + rel;
        const stat = io.lstatSync(file);
        if (stat.isFile() && name.endsWith(".log") && !dir &&
            !tasks.some(t => t.files_or_areas?.includes(name) || t.verification?.includes(name))) continue;
        if (stat.isDirectory()) visit(rel + "/");
        else if (stat.isFile()) files.push([rel, stat.mode, digest(io.readFileSync(file))]);
        else throw Error("Input review tidak didukung: " + rel);
      }
    }
    visit("");
    tree = hash(files);
    return hash([contract, tree]);
  }
  const covered = new Set<string>();
  const skipped = new Set<string>();
  const receipts = new Set<WorkerHistoryEntry>();
  const complete = tasks.length > 0 && current.size === tasks.length;
  for (const h of state.history || []) {
    if (!h.gate || !h.coverage?.length || !h.seal ||
        h.contract !== hash([h.gate, reviewPolicy, h.coverage]) || h.seal !== reviewSeal(h)) continue;
    const waived = h.assurance === "skipped";
    if (!waived && (!h.jobId || !h.candidate || h.assurance !== "declared" ||
        !h.coverage.every(([id], i) => h.cek?.[i] === id + "=OK" && h.checks?.[id]))) continue;
    receipts.add(h);
    for (const [id, contract, job] of h.coverage) {
      if (current.has(id) && contract === contracts.get(id) && job === entries[id].evidence?.jobId) {
        covered.add(id);
        if (waived) skipped.add(id);
        else skipped.delete(id);
      }
    }
  }
  const pending = tasks.filter(t => current.has(t.id) && !covered.has(t.id)).map(t => t.id);
  // If all work is complete but the final source has since changed, no
  // positional range can identify which obligations the edit affected.
  const latest = [...receipts].at(-1);
  // Removing unfinished tasks can leave only periodic approvals. They never
  // certified a final candidate. A human waiver remains a separate stop.
  if (full.length && complete && !state.giliran && !pending.length && !skipped.size &&
      (!latest?.final || latest.candidate !== candidate(latest.contract!))) pending.push(...current);
  function openReview(list: string[]) {
    if (!full.length || !list.length || state.giliran || state.fullHalt) return;
    const n = state.giliranKe = (state.giliranKe || 0) + 1;
    return state.giliran = { id: "GILIRAN-" + n, from: list[0], to: list[list.length - 1],
      langkah: steps, dibuka: new Date().toISOString(), tries: 0, coverage: list };
  }
  if (complete) openReview(pending);
  const turn = state.giliran;
  const needed = new Set(pending);
  if (turn) {
    for (const id of [...skipped, ...(turn.recheck || []), ...(turn.coverage || [])]) needed.add(id);
  }
  if (turn && !state.fullHalt && !turn.gagal) {
    turn.coverage = tasks.filter(t => needed.has(t.id)).map(t => t.id);
    turn.langkah = steps;
    if (turn.coverage.length) {
      turn.from = turn.coverage[0];
      turn.to = turn.coverage[turn.coverage.length - 1];
    }
  }
  state.sinceFull = 0;
  for (const id of current) {
    if (full.length && needed.has(id)) {
      entries[id].pendingReview = true;
      state.sinceFull++;
    } else delete entries[id].pendingReview;
  }
  function resultFor(job: { id: string; jobId: string; isGiliran?: boolean; contract?: string }) {
    if (!job.jobId || !job.contract) return;
    if (job.isGiliran) {
      const record = state.history?.find(h => h.jobId === job.jobId && h.gate === job.id);
      return record && receipts.has(record) && record.assurance === "declared" && !turn &&
        job.contract === review(job.id, record.coverage!.map(([id]) => id)) &&
        record.candidate === candidate(job.contract) ? record : undefined;
    }
    const entry = entries[job.id];
    return current.has(job.id) && entry.evidence?.jobId === job.jobId && contracts.get(job.id) === job.contract
      ? entry : undefined;
  }
  return { contracts, fullTiers, hardContract, seal, retire, review, openReview, coverage, reviewSeal, candidate,
    skipped, resultFor, receipts, last, limits: policy.limits };
}

export function projectEvidence(root: string, plan: PlanBundle, state: WorkerStateDisk, policy?: Policy) {
  const file = root + "/.planforge/gates.json";
  const gates = policy ?? (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {});
  return reconcileEvidence(root, plan, state, gates, fs, value => createHash("sha256").update(value).digest("hex"), shouldRunFullHardGates);
}
