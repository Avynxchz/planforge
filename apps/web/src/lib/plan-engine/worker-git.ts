/**
 * Self-contained so the deployed Supervisor uses this exact policy too.
 * A claim is necessary but cannot override a dirty baseline, even after a retry.
 */
export function selectCommitFilesWithGuard(
  kini: Record<string, string>,
  stickyAwal: Record<string, string> | null | undefined,
  files: string[] = []
): { ikut: string[]; bawaan: string[]; ditinggal: string[]; recoveredHollow: boolean } {
  const ikut: string[] = [];
  const ditinggal: string[] = [];
  const protectedPath = /(^|\/)(?:\.git|\.planforge|\.agents|\.claude|\.codex|\.cursor|\.vscode|\.windsurf|\.cline|\.ssh|\.aws|\.kube|\.gnupg|\.docker|node_modules|\.next|dist|build|coverage|secrets?)(?:\/|$)|(^|\/)(?:\.env[^/]*|\.npmrc|\.netrc|\.pypirc|\.htpasswd|auth\.json|kubeconfig|\.git-credentials|\.DS_Store|Thumbs\.db|worker\.mjs|AGENTS\.md|CLAUDE\.md|copilot-instructions\.md|\.cursorrules|\.windsurfrules|\.clinerules|\.mcp\.json|opencode\.json|id_(?:rsa|ed25519|dsa|ecdsa).*|[^/]*(?:credentials?|secrets?|private[-_]?key)[^/]*|[^/]*\.(?:pem|key|ppk|p8|p12|pfx|jks|keystore|kubeconfig|log))$/i;
  const previous = Object.keys(stickyAwal || {}).map(f => f.toLowerCase().replace(/\/$/, ""));
  const current = Object.keys(kini);
  for (const f of current) {
    if (!files.includes(f)) { ditinggal.push(f); continue; }
    const name = f.toLowerCase();
    const parts = name.split("/");
    const overlaps = (p: string) => name === p || name.startsWith(p + "/") || p.startsWith(name + "/");
    const dirty = previous.some(overlaps) || current.some(other => other !== f && overlaps(other.toLowerCase()));
    if (!stickyAwal || dirty || protectedPath.test(f) ||
        /[\\:\0\r\n\uFFFD]/.test(f) || parts.some(p => !p || p === "." || p === "..")) ditinggal.push(f);
    else ikut.push(f);
  }
  return { ikut, bawaan: [], ditinggal, recoveredHollow: false };
}

// Embedded verbatim in the zero-dependency Worker. No imports or runtime package needed on disk.
export const WORKER_GIT = String.raw`
const selectCommitFilesWithGuard = ${selectCommitFilesWithGuard.toString()};

// Only native Git touches Git objects. Never add to, reset or stash the user's index.
function git(root, args, index, input, env) {
  const result = spawnSync("git", ["--literal-pathspecs", ...args], {
    cwd: root, encoding: "utf8", windowsHide: true, maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, ...env, GIT_OPTIONAL_LOCKS: "0", ...(index ? { GIT_INDEX_FILE: index } : {}) },
    input
  });
  if (result.status !== 0 || result.error) throw new Error("git " + args[0] + " gagal");
  return result.stdout;
}


function conflict() { throw new Error("ownership_conflict"); }

function repoState(root) {
  if (process.env.GIT_COMMON_DIR || process.env.GIT_INDEX_FILE || process.env.GIT_DIR || process.env.GIT_WORK_TREE) conflict();
  const top = git(root, ["rev-parse", "--show-toplevel"]).trimEnd();
  if (!top || fs.realpathSync(top) !== fs.realpathSync(root)) conflict();
  const records = git(root, ["status", "--porcelain=v2", "-z", "--branch", "--no-renames", "-uall", "--ignored=matching"]).split("\0");
  const dirty = Object.create(null);
  let head, branch;
  for (const row of records) {
    if (row.startsWith("# branch.oid ")) head = row.slice(13);
    else if (row.startsWith("# branch.head ")) branch = row.slice(14);
    else if (row.startsWith("? ") || row.startsWith("! ")) dirty[row.slice(2)] = row[0];
    else if (row.startsWith("1 ")) {
      const fields = row.split(" ");
      dirty[fields.slice(8).join(" ")] = fields[2] === "N..." ? fields[1] : "submodule";
    } else if (row && !row.startsWith("# ")) conflict();
  }
  if (!head || !branch) conflict();
  // Git status omits skip-worktree and assume-unchanged paths.
  for (const row of git(root, ["ls-files", "-v", "-z"]).split("\0")) {
    if (row && !row.startsWith("H ")) dirty[row.slice(2)] = "hidden";
  }
  return { head, branch, dirty };
}

function digest(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function taskScope(ctx, id) {
  const task = ctx.plan.tasks.tasks.find(t => t.id === id);
  return digest(JSON.stringify([ctx.root, ctx.planFingerprint, id, task?.files_or_areas]));
}

function rememberDispatch(ctx, response) {
  const text = response?.result?.content?.[0];
  const task = ctx.state.giliran || core.nextTask(ctx.plan, ctx.state);
  if (!text || !task || task.__blocked || !text.text.includes(task.id) || /^BERHENTI/.test(text.text)) return;
  const entry = ctx.state.giliran || ctx.state.tasks[task.id];
  text.text += "\nGit: hanya klaim file yang seluruh perubahannya milikmu (files: [\"src/file.js\"] atau CLI --file src/file.js per file). Jika ragu, jangan klaim. Verifikasi dan hasil Git terpisah.";
  if (!entry?.kotorAwal || entry.gitBaseline) return;
  try {
    const file = snapshotsFilePath(ctx.root);
    const map = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    if (!map || typeof map !== "object" || Array.isArray(map)) conflict();
    const snapshot = repoState(ctx.root);
    // A lost baseline or an old unbound snapshot cannot authorize delivery.
    if (Object.hasOwn(map, task.id)) conflict();
    snapshot.scope = taskScope(ctx, task.id);
    map[task.id] = snapshot;
    writeJsonAtomic(file, map);
    entry.gitBaseline = digest(JSON.stringify(snapshot));
    core.saveCtx(ctx);
  } catch {
    text.text += "\nGit: snapshot tidak tersedia. Auto-commit ditahan.";
  }
}

function fileDigest(root, name) {
  const target = path.join(root, name);
  const stat = fs.lstatSync(target, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.nlink !== 1 || fs.realpathSync(target) !== path.join(fs.realpathSync(root), name)) conflict();
  const bytes = fs.readFileSync(target);
  if (/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|PuTTY-User-Key-File-\d+:/i.test(bytes.toString("latin1"))) conflict();
  return digest(bytes) + ":" + stat.mode;
}

function prepareDelivery(ctx, job) {
  if (ctx.gates.limits.autoCommit === false) return { status: "disabled" };
  try {
    const now = repoState(ctx.root);
    const entry = ctx.state.giliran || ctx.state.tasks[job.id];
    const prior = entry?.git;
    if (entry?.status === "selesai" && prior?.status === "committed" && prior.sha === now.head &&
        Array.isArray(prior.files) && prior.files.length && prior.files.every(f => !Object.hasOwn(now.dirty, f)) &&
        (!job.files?.length || (Array.isArray(job.files) && job.files.length === prior.files.length && prior.files.every(f => job.files.includes(f))))) {
      return { ...prior, replayed: true };
    }
    const snapshot = loadStickySnapshot(ctx.root, job.id);
    if (!snapshot || !entry?.kotorAwal || entry.gitBaseline !== digest(JSON.stringify(snapshot)) ||
        snapshot.scope !== taskScope(ctx, job.id) || snapshot.head !== now.head || snapshot.branch !== now.branch) conflict();
    const claims = job.files;
    if (!Array.isArray(claims) || !claims.length || !claims.every(f => typeof f === "string")) conflict();
    const tasks = ctx.plan.tasks.tasks;
    const scope = ctx.state.giliran
      ? tasks.slice(tasks.findIndex(t => t.id === entry.from), 1 + tasks.findIndex(t => t.id === entry.to))
      : tasks.filter(t => t.id === job.id);
    const areas = scope.flatMap(t => t.files_or_areas || []).map(f => String(f).replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/(?:\*\*?)?$/, ""));
    if (!claims.every(f => areas.some(area => f === area || f.startsWith(area + "/")))) conflict();
    const { ikut } = selectCommitFilesWithGuard(now.dirty, { ...entry.kotorAwal, ...snapshot.dirty }, claims);
    if (ikut.length !== new Set(claims).size || ikut.some(f => !["?", ".M", ".D"].includes(now.dirty[f]))) conflict();
    const hashes = ikut.map(f => fileDigest(ctx.root, f));
    // Never authorize different bytes on retry after observing a concurrent edit.
    if (ikut.some((f, i) => Object.hasOwn(entry.gitClaim || {}, f) && entry.gitClaim[f] !== hashes[i])) conflict();
    return { head: now.head, branch: now.branch, files: ikut, hashes };
  } catch (e) {
    return { status: e.message === "ownership_conflict" ? e.message : "unavailable" };
  }
}

function controlState(root) {
  function hash(name) {
    try { return digest(fs.readFileSync(path.join(root, ".planforge", name))); }
    catch { return null; }
  }
  return { ledger: hash("state.json"), policy: hash("gates.json"), plan: hash("plan.json"), snapshots: hash(SNAPSHOTS_FILE) };
}

function commitFiles(root, task, plan, expected) {
  const { head, branch, files, hashes } = plan;
  const gitDir = git(root, ["rev-parse", "--absolute-git-dir"]).trimEnd();
  if (["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-apply", "rebase-merge", "sequencer"].some(f => fs.existsSync(path.join(gitDir, f)))) conflict();
  const index = path.join(gitDir, "index");
  const lock = index + ".lock";
  const common = git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).trimEnd();
  const scratch = path.join(gitDir, "pf-commit-" + crypto.randomUUID());
  const isolated = path.join(scratch, "index");
  const initial = head === "(initial)";
  const verify = () => {
    const now = repoState(root);
    const state = controlState(root);
    const gates = readJsonSafe(path.join(root, ".planforge", "gates.json"), null);
    if (gates?.limits?.autoCommit === false) throw Error("disabled");
    if (!gates || typeof gates !== "object" || Array.isArray(gates) || !state.plan ||
        Object.keys(expected).some(k => expected[k] !== state[k])) conflict();
    if (now.head !== head || now.branch !== branch ||
        files.some((f, i) => !["?", ".M", ".D"].includes(now.dirty[f]) || hashes[i] !== fileDigest(root, f))) conflict();
  };
  // Reserve the real index using Git's lock convention. Prepare its replacement separately
  // from the commit index so hooks and failed commits cannot stage the user's other work.
  const exists = fs.lstatSync(index, { throwIfNoEntry: false });
  if (exists && (!exists.isFile() || exists.nlink !== 1)) conflict();
  if (exists) fs.copyFileSync(index, lock, fs.constants.COPYFILE_EXCL);
  else fs.closeSync(fs.openSync(lock, "wx"));
  let published = false, created = false;
  try {
    fs.mkdirSync(scratch);
    created = true;
    verify();
    git(root, ["read-tree", initial ? "--empty" : head], isolated);
    git(root, ["add", "-A", "--", ...files], isolated);
    const staged = git(root, ["diff", "--cached", "--no-renames", "--name-only", "-z"], isolated).split("\0").filter(Boolean);
    if (staged.length !== files.length || staged.some(f => !files.includes(f))) conflict();
    const entries = git(root, ["ls-files", "-s", "-z", "--", ...files], isolated);
    if (entries.split("\0").some(line => line && !/^100(644|755) /.test(line))) conflict();
    const tree = git(root, ["write-tree"], isolated).trim();
    if (!exists) git(root, ["read-tree", initial ? "--empty" : head], lock);
    const removed = files.map((f, i) => hashes[i] === null ? "0 " + "0".repeat(tree.length) + "\t" + f + "\0" : "").join("");
    // Git can silently evict a staged descendant when adding a file at its parent.
    // Require every non-task path, blob, mode and stage to survive unchanged.
    const unrelated = idx => git(root, ["ls-files", "-s", "-z"], idx).split("\0")
      .filter(row => !files.includes(row.slice(row.indexOf("\t") + 1))).join("\0");
    const originalIndex = exists ? digest(fs.readFileSync(index)) : null;
    const otherEntries = unrelated();
    git(root, ["update-index", "-z", "--index-info"], lock, entries + removed);
    if (unrelated(lock) !== otherEntries) conflict();
    const preparedIndex = digest(fs.readFileSync(lock));
    verify();
    // A pre-commit hook may add more files. Keep HEAD private as well as the
    // index until the resulting tree and parent have both been checked.
    const env = { GIT_DIR: scratch, GIT_WORK_TREE: root, GIT_COMMON_DIR: common };
    fs.writeFileSync(path.join(scratch, "HEAD"), (initial ? "ref: refs/worktree/planforge" : head) + "\n");
    const subject = task.id + ": " + shortText(task.title, 60);
    git(root, ["commit", "-m", subject], isolated, undefined, env);
    const [sha, actual, parent] = git(root, ["log", "-1", "--format=%H %T %P"], isolated, undefined, env).trim().split(" ");
    if (!sha || sha === head || actual !== tree || (parent || "") !== (initial ? "" : head)) throw Error("commit evidence");
    verify();
    if ((fs.existsSync(index) ? digest(fs.readFileSync(index)) : null) !== originalIndex ||
        digest(fs.readFileSync(lock)) !== preparedIndex) conflict();
    if (exists && !(fs.statSync(index).mode & 0o200)) throw Error("read-only index");
    git(root, ["update-ref", "-m", "commit: " + subject, "HEAD", sha, initial ? "0".repeat(sha.length) : head]);
    try {
      fs.renameSync(lock, index);
    } catch (err) {
      // Undo only our own publication, never a newer HEAD.
      try { git(root, initial ? ["update-ref", "-d", "HEAD", sha] : ["update-ref", "HEAD", head, sha]); }
      catch { return { status: "partial", sha, files }; }
      throw err;
    }
    published = true;
    return { status: "committed", sha, files };
  } finally {
    try {
      if (!published) fs.rmSync(lock, { force: true });
      if (created) fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
    } catch { console.error("Git: periksa berkas sementara di " + gitDir); }
  }
}

function deliver(ctx, task, entry, plan, expected) {
  if (controlState(ctx.root).ledger !== expected.ledger) {
    entry.git = { status: "ownership_conflict" };
    return null;
  }
  if (!plan.status) entry.gitClaim = { ...entry.gitClaim, ...Object.fromEntries(plan.files.map((f, i) => [f, plan.hashes[i]])) };
  core.saveCtx(ctx);
  expected.ledger = controlState(ctx.root).ledger;
  let result = plan;
  if (!plan.status) {
    try { result = commitFiles(ctx.root, task, plan, expected); }
    catch (e) { result = { status: ["disabled", "ownership_conflict"].includes(e.message) ? e.message : "failed" }; }
  }
  entry.git = result;
  delete entry.commit;
  if (result.status === "committed") {
    entry.commit = result.sha;
    delete entry.kotorAwal;
    delete entry.gitBaseline;
    delete entry.gitClaim;
    clearStickySnapshot(ctx.root, task.id);
  }
  const unchanged = controlState(ctx.root).ledger === expected.ledger;
  if (!unchanged) return null;
  core.saveCtx(ctx);
  const message = "Git: " + result.status + (result.sha ? " " + result.sha + (result.replayed ? " (commit sebelumnya, tidak ada commit baru)" : "") : " (periksa git status dan diff sebelum melanjutkan)");
  core.log(ctx, "  " + task.id + " " + message);
  return " · " + message +
    (result.status === "partial" ? " PERIKSA HEAD dan index, publikasi tidak lengkap." : "");
}
`;
