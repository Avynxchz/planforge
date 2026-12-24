// Embedded in the standalone Supervisor. All writers use the same synchronous
// critical sections. Shell commands, browser checks and Git hooks run outside them.
export const WORKER_JOBS = String.raw`
function locked(root, fn) {
  return withProjectWriter(root, fs, crypto.randomUUID(), fn);
}

function readControl(root, name, fallback) {
  const file = path.join(root, ".planforge", name);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return fallback;
  if (!stat.isFile() || stat.nlink !== 1) throw Error("Kontrol tidak aman: " + name);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!data || typeof data !== "object" || Array.isArray(data)) throw Error("Kontrol tidak valid: " + name);
  return data;
}

function halted(ctx) {
  return ctx.state.fullHalt || ctx.state.giliran?.gagal;
}

function jobContract(ctx, id) {
  const turn = ctx.state.giliran;
  if (turn?.id === id) return ctx.evidence.review(id, turn.coverage || []);
  return ctx.evidence.contracts.get(id);
}

function reviewScope(ctx) {
  const turn = ctx.state.giliran;
  return digest(JSON.stringify([turn?.id, turn?.dibuka, turn?.tries]));
}

function stopJob(root, job, reason) {
  if (!job) return;
  Object.assign(job, { status: "failed", phase: "interrupted", updatedAt: new Date().toISOString(),
    text: "Verifikasi " + job.id + " dihentikan: " + reason + ". Periksa status lalu ulangi." });
  writeJsonAtomic(jobFilePath(root), job);
}

// Never rely on the core's one-shot planBerubah indication or its seeds from
// planning status. Re-evaluate even when an old reader already advanced the CRC.
function loadLedger(root) {
  const prior = readControl(root, "state.json", null);
  const before = JSON.stringify(prior);
  if (prior && (!prior.tasks || typeof prior.tasks !== "object" || Array.isArray(prior.tasks))) throw Error("Ledger tidak valid");
  const policy = readControl(root, "gates.json", {});
  const ctx = core.loadCtx(root);
  if (policy.limits?.fullEvery == null && Number.isSafeInteger(policy.fullEvery) && policy.fullEvery > 0)
    ctx.gates.limits.fullEvery = policy.fullEvery;
  const state = ctx.state;
  if (!prior) state.mcpCallsAtRunStart = 0;
  state.runId ??= crypto.randomUUID();
  state.runStartedAt ??= state.startedAt || new Date().toISOString();
  state.mcpCalls ??= 0;
  // Older Supervisors recorded only some connector work and no run boundary.
  // Charge all recorded work until the human explicitly starts a new run.
  const start = state.mcpCallsAtRunStart ?? 0;
  if (![start, state.mcpCalls, state.calls, state.callsThisRun ?? 0].every(n => Number.isSafeInteger(n) && n >= 0) ||
      start > state.mcpCalls) throw Error("Hitungan budget tidak valid");
  ctx.sesi = { mulai: state.runStartedAt, kerja: state.mcpCalls - start,
    agentCalls: state.callsThisRun ?? state.calls };
  ctx.state.tasks = prior?.tasks || {};
  ctx.evidence = reconcileEvidence(root, ctx.plan, ctx.state, policy, fs, digest, shouldRunFullHardGates);
  if (before !== JSON.stringify(ctx.state)) core.saveCtx(ctx);
  return ctx;
}

function latestJob(ctx) {
  const job = readControl(ctx.root, VERIFY_JOB_FILE, null);
  if (!job) return null;
  const result = ctx.evidence.resultFor(job);
  if (job.status === "done" && !result) {
    stopJob(ctx.root, job, "bukti tidak berlaku");
  } else if (job.status === "running" && !isPidAlive(job.pid)) {
    if (result) {
      Object.assign(job, { status: "done", phase: "done", git: result.git,
        text: "Verifikasi tersimpan " + job.id + ". Git: " + (result.git?.status || "unknown") });
      writeJsonAtomic(jobFilePath(ctx.root), job);
    } else stopJob(ctx.root, job, "proses berhenti");
  }
  return job;
}

function withLedger(root, fn) {
  return locked(root, () => {
    const ctx = loadLedger(root);
    return fn(ctx, latestJob(ctx));
  });
}

function busyMessage(job) {
  return "Verifikasi masih berjalan untuk " + job.id + " (jobId: " + job.jobId + "). Panggil verify_status.";
}

function admit(root, args, background) {
  return withLedger(root, (ctx, existing) => {
    const id = String(args.id || "");
    if (halted(ctx)) return { error: "BERHENTI: perlu keputusan manusia melalui giliran --ulang atau --lewati." };
    if (existing?.status === "running") return { error: busyMessage(existing) };
    if (ctx.state.giliran && ctx.state.giliran.id !== id)
      return { error: "TOLAK " + id + ": " + ctx.state.giliran.id + " belum ditutup. Ambil lewat next_task." };
    if (ctx.state.giliran && (typeof args.verification !== "string" ||
        Object.keys(args).some(k => !["id", "verification", "files", "projectDir"].includes(k))))
      return { error: "TOLAK: kirim satu laporan GILIRAN melalui verification." };
    const contract = jobContract(ctx, id);
    if (!contract) return { error: "TOLAK: task tidak ada di plan." };
    const jobId = "vj_" + crypto.randomBytes(16).toString("hex");
    // Closing work is allowed after the dispatch limit. Charge once before
    // any gate can run, including a rejection or death during verification.
    ctx.state.mcpCalls++;
    core.saveCtx(ctx);
    const job = { jobId, id, verification: String(args.verification || ""), files: args.files,
      hardContract: ctx.evidence.hardContract,
      priorJobId: ctx.state.tasks[id]?.status === "selesai" ? ctx.state.tasks[id].evidence.jobId : undefined,
      scope: ctx.state.giliran ? reviewScope(ctx) : undefined,
      candidate: ctx.state.giliran ? ctx.evidence.candidate(contract) : undefined,
      isGiliran: !!ctx.state.giliran, contract, controls: controlState(root), rev: ctx.state.rev,
      status: "running", phase: "starting", startedAt: new Date().toISOString(), pid: process.pid };
    let child;
    if (background) {
      child = spawn(process.execPath, [SELF_PATH, "_verify-job", "--dir", root, "--job", jobId],
        { cwd: root, stdio: "ignore", detached: true, windowsHide: true });
      child.on("error", () => {});
      child.unref();
      if (!child.pid) throw Error("Gagal memulai verifikasi");
      job.pid = child.pid;
    }
    // Child must acquire this same lock before starting. No pid=0 admission gap.
    writeJsonAtomic(jobFilePath(root), job);
    return { job, child };
  });
}

function ownedJob(root, jobId) {
  const job = readControl(root, VERIFY_JOB_FILE, null);
  if (!job || job.jobId !== jobId || job.pid !== process.pid || job.status !== "running") throw Error("Job kedaluwarsa");
  return job;
}

function saveJob(root, job, patch) {
  Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  writeJsonAtomic(jobFilePath(root), job);
}

function beginVerification(root, jobId) {
  return locked(root, () => {
    const job = ownedJob(root, jobId);
    const ctx = loadLedger(root);
    if (job.phase !== "starting" || halted(ctx) || job.contract !== jobContract(ctx, job.id) ||
        job.hardContract !== ctx.evidence.hardContract ||
        job.controls.ledger !== controlState(root).ledger) throw Error("Kontrak atau ledger berubah");
    if (job.isGiliran) {
      job.challenged = ctx.state.giliran.coverage.map(id => [id, ctx.state.tasks[id].evidence?.jobId]);
    }
    // Pin claimed bytes before the first gate. A cancellation or process death
    // must not authorize a retry to absorb edits made while gates were running.
    const delivery = prepareDelivery(ctx, job);
    if (!delivery.status) {
      const entry = ctx.state.giliran || ctx.state.tasks[job.id];
      job.newClaims = delivery.files.filter(f => !Object.hasOwn(entry.gitClaim || {}, f));
      entry.gitClaim = { ...entry.gitClaim, ...Object.fromEntries(delivery.files.map((f, i) => [f, delivery.hashes[i]])) };
      core.saveCtx(ctx);
      job.rev = ctx.state.rev;
      job.controls.ledger = controlState(root).ledger;
      if (job.isGiliran) job.scope = reviewScope(ctx);
    }
    saveJob(root, job, { phase: "admitted" });
    return { ctx, job, delivery };
  });
}

// Verify the token again inside the publication lock. A new failure, recovery,
// halt, plan edit or superseding job may have arrived during any external call.
function publishResult(root, job, verified, apply) {
  return locked(root, () => {
    const current = ownedJob(root, job.jobId);
    const ctx = loadLedger(root);
    const applicable = current.contract === job.contract && !halted(ctx) && job.contract === jobContract(ctx, job.id) &&
      job.hardContract === ctx.evidence.hardContract;
    const unchanged = job.rev === ctx.state.rev && job.controls.ledger === controlState(root).ledger &&
      (!job.isGiliran || !verified || (current.candidate === job.candidate && job.candidate === ctx.evidence.candidate(job.contract)));
    // A metadata-only revision cannot suppress a failed recheck. Apply just
    // the rejection to fresh state, never a stale ledger or a stale success.
    const challenged = job.isGiliran ? !halted(ctx) && job.scope === reviewScope(ctx) :
      applicable && job.priorJobId && ctx.state.tasks[job.id]?.evidence?.jobId === job.priorJobId;
    if (!(applicable && unchanged) && (verified || !challenged)) {
      if (job.isGiliran && verified) delete current.challenged;
      return saveJob(root, current, { status: "failed", phase: "ledger", verified: !job.isGiliran && verified && applicable,
        git: { status: "ownership_conflict" }, text: "Kandidat, kontrak atau ledger berubah. Hasil belum tersimpan. Periksa output tes, ambil kartu baru dan ulangi verifikasi." });
    }
    if (!verified) {
      const entry = ctx.state.giliran || ctx.state.tasks[job.id];
      for (const f of job.newClaims || []) {
        try { if (entry.gitClaim[f] === fileDigest(root, f)) delete entry.gitClaim[f]; }
        catch { /* Keep the veto for changed or unreadable files. */ }
      }
    }
    const patch = apply(ctx);
    const policy = readControl(root, "gates.json", {});
    reconcileEvidence(root, ctx.plan, ctx.state, policy, fs, digest, shouldRunFullHardGates);
    core.saveCtx(ctx);
    saveJob(root, current, { phase: "done", ...patch });
  });
}

function publishSuccess(root, job, task, delivery, apply) {
  let publishing = false;
  const finish = publish => publishResult(root, job, true, ctx => {
    publishing = true;
    let git;
    try { git = publish(); }
    catch (e) { git = { status: ["disabled", "ownership_conflict"].includes(e.message) ? e.message : "failed" }; }
    return apply(ctx, git);
  });
  if (delivery.status) return finish(() => delivery);
  // Hold only the private Git preparation outside the publication lock. Record
  // claimed bytes even on a Git veto so retries cannot absorb concurrent edits.
  try { return commitFiles(root, task, delivery, job.controls, finish); }
  catch (err) {
    if (publishing) throw err;
    return finish(() => { throw err; });
  }
}
`;
