import { reconcileEvidence, shouldRunFullHardGates, withProjectWriter } from "./worker-evidence.ts";
import { describeDelivery } from "./delivery.ts";
import { WORKER_JOBS } from "./worker-jobs.ts";
import { WORKER_GIT } from "./worker-git.ts";
export { selectCommitFilesWithGuard } from "./worker-git.ts";
import type { TaskBehavior } from "./schema.ts";

/**
 * Pure helper utilities mirroring the PlanForge Worker v2 Supervisor logic so every
 * Paket B behavior (command dedup, 2-tier hard gates, dynamic port rewrite, sticky
 * commit guard) is directly unit-tested in TypeScript as well as embedded inside the
 * zero-dependency `worker.mjs` v2 deployed into connected projects.
 */

export function normalizeCommandKey(cmd: string): string {
  return String(cmd || "");
}

export { shouldRunFullHardGates, type TaskGateTierInput } from "./worker-evidence.ts";

/**
 * Rewrites hardcoded localhost dev ports (e.g. :3000, -p 3000, --port 5173) in a task's
 * behavior spec to an isolated free ephemeral port so browser verification never collides
 * with the user's running dev server or zombie processes.
 */
export const WORKER_V2_VERSION = "2.8.1";

export const ADVERSARIAL_REPORT_VALIDATOR_SOURCE = String.raw`
// This is a declaration format. Only Supervisor commands and browser checks
// are machine evidence. There is no trusted independent identity channel.
function parseReport(json) {
  const row = JSON.parse(json);
  if (!row || typeof row !== "object" || Array.isArray(row)) throw Error("objek JSON wajib");
  // The wire format is flat (scalars and string arrays). Reject duplicate
  // keys, including escaped equivalents, before trusting JSON.parse's last value.
  const keys = [...json.matchAll(/"(?:\\.|[^"\\])*"\s*(:)?/g)].filter(match => match[1]);
  if (keys.length !== Object.keys(row).length) throw Error("kunci ganda atau objek bersarang");
  return row;
}

function declarationError(row, adversarial) {
  if (row.status !== "PASS") return ["REJECT", "BLOCKED"].includes(row.status) ? row.status : "status tidak valid";
  const allowed = adversarial
    ? ["status","evidence","risk","reviewer","critical","high","missing","findings","residual_risks"]
    : ["status","evidence"];
  if (Object.keys(row).some(k => !allowed.includes(k))) return "gunakan format ringkas pada kartu";
  if (!Array.isArray(row.evidence) || !row.evidence.length || row.evidence.some(x => typeof x !== "string" || !x.trim()))
    return "referensi bukti tidak memadai";
  if (!adversarial) return "";
  if (!["standard", "deep"].includes(row.risk) || !["self", "independent"].includes(row.reviewer)) return "risk/reviewer tidak valid";
  if (row.risk === "deep") return "BLOCKED - identitas reviewer independen tidak dapat diautentikasi";
  if (row.critical !== 0 || row.high !== 0) return "temuan critical/high belum selesai";
  if (!Array.isArray(row.missing) || row.missing.length) return "bukti wajib masih kurang";
  for (const list of [row.findings, row.residual_risks]) {
    if (!Array.isArray(list) || list.some(x => typeof x !== "string" || !x.trim() ||
        /\b(critical|high|P[01]|sev[- ]?[01]|REJECT(?:ED)?|BLOCKED)\b/i.test(x)))
      return "temuan tidak valid atau critical/high";
  }
  if (row.findings.some(x => !/^(low|med|medium):\s*\S/i.test(x))) return "severity temuan tidak valid";
  return "";
}

function corroborates(ref, command) {
  if (!command?.pass || command.code !== 0) return false;
  if (ref === command.cmd + " -> exit 0") return true;
  const prefix = command.cmd + ": ";
  const output = ref.slice(prefix.length).trim();
  return ref.startsWith(prefix) && output && !/\b(BLOCKED|REJECT(?:ED)?|critical|high|P[01])\b/i.test(output) &&
    command.out?.split(/\r?\n/).some(line => line.trim() === output);
}

function reviewErrors(ctx, v, candidate, commands) {
  const errors = [];
  const steps = ctx.state.giliran.langkah;
  const lines = v.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  if (lines.shift() !== "candidate: " + candidate) errors.push("candidate tidak cocok, ambil ulang kartu");
  if (!steps.length || new Set(steps).size !== steps.length || steps.length !== lines.length) errors.push("langkah tidak lengkap atau duplikat");
  if (ctx.gates.reviews.some(r => r.enabled && r.tier === "full" && r.independent === true))
    errors.push("BLOCKED - identitas reviewer independen tidak dapat diautentikasi");
  steps.forEach((id, i) => {
    const line = lines[i] || "";
    if (!line.startsWith(id + ":")) return errors.push("laporan wajib berurutan: " + id);
    try {
      const row = parseReport(line.slice(id.length + 1));
      const error = declarationError(row, id === "adversarial");
      if (error) return errors.push(id + ": " + error);
      // Match the declaration against a check actually executed in this job.
      // This corroborates the reference, never the reviewer's identity.
      if (!row.evidence.every(ref => commands.some(c => corroborates(ref, c))))
        errors.push(id + ": bukti tidak cocok dengan cek ulang Worker");
    } catch { errors.push(id + ": JSON tidak valid"); }
  });
  return errors;
}

function reviewCard(ctx) {
  const turn = ctx.state.giliran;
  const scope = turn.coverage.join(", ");
  const token = ctx.evidence.candidate(jobContract(ctx, turn.id));
  const full = ctx.gates.reviews.filter(r => r.enabled && r.tier === "full");
  return [
    turn.id + " - GILIRAN. Cakupan dan cek ulang wajib: " + (scope || "KOSONG - BLOCKED"),
    ...full.map(r => "[" + r.id + "] " + String(r.prompt || "").replaceAll("{FROM}..{TO}", scope)
      .replaceAll("{FROM}", turn.from).replaceAll("{TO}", turn.to)
      .replace(/\s*(?:Reply JSON|Balas (?:HANYA )?JSON):\s*\{.*\}\s*$/i, "")),
    "Jangan edit .planforge/. Jalankan tes proyek. Worker mengulang gerbang penuh, verification dan perilaku.",
    "Setelah edit, ambil ulang kartu dan tinjau kandidat akhir. mark_done " + turn.id +
      ": kirim HANYA baris candidate berikut lalu satu baris per langkah sesuai urutan.",
    "candidate: " + token,
    'Format tiap langkah: id: {"status":"PASS","evidence":["perintah -> exit 0"]}. Untuk adversarial gunakan format lengkap, awali findings dengan low: atau medium:.',
    'Setiap bukti harus cocok dengan cek Worker: "perintah -> exit 0" atau "perintah: satu baris output".',
    "Perintah verifikasi: " + [...new Set(ctx.plan.tasks.tasks.filter(t => turn.coverage.includes(t.id))
      .flatMap(t => core.perintahVerifikasi(t).baris))].join(" | "),
    "Laporan adalah deklarasi agen. REJECT/BLOCKED atau temuan critical/high terbuka menghentikan persetujuan. DEEP diblokir tanpa autentikasi independen.",
    "Jika gagal setelah perbaikan, mark_failed lalu BERHENTI untuk keputusan manusia."
  ].join("\n");
}`;

export interface ServerDiagnosticInfo {
  cmd: string;
  readyUrl: string;
  port: number;
  pid: number | null;
  exitCode: number | null;
  signal: string | null;
  stdoutTail: string;
  stderrTail: string;
  localhostFallbackOk?: boolean;
  detectedBoundUrl?: string | null;
}

export function formatServerFailureDiagnostic(info: ServerDiagnosticInfo): string {
  const parts: string[] = [
    `server \`${info.cmd.slice(0, 80)}\` gagal siap di ${info.readyUrl} (port ${info.port})`,
    `pid=${info.pid ?? "-"}`,
    `exit=${info.exitCode === null ? "masih-hidup/timeout" : String(info.exitCode)}${info.signal ? ` (${info.signal})` : ""}`
  ];
  if (info.detectedBoundUrl) {
    parts.push(`CATATAN: server terdeteksi bind di ${info.detectedBoundUrl} bukan port ${info.port}`);
  }
  if (info.localhostFallbackOk) {
    parts.push("CATATAN: localhost merespons tetapi 127.0.0.1 tidak (kemungkinan IPv4/IPv6 mismatch)");
  }
  const errTail = info.stderrTail.trim().slice(-600);
  const outTail = info.stdoutTail.trim().slice(-400);
  if (errTail) parts.push(`stderr: ${errTail}`);
  if (outTail) parts.push(`stdout: ${outTail}`);
  return parts.join(" | ");
}

function appendPortFlagToCmd(cmd: string, portStr: string): string {
  if (/\bnpm\s+run\s+(?:dev|preview|start)\b/i.test(cmd)) {
    return /\s--\s/.test(cmd) ? `${cmd} --port ${portStr}` : `${cmd} -- --port ${portStr}`;
  }
  if (/\b(?:npx\s+(?:--yes\s+)?)?(?:serve)\b/i.test(cmd)) {
    return `${cmd} -l ${portStr}`;
  }
  if (/\bhttp-server\b/i.test(cmd)) {
    return `${cmd} -p ${portStr}`;
  }
  if (/\b(?:next\s+dev|next\s+start|vite(?:\s+preview)?|astro\s+(?:dev|preview)|pnpm\s+(?:run\s+)?(?:dev|preview)|yarn\s+(?:dev|preview)|bun\s+run\s+(?:dev|preview))\b/i.test(cmd)) {
    return `${cmd} --port ${portStr}`;
  }
  return cmd;
}

export function rewriteBehaviorPort(
  behavior: TaskBehavior | null | undefined,
  freePort: number
): TaskBehavior | null | undefined {
  if (!behavior || !Number.isInteger(freePort) || freePort < 1024 || freePort > 65535) {
    return behavior;
  }
  const cloned: TaskBehavior = structuredClone(behavior);
  const urlMatch = String(cloned.url || "").match(/https?:\/\/(?:127\.0\.0\.1|localhost):(\d+)/i);
  const readyMatch = String(cloned.server?.ready || "").match(/https?:\/\/(?:127\.0\.0\.1|localhost):(\d+)/i);
  const cmdPortMatch = String(cloned.server?.cmd || "").match(/(?:--port|-p|-l)(?:\s+|=)(\d+)/i);
  const origPort = urlMatch?.[1] || readyMatch?.[1] || cmdPortMatch?.[1];
  if (!origPort) return cloned;

  const portStr = String(freePort);
  const replaceUrlPort = (u: string) =>
    u.replace(new RegExp(`(https?://(?:127\\.0\\.0\\.1|localhost):)${origPort}\\b`, "gi"), `$1${portStr}`);

  if (cloned.url) cloned.url = replaceUrlPort(cloned.url);
  if (cloned.server?.ready) cloned.server.ready = replaceUrlPort(cloned.server.ready);
  if (cloned.server?.cmd) {
    let nextCmd = cloned.server.cmd
      .replace(new RegExp(`((?:--port|-p|-l)(?:\\s+|=))${origPort}\\b`, "gi"), `$1${portStr}`)
      .replace(new RegExp(`(PORT=)${origPort}\\b`, "gi"), `$1${portStr}`);
    if (nextCmd === cloned.server.cmd) {
      nextCmd = appendPortFlagToCmd(nextCmd, portStr);
    }
    cloned.server.cmd = nextCmd;
  }
  return cloned;
}

/**
 * Generates the zero-dependency PlanForge Worker v2 Supervisor (`worker.mjs`) deployed into
 * connected projects. Delegates core audit/connect/CLI to `.planforge/worker-core.mjs`
 * while adding all 5 Paket B upgrades:
 *   1. Async MCP verification (`mark_done` 25s hybrid race -> `jobId` + `verify_status` tool)
 *   2. One shared execution for identical adjacent hard and task checks
 *   3. Two-Tier Hard Gates (`tsc` + `test` per task; full `build` at scaffold/milestone/GILIRAN)
 *   4. Sticky `kotorAwal` snapshots + explicit ownership
 *   5. Dynamic free ephemeral port isolation for browser `runBehavior`
 */
export function buildWorkerV2SupervisorScript(): string {
  return `#!/usr/bin/env node
// PlanForge Worker Engine v2 Supervisor (zero-dependency)
// Wraps .planforge/worker-core.mjs with Async MCP verification, command dedup,
// 2-tier hard gates, sticky ownership checks, and dynamic behavior port isolation.

import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const SELF_PATH = fileURLToPath(import.meta.url);
const SELF_DIR = path.dirname(SELF_PATH);
const CORE_PATH = path.join(SELF_DIR, ".planforge", "worker-core.mjs");

if (!fs.existsSync(CORE_PATH)) {
  console.error("PlanForge Worker v2 error: .planforge/worker-core.mjs tidak ditemukan. Jalankan 1-Klik Connect ulang dari PlanForge.");
  process.exit(1);
}

const core = await import(pathToFileURL(CORE_PATH).href);

const WORKER_V2_VERSION = "${WORKER_V2_VERSION}";
const VERIFY_JOB_FILE = "verify-job.json";
const SNAPSHOTS_FILE = "task-snapshots.json";
const ASYNC_HANDOFF_MS = Math.max(2000, Number(process.env.PLANFORGE_MCP_ASYNC_MS || 25000));

const READ_ONLY_TOOL_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
};
const WORKFLOW_MUTATE_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: false
};
const MCP_TOOL_ANNOTATIONS = {
  plan_status: READ_ONLY_TOOL_ANNOTATIONS,
  audit_plan: READ_ONLY_TOOL_ANNOTATIONS,
  gate_list: READ_ONLY_TOOL_ANNOTATIONS,
  get_task: READ_ONLY_TOOL_ANNOTATIONS,
  verify_status: READ_ONLY_TOOL_ANNOTATIONS,
  doctor: READ_ONLY_TOOL_ANNOTATIONS,
  next_task: WORKFLOW_MUTATE_TOOL_ANNOTATIONS,
  mark_done: WORKFLOW_MUTATE_TOOL_ANNOTATIONS,
  mark_blocked: WORKFLOW_MUTATE_TOOL_ANNOTATIONS,
  mark_failed: WORKFLOW_MUTATE_TOOL_ANNOTATIONS,
  retry_blocked: WORKFLOW_MUTATE_TOOL_ANNOTATIONS
};

const VERIFY_STATUS_TOOL = {
  name: "verify_status",
  description:
    "Cek progres atau hasil akhir job verifikasi background dari mark_done (anti-timeout 3 menit). Panggil setiap 6-10 detik saat mark_done mengembalikan status running.",
  inputSchema: {
    type: "object",
    properties: {
      jobId: {
        type: "string",
        description: "ID job verifikasi yang dikembalikan oleh mark_done (opsional — kosongkan untuk cek job terakhir)."
      }
    }
  },
  annotations: READ_ONLY_TOOL_ANNOTATIONS
};

const RETRY_BLOCKED_TOOL = {
  name: "retry_blocked",
  description:
    "Buka kunci task yang berstatus terkendala/gagal agar bisa dicoba ulang tanpa mengulang task yang sudah selesai. Jika parameter verification diisi, langsung menjalankan ulang gerbang verifikasi.",
  inputSchema: {
    type: "object",
    properties: {
      id: { type: "string", description: "ID task yang terkendala/gagal (mis. T-008)." },
      verification: { type: "string", description: "Opsional: bukti/perintah verifikasi untuk langsung menjalankan mark_done." }
    },
    required: ["id"]
  },
  annotations: WORKFLOW_MUTATE_TOOL_ANNOTATIONS
};

const DOCTOR_TOOL = {
  name: "doctor",
  description:
    "Diagnostik menyeluruh PlanForge: cek koneksi MCP, versi & PID worker aktif vs disk, port dinamis server dev, dan kesiapan browser headless/CDP.",
  inputSchema: {
    type: "object",
    properties: {}
  },
  annotations: READ_ONLY_TOOL_ANNOTATIONS
};

function shortText(s, n = 220) {
  const t = String(s || "").trim();
  return t.length <= n ? t : t.slice(0, n - 1) + "...";
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    return raw.trim() ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const payload = JSON.stringify(data, null, 2) + "\\n";
  const tmp = filePath + ".tmp." + crypto.randomUUID();
  try {
    fs.writeFileSync(tmp, payload, { flag: "wx" });
    // Windows can transiently deny replacement while a reader closes its
    // handle. Never fall back to overwriting a live record in place.
    for (let retry = 0; ; retry++) {
      try { fs.renameSync(tmp, filePath); break; }
      catch (err) {
        if (process.platform !== "win32" || !["EPERM", "EACCES", "EBUSY"].includes(err.code) || retry >= 5) throw err;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * 2 ** retry);
      }
    }
  } finally { fs.rmSync(tmp, { force: true }); }
}

function jobFilePath(root) {
  return path.join(root, ".planforge", VERIFY_JOB_FILE);
}

function snapshotsFilePath(root) {
  return path.join(root, ".planforge", SNAPSHOTS_FILE);
}

function loadStickySnapshot(root, taskId) {
  const map = readJsonSafe(snapshotsFilePath(root), {});
  return map && typeof map === "object" ? map[taskId] || null : null;
}

function clearStickySnapshot(root, taskId) {
  if (!taskId) return;
  const file = snapshotsFilePath(root);
  const map = readJsonSafe(file, {});
  if (map && Object.prototype.hasOwnProperty.call(map, taskId)) {
    delete map[taskId];
    try { writeJsonAtomic(file, map); } catch {}
  }
}

function findFreePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", () => resolve(0));
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = addr && typeof addr === "object" ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function appendPortFlagToCmd(cmd, portStr) {
  if (/\\bnpm\\s+run\\s+(?:dev|preview|start)\\b/i.test(cmd)) {
    return /\\s--\\s/.test(cmd) ? cmd + " --port " + portStr : cmd + " -- --port " + portStr;
  }
  if (/\\b(?:npx\\s+(?:--yes\\s+)?)?(?:serve)\\b/i.test(cmd)) {
    return cmd + " -l " + portStr;
  }
  if (/\\bhttp-server\\b/i.test(cmd)) {
    return cmd + " -p " + portStr;
  }
  if (/\\b(?:next\\s+dev|next\\s+start|vite(?:\\s+preview)?|astro\\s+(?:dev|preview)|pnpm\\s+(?:run\\s+)?(?:dev|preview)|yarn\\s+(?:dev|preview)|bun\\s+run\\s+(?:dev|preview))\\b/i.test(cmd)) {
    return cmd + " --port " + portStr;
  }
  return cmd;
}

function rewriteBehaviorPort(behavior, freePort) {
  if (!behavior || !freePort || freePort < 1024) return behavior;
  const cloned = structuredClone(behavior);
  const urlMatch = String(cloned.url || "").match(/https?:\\/\\/(?:127\\.0\\.0\\.1|localhost):(\\d+)/i);
  const readyMatch = String((cloned.server && cloned.server.ready) || "").match(/https?:\\/\\/(?:127\\.0\\.0\\.1|localhost):(\\d+)/i);
  const cmdMatch = String((cloned.server && cloned.server.cmd) || "").match(/(?:--port|-p|-l)(?:\\s+|=)(\\d+)/i);
  const origPort = (urlMatch && urlMatch[1]) || (readyMatch && readyMatch[1]) || (cmdMatch && cmdMatch[1]);
  if (!origPort) return cloned;
  const portStr = String(freePort);
  const repUrl = (u) => u.replace(new RegExp("(https?://(?:127\\\\.0\\\\.0\\\\.1|localhost):)" + origPort + "\\\\b", "gi"), "$1" + portStr);
  if (cloned.url) cloned.url = repUrl(cloned.url);
  if (cloned.server && cloned.server.ready) cloned.server.ready = repUrl(cloned.server.ready);
  if (cloned.server && cloned.server.cmd) {
    let nextCmd = cloned.server.cmd
      .replace(new RegExp("((?:--port|-p|-l)(?:\\\\s+|=))" + origPort + "\\\\b", "gi"), "$1" + portStr)
      .replace(new RegExp("(PORT=)" + origPort + "\\\\b", "gi"), "$1" + portStr);
    if (nextCmd === cloned.server.cmd) {
      nextCmd = appendPortFlagToCmd(nextCmd, portStr);
    }
    cloned.server.cmd = nextCmd;
  }
  return cloned;
}

// Coalesce a single adjacent task check with the last hard command. Both
// consumers share one invocation, cwd, environment and input snapshot. Never
// look up an earlier result after another command, browser, task or job.
function runHardGatesV2(ctx, root, fullTier, task) {
  core.pruneUnavailableGates(ctx, root);
  const rules = (ctx.gates.hard || []).filter(Boolean);
  const last = rules.filter(c => c.enabled && (fullTier || c.id !== "build")).at(-1);
  const cmds = task ? core.perintahVerifikasi(task).baris : [];
  let shared;
  const hard = rules.map(c => {
    const blocking = c.blocking !== false;
    const base = { id: c.id, blocking, metrics: [] };
    const absent = (status, out) => {
      core.log(ctx, "  gerbang " + c.id + ": " + status + " (" + out + ")");
      return { ...base, status, pass: null, code: null, out, deferred: status === "deferred",
        blocking: blocking && status !== "skipped" };
    };
    if (!c.enabled && !(c.autoOff && core.npmScriptNama(c.cmd))) return absent("skipped", "nonaktif");
    if (!fullTier && c.id === "build") return absent("deferred", "2-tier, menunggu gerbang penuh");
    if (!c.enabled || !c.cmd?.trim()) return absent("unavailable", "perintah atau skrip tidak tersedia");
    if (c.id === "tsc") {
      if (!fs.existsSync(path.join(root, "tsconfig.json"))) return absent("unavailable", "tsconfig.json tidak ada");
      const bin = path.join(root, "node_modules", ".bin", process.platform === "win32" ? "tsc.cmd" : "tsc");
      if (!fs.existsSync(bin)) return absent("unavailable", "typescript lokal tidak ada");
    }
    const cmd = c.id === "tsc" && /^npx\\s+tsc\\b/i.test(c.cmd)
      ? c.cmd.replace(/^npx\\s+/i, "npx --no-install ") : c.cmd;
    const same = c === last && cmds.length === 1 && cmds[0] === cmd && !c.metrics && !core.bukanPerintah(cmd);
    if (same && !process.env.PLANFORGE_VERIFY_TIMEOUT_MS) {
      // Command output descriptors and timeout are observable by the task.
      // Use the canonical task runner for both consumers, including when
      // dedupe is disabled and the task will execute independently below.
      const snapshot = () => {
        try { return ctx.evidence.candidate(cmd, true); }
        catch { return null; } // Unreadable input precludes reuse.
      };
      const before = ctx.gates.limits.dedupeCommands === false ? null : snapshot();
      const row = core.runVerification(ctx, root, task).hasil[0];
      const result = { ...base, ...row, status: row.pass ? "passed" : "failed" };
      if (before && before === snapshot()) shared = result;
      core.log(ctx, "  gerbang " + c.id + ": " + result.status + " (exit " + row.code + ")");
      return result;
    }
    const t0 = Date.now();
    const r = spawnSync(cmd, { cwd: root, shell: true, encoding: "utf8", timeout: 900000,
      maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    const code = r.error ? -1 : (r.status ?? -1);
    const out = [r.error?.message, r.stdout, r.stderr].filter(Boolean).join("\\n").trim();
    const metrics = c.metrics ? core.metricProblems({ code, out }, c.metrics) : [];
    const pass = code === 0 && !metrics.length;
    const result = { ...base, status: pass ? "passed" : "failed", cmd, pass, code, metrics,
      out: shortText(out, 4000), ms: Date.now() - t0 };
    core.log(ctx, "  gerbang " + c.id + ": " + result.status + " (exit " + code + ")");
    return result;
  });
  return { hard, shared };
}

function runVerificationV2(ctx, root, task, shared) {
  if (!shared) {
    const ver = core.runVerification(ctx, root, task);
    for (const row of ver.hasil) row.status = row.pass ? "passed" : "failed";
    return ver;
  }
  const { cmd, code, out, pass, id } = shared;
  const hasil = [{ cmd, code, out, pass, cached: true, status: "reused", source: id, ms: 0 }];
  core.log(ctx, "  verifikasi " + task.id + ": " + (pass ? "OK" : "GAGAL") + " (reused " + id + ", exit " + code + ")");
  return { ok: pass, jalan: true, hasil, raw: out,
    kurang: pass ? [] : ["verification gagal (exit " + code + "): " + shortText(out, 240)] };
}

function blockingChecks(hard) {
  return hard.filter(h => h.blocking && !h.pass && !h.deferred);
}

async function probeHttpReady(url, timeoutMs = 1500) {
  try {
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(timeoutMs) });
    return Boolean(res && res.status < 500);
  } catch {
    return false;
  }
}

function killServerTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { encoding: "utf8", timeout: 8000, windowsHide: true });
    } else {
      try { process.kill(-proc.pid, "SIGTERM"); } catch { try { proc.kill("SIGTERM"); } catch {} }
    }
  } catch {}
}

function detectBoundUrlFromLogs(text, expectedPort) {
  const matches = String(text || "").match(/https?:\\/\\/(?:localhost|127\\.0\\.0\\.1|\\[::1\\]):(\\d+)/gi) || [];
  for (const m of matches) {
    const pm = /:(\\d+)$/.exec(m);
    if (pm && Number(pm[1]) !== Number(expectedPort)) return m;
  }
  return null;
}

function formatServerFailMsg(info) {
  const parts = [
    "server \`" + shortText(info.cmd, 80) + "\` gagal siap di " + info.readyUrl + " (port " + info.port + ")",
    "pid=" + (info.pid == null ? "-" : info.pid),
    "exit=" + (info.exitCode == null ? "masih-hidup/timeout" : String(info.exitCode)) + (info.signal ? " (" + info.signal + ")" : "")
  ];
  if (info.detectedBoundUrl) {
    parts.push("CATATAN: server terdeteksi bind di " + info.detectedBoundUrl + " bukan port " + info.port);
  }
  if (info.localhostFallbackOk) {
    parts.push("CATATAN: localhost merespons tetapi 127.0.0.1 tidak (IPv4/IPv6 mismatch)");
  }
  const errTail = String(info.stderrTail || "").trim().slice(-600);
  const outTail = String(info.stdoutTail || "").trim().slice(-400);
  if (errTail) parts.push("stderr: " + errTail);
  if (outTail) parts.push("stdout: " + outTail);
  return parts.join(" | ");
}

async function probeHeadlessBrowserCdp(timeoutMs = 10000) {
  const bin = typeof core.cariBrowser === "function" ? core.cariBrowser() : "";
  if (!bin) {
    return { ok: false, bin: "", summary: "GAGAL (Edge/Chrome tidak ditemukan di PATH/lokasi standar)" };
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-doc-"));
  let brOut = "";
  let brErr = "";
  let brExit = null;
  let brSignal = null;
  let brProc = null;
  try {
    brProc = spawn(
      bin,
      [
        "--headless=new",
        "--disable-gpu",
        "--disable-extensions",
        "--no-first-run",
        "--no-default-browser-check",
        "--remote-debugging-port=0",
        "--remote-allow-origins=*",
        "--user-data-dir=" + tmpDir,
        "about:blank"
      ],
      { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }
    );
    brProc.stdout.on("data", (d) => { brOut = (brOut + String(d)).slice(-1536); });
    brProc.stderr.on("data", (d) => { brErr = (brErr + String(d)).slice(-1536); });
    brProc.on("exit", (c, sig) => { brExit = c; brSignal = sig || null; });
    const wsLine = await new Promise((resolve) => {
      const deadline = Date.now() + timeoutMs;
      const timer = setInterval(() => {
        const m = /DevTools listening on (ws:\\/\\/[^\\s]+)/i.exec(brErr + "\\n" + brOut);
        if (m) { clearInterval(timer); resolve(m[1]); }
        else if (brExit !== null || Date.now() > deadline) { clearInterval(timer); resolve(null); }
      }, 150);
    });
    if (wsLine) {
      const cdpPort = new URL(wsLine).port;
      const verOk = await probeHttpReady("http://127.0.0.1:" + cdpPort + "/json/version", 2000);
      return {
        ok: true,
        bin,
        summary: "OK (" + path.basename(bin) + " headless + CDP port " + cdpPort + (verOk ? " /json/version 200" : "") + ")"
      };
    }
    const detailParts = [
      path.basename(bin),
      "pid=" + (brProc && brProc.pid ? brProc.pid : "-"),
      "exit=" + (brExit === null ? "timeout" : String(brExit)) + (brSignal ? " (" + brSignal + ")" : "")
    ];
    if (brErr.trim()) detailParts.push("stderr: " + shortText(brErr, 240));
    if (brOut.trim()) detailParts.push("stdout: " + shortText(brOut, 160));
    return { ok: false, bin, summary: "GAGAL (" + detailParts.join(", ") + ")" };
  } catch (err) {
    return { ok: false, bin, summary: "ERROR: " + (err instanceof Error ? err.message : String(err)) };
  } finally {
    killServerTree(brProc);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

async function runBehaviorIsolatedV2(ctx, root, task) {
  if (!task || !task.behavior || typeof task.behavior !== "object") {
    return core.runBehavior(ctx, root, task);
  }
  const useDyn = process.env.PLANFORGE_DYNAMIC_PORT !== "0";
  const freePort = useDyn ? await findFreePort() : 0;
  const isolatedTask = freePort ? { ...task, behavior: rewriteBehaviorPort(task.behavior, freePort) } : structuredClone(task);
  const prevPort = process.env.PORT;
  if (freePort) process.env.PORT = String(freePort);

  let managedServer = null;
  let stdoutBuf = "";
  let stderrBuf = "";
  let exitCode = null;
  let exitSignal = null;

  try {
    const srv = isolatedTask.behavior && isolatedTask.behavior.server;
    const readyUrl = (srv && srv.ready) || isolatedTask.behavior.url || "";
    if (srv && srv.cmd && readyUrl && !(await probeHttpReady(readyUrl, 1000))) {
      managedServer = spawn(srv.cmd, {
        cwd: root,
        shell: true,
        stdio: ["ignore", "pipe", "pipe"],
        detached: process.platform !== "win32",
        windowsHide: true,
        env: { ...process.env, ...(freePort ? { PORT: String(freePort) } : {}) }
      });
      managedServer.stdout.on("data", (chunk) => {
        stdoutBuf = (stdoutBuf + String(chunk || "")).slice(-4096);
      });
      managedServer.stderr.on("data", (chunk) => {
        stderrBuf = (stderrBuf + String(chunk || "")).slice(-4096);
      });
      managedServer.on("exit", (code, sig) => {
        exitCode = code == null ? 0 : code;
        exitSignal = sig || null;
      });

      const timeoutMs = (Number(srv.timeoutSec) || 40) * 1000;
      const deadline = Date.now() + timeoutMs;
      let isReady = false;
      let localhostFallbackOk = false;
      const altHostUrl = readyUrl.includes("127.0.0.1")
        ? readyUrl.replace("127.0.0.1", "localhost")
        : readyUrl.includes("localhost")
          ? readyUrl.replace("localhost", "127.0.0.1")
          : "";

      while (Date.now() < deadline) {
        if (await probeHttpReady(readyUrl, 1000)) {
          isReady = true;
          break;
        }
        if (altHostUrl && (await probeHttpReady(altHostUrl, 1000))) {
          localhostFallbackOk = readyUrl.includes("127.0.0.1");
          isReady = true;
          const fromHost = readyUrl.includes("127.0.0.1") ? "127.0.0.1" : "localhost";
          const toHost = fromHost === "127.0.0.1" ? "localhost" : "127.0.0.1";
          if (isolatedTask.behavior.url) {
            isolatedTask.behavior.url = isolatedTask.behavior.url.replace(fromHost, toHost);
          }
          if (isolatedTask.behavior.server && isolatedTask.behavior.server.ready) {
            isolatedTask.behavior.server.ready = isolatedTask.behavior.server.ready.replace(fromHost, toHost);
          }
          core.log(ctx, "  behavior " + task.id + ": server merespons di " + toHost + " (dual-stack), URL disesuaikan otomatis");
          break;
        }
        if (exitCode !== null) break;
        await new Promise((r) => setTimeout(r, 350));
      }

      if (!isReady) {
        const detectedBoundUrl = detectBoundUrlFromLogs(stdoutBuf + "\\n" + stderrBuf, freePort || 0);
        const diag = formatServerFailMsg({
          cmd: srv.cmd,
          readyUrl,
          port: freePort || 0,
          pid: managedServer.pid || null,
          exitCode,
          signal: exitSignal,
          stdoutTail: stdoutBuf,
          stderrTail: stderrBuf,
          localhostFallbackOk,
          detectedBoundUrl
        });
        core.log(ctx, "  behavior " + task.id + " GAGAL START SERVER: " + diag);
        return { ok: false, jalan: true, kurang: [diag], hasil: [] };
      }
    }

    let res = await core.runBehavior(ctx, root, isolatedTask);
    if (res && !res.ok) {
      const errJoined = (res.kurang || []).join(" ");
      const isTransientBrowserErr = /browser.*(?:code 0|keluar|tidak memberi target)|devtools|cdp tidak menjawab/i.test(errJoined);
      if (isTransientBrowserErr) {
        core.log(ctx, "  behavior " + task.id + ": browser headless exit/CDP transien terdeteksi — mencoba ulang 1x...");
        await new Promise((r) => setTimeout(r, 1200));
        res = await core.runBehavior(ctx, root, isolatedTask);
      }
      if (res && !res.ok) {
        const finalJoined = (res.kurang || []).join(" ");
        const extra = [];
        if (managedServer) {
          if (stderrBuf.trim()) extra.push("server stderr: " + stderrBuf.trim().slice(-400));
          if (stdoutBuf.trim()) extra.push("server stdout: " + stdoutBuf.trim().slice(-300));
          if (exitCode !== null) extra.push("server exit=" + exitCode + (exitSignal ? " (" + exitSignal + ")" : ""));
        }
        if (/browser|cdp|devtools|websocket|code 0/i.test(finalJoined)) {
          const brProbe = await probeHeadlessBrowserCdp(6000);
          extra.push("diagnostik browser: " + brProbe.summary);
        }
        if (extra.length) {
          core.log(ctx, "  behavior " + task.id + " log diagnostik: " + extra.join(" | "));
          res.kurang = [...(res.kurang || []), ...extra];
        }
      }
    }
    return res;
  } finally {
    if (managedServer) killServerTree(managedServer);
    if (prevPort === undefined) delete process.env.PORT;
    else process.env.PORT = prevPort;
  }
}

${WORKER_GIT}
const withProjectWriter = ${withProjectWriter.toString()};
const reconcileEvidence = ${reconcileEvidence.toString()};
const describeDelivery = ${describeDelivery.toString()};
const shouldRunFullHardGates = ${shouldRunFullHardGates.toString()};
${WORKER_JOBS}

${ADVERSARIAL_REPORT_VALIDATOR_SOURCE}

// Follow the core cadence, but open the turn with explicit obligations. The
// legacy opener also logs a positional range which can be reversed.
function scheduleReview(ctx, task, failedId) {
  const { plan, state, gates } = ctx;
  const next = core.nextTask(plan, failedId
    ? { tasks: { ...state.tasks, [failedId]: { status: "gagal" } } } : state);
  if (next && !next.__blocked && (failedId ||
      (state.sinceFull < (gates.limits.fullEvery || 6) &&
       !(gates.limits.fullAtMilestoneEnd && next.milestone_ref && next.milestone_ref !== task.milestone_ref)))) return;
  const list = plan.tasks.tasks.filter(t => state.tasks[t.id].pendingReview || ctx.evidence.skipped.has(t.id));
  const turn = ctx.evidence.openReview(list.map(t => t.id));
  if (turn) core.log(ctx, turn.id + " dibuka: cek ulang " + turn.coverage.join(", "));
  return turn;
}

function verificationGate(hard, ver, beh, task) {
  return {
    hard: hard.map(({ out, ...row }) => row),
    verify: { status: ver.dilewati ? "skipped" : !ver.jalan ? "unavailable" : ver.ok ? "passed" : "failed",
      pass: ver.dilewati ? null : ver.ok, dilewati: !!ver.dilewati, hasil: ver.hasil, kurang: ver.kurang },
    behavior: { status: beh.dilewati ? "skipped" : beh.lingkungan ? "unavailable" : beh.ok ? "passed" : "failed",
      pass: beh.dilewati || beh.lingkungan ? null : beh.ok, dilewati: !!beh.dilewati, wajib: !!task.behavior || (!!beh.wajib && task.ui !== false),
      hasil: beh.hasil || [], kurang: beh.kurang || [], console: beh.console || [], requests: beh.requests || 0, ms: beh.ms || 0 },
    at: new Date().toISOString()
  };
}

function rejectTask(ctx, id, job, gate, reason) {
  ctx.evidence.retire(id, "failed");
  const s = ctx.state.tasks[id];
  s.note = "ditolak worker: " + reason;
  s.gate = gate;
  s.evidence = { status: "failed", jobId: job.jobId, contract: ctx.evidence.contracts.get(id) };
}

async function executeVerifyJob(root, jobId) {
  const updateJob = patch => locked(root, () => saveJob(root, ownedJob(root, jobId), patch));
  try {
    const { ctx, job, delivery } = beginVerification(root, jobId);
    const { id, verification } = job;
    const isGiliran = Boolean(ctx.state.giliran && (job.isGiliran || id === ctx.state.giliran.id));

    if (isGiliran) {
      const gl = ctx.state.giliran;
      if (!gl || id !== gl.id) {
        updateJob({ status: "rejected", text: "TOLAK " + id + ": giliran aktif sudah berubah." });
        return;
      }
      updateJob({ phase: "hard_gates", progress: "Menjalankan gerbang keras penuh (build + tsc + test)..." });
      const v = String(verification || "").trim();
      const kurang = [];
      const ids = new Set(gl.coverage);
      const scoped = ctx.plan.tasks.tasks.filter(t => ids.has(t.id));
      if (!scoped.length || scoped.length !== gl.coverage.length || ctx.lewatiVerifikasi)
        kurang.push("cakupan cek ulang kosong atau tidak lengkap");
      const { hard, shared } = runHardGatesV2(ctx, root, true, scoped[0]);
      const blok = blockingChecks(hard);
      if (blok.length) kurang.push("gerbang keras merah: " + blok.map((b) => b.id + " -> " + shortText(b.out.replace(/\\s+/g, " "), 300)).join(" | "));

      const cek = [];
      const failed = [];
      const checks = {};
      if (!ctx.lewatiVerifikasi) {
        for (const t of scoped) {
          updateJob({ phase: "reverify:" + t.id, progress: "Memverifikasi ulang " + t.id + "..." });
          const ver = runVerificationV2(ctx, root, t, t === scoped[0] ? shared : undefined);
          const beh = await runBehaviorIsolatedV2(ctx, root, t);
          if (!ver.ok) kurang.push("verification " + t.id + " merah: " + shortText((ver.kurang || []).join(" · "), 300));
          if (!beh.ok) kurang.push("perilaku " + t.id + " merah: " + shortText((beh.kurang || []).join(" · "), 300));
          const gate = checks[t.id] = verificationGate(hard, ver, beh, t);
          const ok = ver.ok && !ver.dilewati && beh.ok && !(gate.behavior.wajib && beh.dilewati) && !blok.length;
          if (!ok) {
            if (!kurang.length) kurang.push("cek wajib belum lulus: " + t.id);
            failed.push({ id: t.id, gate });
          }
          cek.push(t.id + (ok ? "=OK" : "=merah"));
        }
      }

      const commands = hard.concat(Object.values(checks).flatMap(g => g.verify.hasil));
      kurang.push(...reviewErrors(ctx, v, job.candidate, commands));
      if (kurang.length) {
        return publishResult(root, job, false, fresh => {
          const turn = fresh.state.giliran;
          turn.attempt = { jobId, contract: job.contract, candidate: job.candidate, cek, checks };
          turn.tries = (turn.tries || 0) + 1;
          // A peer's contract change must neither mask a mandatory failure nor
          // let an old result veto a different task certificate.
          const matching = failed.filter(({ id }) =>
            fresh.evidence.contracts.get(id) === ctx.evidence.contracts.get(id) &&
            fresh.state.tasks[id]?.evidence?.jobId === ctx.state.tasks[id]?.evidence?.jobId);
          turn.recheck = [...new Set([...(turn.recheck || []), ...matching.map(r => r.id)])];
          turn.note = "ditolak worker: " + shortText(kurang.join(" · "), 600);
          for (const result of matching) rejectTask(fresh, result.id, job, result.gate, turn.note);
          core.log(fresh, id + " mark_done lewat MCP v2: DITOLAK - " + kurang.join(" · "));
          return { status: "rejected", text: "TOLAK " + id + ": " + kurang.join(" · ") + "\\nBetulkan dulu, baru panggil mark_done lagi." };
        });
      }

      updateJob({ phase: "commit", progress: "Menyimpan ledger & auto-commit Git..." });
      const turn = { id, title: "review " + gl.coverage.join(", ") };
      return publishSuccess(root, job, turn, delivery, (fresh, git) => {
        const state = fresh.state;
        state.lastFullMark = gl.to;
        const record = { jobId, at: new Date().toISOString(), gate: id, from: gl.from, to: gl.to, cek, checks,
          coverage: fresh.evidence.coverage(gl.coverage), candidate: job.candidate, contract: job.contract,
          final: state.doneTasks === fresh.plan.tasks.tasks.length, assurance: "declared", out: v };
        record.seal = fresh.evidence.reviewSeal(record);
        state.history.push(record);
        delete state.giliran;
        const kommit = recordDelivery(fresh, turn, record, delivery, git);
        core.log(fresh, id + " mark_done lewat MCP v2: DITERIMA · cek ulang " + cek.join(","));
        return { status: "done", git, text: "ok, " + id + " diterima - deklarasi agen (independensi tidak diautentikasi), gerbang wajib lulus, verification + perilaku dicek ulang worker v2: " + (cek.join(", ") || "-") + kommit + "\\nPeriksa plan_status." };
      });
    }

    // Standard task verification
    const tasks = (ctx.plan.tasks && ctx.plan.tasks.tasks) || [];
    const task = tasks.find((x) => x.id === id);
    if (!task) {
      updateJob({ status: "rejected", phase: "done", text: "task " + id + " tidak ada di plan — tidak mengubah apa pun" });
      return;
    }

    const s = ctx.state.tasks[id] || (ctx.state.tasks[id] = {});
    const sudah = s.status === "selesai";
    const v = String(verification || "").trim();
    const kurang = [];
    if (v.length < 12) kurang.push("verification terlalu pendek (" + v.length + " karakter) — tulis perintah + output aslinya");
    else if (/^(selesai|done|ok|lulus|bersih|kelar|sudah|aman)\\b/i.test(v) && v.length < 40) kurang.push("verification cuma klaim, bukan bukti");

    for (const dep of task.depends_on || []) {
      const ds = ctx.state.tasks[dep];
      if (!ds || ds.status !== "selesai") kurang.push("dependensi belum selesai: " + dep);
    }

    const fullTier = ctx.evidence.fullTiers.has(id) || tasks.every(t => t.id === id || ctx.state.tasks[t.id].status === "selesai");
    updateJob({
      phase: "hard_gates",
      progress: fullTier ? "Menjalankan gerbang keras penuh (build + tsc + test)..." : "Menjalankan gerbang cepat 2-tier (tsc + test)..."
    });
    const { hard, shared } = runHardGatesV2(ctx, root, fullTier, task);
    const blok = blockingChecks(hard);
    if (blok.length) kurang.push("gerbang keras masih merah: " + blok.map((b) => b.id + " -> " + shortText(b.out.replace(/\\s+/g, " "), 300)).join(" | "));

    updateJob({ phase: "verification", progress: "Menjalankan verification task " + id + "..." });
    const ver = ctx.lewatiVerifikasi ? Object.assign({}, core.VERIF_DILEWATI) : runVerificationV2(ctx, root, task, shared);
    if (!ver.ok) kurang.push((ver.kurang || []).join(" · "));

    updateJob({ phase: "behavior", progress: "Menjalankan verifikasi browser terisolasi (dynamic port)..." });
    const beh = ctx.lewatiVerifikasi ? Object.assign({}, core.BEH_DILEWATI) : await runBehaviorIsolatedV2(ctx, root, task);
    if (!beh.ok) kurang.push((beh.kurang || []).join(" · "));

    const head = String(spawnSync("git", ["rev-parse", "--verify", "HEAD"], { cwd: root, encoding: "utf8", windowsHide: true }).stdout || "").trim();
    const files = core.changedFiles(root);
    const priorHead = head && (s.git?.sha === head || ctx.state.history.some(h =>
      h.task === id && h.previous?.evidence?.status === "verified" &&
      h.previous?.git?.status === "committed" && h.previous.git.sha === head));
    if (files && !files.length && !priorHead) {
      kurang.push("tidak ada file yang berubah (working tree bersih, HEAD pun bukan kommit " + id + ")");
    }

    const gate = verificationGate(hard, ver, beh, task);
    if (fullTier) gate.fullContract = ctx.evidence.hardContract;
    if (ver.dilewati || (gate.behavior.wajib && beh.dilewati)) kurang.push("cek wajib dilewati");
    if (kurang.length) {
      return publishResult(root, job, false, fresh => {
        rejectTask(fresh, id, job, gate, kurang.join(" · "));
        core.log(fresh, id + " mark_done lewat MCP v2: DITOLAK - " + kurang.join(" · "));
        return { status: "rejected", text: "TOLAK " + id + ": " + kurang.join(" · ") + "\\nKerjakan dulu beneran, baru panggil mark_done lagi." };
      });
    }

    updateJob({ phase: "commit", progress: "Menyimpan ledger & auto-commit Git..." });
    return publishSuccess(root, job, task, delivery, (fresh, git) => {
      const state = fresh.state;
      const s = state.tasks[id];
      if (s.gate) fresh.evidence.retire(id, "superseded");
      s.status = "selesai";
      s.finishedAt = gate.at;
      s.note =
        "bukti: " + shortText(v, 200) +
        " · gerbang " + hard.map(h => h.id + "=" + h.status).join(",") +
        " · verifikasi worker: " + shortText(core.ringkasVerifikasi(ver), 200) +
        " · " + shortText(core.ringkasBehavior(beh), 200) +
        (files?.length ? " · " + files.length + " file berubah" : "");
      s.gate = gate;
      s.evidence = { status: "verified", jobId, contract: job.contract, seal: fresh.evidence.seal(id, s, jobId) };
      if (!sudah) state.doneTasks++;
      state.sinceFull++;
      s.pendingReview = true;
      state.consecFails = 0;
      state.lastTask = id;
      const giliranBaru = scheduleReview(fresh, task);
      const kommit = recordDelivery(fresh, task, s, delivery, git);
      core.log(fresh, id + " mark_done lewat MCP v2: DITERIMA (" + shortText(v, 120) + ")");
      return { status: "done", git, text:
        "ok, " + id + " selesai - cek wajib tier ini lulus (" + (fullTier ? "full tier" : "fast 2-tier") + "). " + s.note + kommit +
        (giliranBaru
          ? "\\nBERIKUTNYA: " + giliranBaru.id + " - periksa plan_status sebelum mengambil kartu."
          : "\\nPeriksa plan_status sebelum melanjutkan.") };
    });
  } catch (err) {
    locked(root, () => {
      const job = readControl(root, VERIFY_JOB_FILE, null);
      if (job?.jobId === jobId && job.pid === process.pid && job.status === "running")
        stopJob(root, job, String(err.message || err));
    });
  }
}

function isPidAlive(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code !== "ESRCH";
  }
}

function readDiskWorkerVersion(root) {
  try {
    const file = path.join(root, "worker.mjs");
    if (!fs.existsSync(file)) return null;
    const head = fs.readFileSync(file, "utf8").slice(0, 4096);
    const m = /const\\s+WORKER_V2_VERSION\\s*=\\s*"([^"]+)"/.exec(head);
    return m ? m[1] : "legacy";
  } catch {
    return null;
  }
}

function listBlockedTaskIds(ctx) {
  const tasksMap = (ctx && ctx.state && ctx.state.tasks) || {};
  return Object.keys(tasksMap).filter((id) => {
    const st = String((tasksMap[id] && tasksMap[id].status) || "").toLowerCase();
    return st === "terkendala" || st === "blocked" || st === "gagal" || st === "failed";
  });
}

function appendStatusDiagnostics(root, ctx, baseText, delivery) {
  const turn = ctx.state.giliran;
  if (turn?.coverage) baseText = baseText.replace(turn.from + ".." + turn.to, () => turn.coverage.join(", "));
  if (!delivery.canResume || delivery.retryTaskId) baseText = baseText.replace(" · ambil lewat next_task", "");
  const diskVer = readDiskWorkerVersion(root);
  const stale = Boolean(diskVer && diskVer !== WORKER_V2_VERSION);
  const blockedIds = delivery.canResume && !turn ? listBlockedTaskIds(ctx) : [];
  const lines = [
    baseText,
    "Delivery: " + delivery.headline + ". " + delivery.reasonText,
    "GILIRAN diterima: " + delivery.acceptedGiliranCount,
    "",
    "[Worker Diagnostics] aktif=v" + WORKER_V2_VERSION + " (PID " + process.pid + ") · disk=" + (diskVer ? "v" + diskVer : "tidak ditemukan") +
      (stale ? " · PERINGATAN: worker di RAM lebih lama dari file di disk! Reload Window saja belum tentu mengganti proses MCP — matikan proses PID " + process.pid + " atau toggle off/on MCP connector di IDE." : " · cocok")
  ];
  const { state, sesi } = ctx;
  const limits = ctx.gates.limits;
  lines.push("Run " + state.runId + " | " + (sesi.kerja + sesi.agentCalls) + "/" + (limits.maxCallsPerRun ?? "tanpa batas") +
    " | total " + (state.calls + state.mcpCalls) + "/" + (limits.maxCalls ?? "tanpa batas") +
    " (Worker " + state.mcpCalls + ", agen " + state.calls + "). Tagihan provider eksternal tidak diketahui.");
  if (state.mcpCallsAtRunStart == null) lines.push("Ledger lama: tanpa batas awal run, semua panggilan tercatat dihitung. Riwayat bisa tidak lengkap.");
  if (state.lastDispatch) lines.push("Otorisasi terakhir " + state.lastDispatch.id + " #" + state.lastDispatch.call +
    " (run " + state.lastDispatch.runId + "). Penerimaan kartu oleh klien tidak dapat dipastikan.");
  for (const [id, entry] of Object.entries(ctx.state.tasks)) {
    if (entry.evidence && entry.evidence.status !== "verified") lines.push(id + " - bukti: " + entry.evidence.status);
    if (entry.pendingReview) lines.push(id + " - menunggu review penuh");
    if (ctx.evidence.skipped.has(id)) lines.push(id + " - BLOCKED: review dilewati manusia, belum disetujui");
  }
  if (halted(ctx)) lines.push("BERHENTI: perlu keputusan manusia melalui giliran --ulang atau --lewati.");
  if (blockedIds.length > 0) {
    lines.push(
      "[Blocked Tasks] " + blockedIds.join(", ") + " berstatus terkendala/gagal. next_task berhenti sesuai kontrak, tetapi kamu bisa langsung panggil retry_blocked({ id: \\"" + blockedIds[0] + "\\" }) atau mark_done({ id: \\"" + blockedIds[0] + "\\", verification: \\"...\\" }) tanpa mengulang task yang sudah selesai."
    );
  }
  return lines.join("\\n");
}

function retryBlockedTaskOnDisk(root, taskId) {
  return withLedger(root, (ctx, job) => {
    if (halted(ctx) || job?.status === "running")
      return { ok: false, message: "TOLAK: retry memerlukan task gagal/terkendala tanpa verifikasi aktif atau penghentian manusia." };
    return retryBlocked(ctx, taskId);
  });
}

function retryBlocked(ctx, taskId) {
  const id = typeof taskId === "string" ? taskId.trim() : "";
  if (!id) return { ok: false, message: "Sebutkan ID task (mis. T-008)." };
  const task = ctx.plan.tasks.tasks.find((t) => t.id === id);
  if (!task) return { ok: false, message: "Task " + id + " tidak ditemukan di plan.json." };
  if (!listBlockedTaskIds(ctx).includes(id)) return { ok: false, message: "TOLAK: " + id + " tidak gagal atau terkendala." };
  const entry = ctx.state.tasks[id];
  const prevStatus = String(entry.status || "belum mulai");
  entry.status = "dikerjakan";
  entry.note = (entry.note ? entry.note + " | " : "") + "Dibuka ulang untuk retry (" + new Date().toISOString() + ")";
  if ((ctx.state.consecFails || 0) > 0) ctx.state.consecFails = 0;
  core.saveCtx(ctx);
  core.log(ctx, id + " dibuka ulang (retry_blocked dari status '" + prevStatus + "')");
  return {
    ok: true,
    task,
    prevStatus,
    message:
      "ok, " + id + " (" + task.title + ") dibuka ulang dari status '" + prevStatus + "' -> 'dikerjakan' (semua file & commit sebelumnya tetap aman).\\n" +
      "Langkah berikutnya: jalankan verifikasi lalu panggil mark_done({ id: \\"" + id + "\\", verification: \\"<bukti>\\" })."
  };
}

async function runDoctorV2(root, opts) {
  const skipServerProbe = opts?.skipServerProbe;
  const checks = [];
  const hasCore = fs.existsSync(path.join(root, ".planforge", "worker-core.mjs"));
  const hasWorker = fs.existsSync(path.join(root, "worker.mjs"));
  const hasPlan = fs.existsSync(path.join(root, ".planforge", "plan.json"));

  const projectMcpFiles = [
    ".codex/config.toml",
    ".agents/mcp_config.json",
    ".mcp.json",
    ".cursor/mcp.json",
    ".vscode/mcp.json",
    "opencode.json"
  ].filter((rel) => fs.existsSync(path.join(root, rel)));
  const homeInfo = resolveHomeDirSafe();
  const globalRouterPath = homeInfo.resolved ? path.join(homeInfo.homeDir, ".planforge", "global-mcp.mjs") : "";
  const hasGlobalMcp = Boolean(globalRouterPath && fs.existsSync(globalRouterPath));
  const mcpState = projectMcpFiles.length
    ? "OK (project MCP: " + projectMcpFiles.join(", ") + (hasGlobalMcp ? " + Global MCP" : "") + ")"
    : hasGlobalMcp
      ? "OK (Global MCP router aktif di ~/.planforge/global-mcp.mjs)"
      : "PERHATIAN (belum ada config MCP proyek maupun Global MCP — gunakan mode CLI atau 1-Klik Connect)";
  checks.push(
    "1. Koneksi MCP & File Proyek: " + mcpState +
      " · worker.mjs=" + (hasWorker ? "OK" : "MISSING") +
      ", worker-core.mjs=" + (hasCore ? "OK" : "MISSING") +
      ", plan.json=" + (hasPlan ? "OK" : "MISSING")
  );

  const diskVer = readDiskWorkerVersion(root);
  const verMatch = !diskVer || diskVer === WORKER_V2_VERSION;
  checks.push(
    "2. Worker Aktif vs Disk: aktif=v" + WORKER_V2_VERSION + " (PID " + process.pid + "), disk=" + (diskVer ? "v" + diskVer : "-") +
      (verMatch ? " -> OK" : " -> STALE (Reload Window saja belum tentu mengganti proses lama — matikan PID " + process.pid + " lalu toggle off/on MCP connector di IDE)")
  );

  const ctx = hasPlan ? withLedger(root, ctx => ctx) : null;
  const sampleBehaviorTask = ctx?.plan.tasks.tasks.find(t => typeof t.behavior?.server?.cmd === "string" && t.behavior.server.cmd.trim());
  const server = sampleBehaviorTask ? sampleBehaviorTask.id + " behavior.server.cmd" : "tidak ada behavior.server.cmd di plan.json";
  const freePort = await findFreePort();
  if (!freePort) {
    checks.push("3. Server Dev & Port Dinamis: GAGAL (" + server + ", tidak bisa bind port ephemeral di 127.0.0.1)");
  } else {
    if (skipServerProbe || !sampleBehaviorTask) {
      checks.push(
        "3. Server Dev & Port Dinamis: OK (port ephemeral " + freePort + " di 127.0.0.1 siap" +
          "; " + server + (sampleBehaviorTask ? "; live probe dilewati (" + skipServerProbe + ")" : "") + ")"
      );
    } else {
      const isolated = rewriteBehaviorPort(sampleBehaviorTask.behavior, freePort);
      const srvCmd = isolated && isolated.server && isolated.server.cmd;
      const readyUrl = (isolated && isolated.server && isolated.server.ready) || (isolated && isolated.url) || ("http://127.0.0.1:" + freePort + "/");
      let probeProc = null;
      let sOut = "";
      let sErr = "";
      let sExit = null;
      let sSig = null;
      try {
        probeProc = spawn(srvCmd, {
          cwd: root,
          shell: true,
          stdio: ["ignore", "pipe", "pipe"],
          detached: process.platform !== "win32",
          windowsHide: true,
          env: { ...process.env, PORT: String(freePort) }
        });
        probeProc.on("error", err => { sErr = err.message; sExit = -1; });
        probeProc.stdout.on("data", (d) => { sOut = (sOut + String(d)).slice(-2048); });
        probeProc.stderr.on("data", (d) => { sErr = (sErr + String(d)).slice(-2048); });
        probeProc.on("exit", (c, sig) => { sExit = c == null ? 0 : c; sSig = sig || null; });
        const altUrl = readyUrl.includes("127.0.0.1") ? readyUrl.replace("127.0.0.1", "localhost") : readyUrl.replace("localhost", "127.0.0.1");
        const deadline = Date.now() + 12000;
        let okUrl = "";
        while (Date.now() < deadline) {
          if (await probeHttpReady(readyUrl, 900)) { okUrl = readyUrl; break; }
          if (altUrl && altUrl !== readyUrl && (await probeHttpReady(altUrl, 900))) { okUrl = altUrl; break; }
          if (sExit !== null) break;
          await new Promise((r) => setTimeout(r, 300));
        }
        if (okUrl) {
          checks.push("3. Server Dev & Port Dinamis: OK (\`" + shortText(srvCmd, 60) + "\` merespons HTTP di " + okUrl + ")");
        } else {
          const bound = detectBoundUrlFromLogs(sOut + "\\n" + sErr, freePort);
          const failMsg = formatServerFailMsg({
            cmd: srvCmd,
            readyUrl,
            port: freePort,
            pid: probeProc.pid || null,
            exitCode: sExit,
            signal: sSig,
            stdoutTail: sOut,
            stderrTail: sErr,
            detectedBoundUrl: bound
          });
          checks.push("3. Server Dev & Port Dinamis: GAGAL (" + failMsg + ")");
        }
      } catch (err) {
        checks.push("3. Server Dev & Port Dinamis: ERROR (" + (err instanceof Error ? err.message : String(err)) + ")");
      } finally {
        killServerTree(probeProc);
      }
    }
  }

  const brProbe = await probeHeadlessBrowserCdp(10000);
  checks.push("4. Browser Headless/CDP: " + brProbe.summary);

  const blockedIds = ctx ? listBlockedTaskIds(ctx) : [];
  if (blockedIds.length > 0) {
    checks.push("5. Task Terkendala: " + blockedIds.join(", ") + " -> gunakan retry_blocked({ id: \\"" + blockedIds[0] + "\\" }) setelah masalah beres.");
  }

  return checks.join("\\n");
}

function normalizeFsCompare(p) {
  let s = String(p || "").trim().replace(/\\\\/g, "/");
  if (s.startsWith("//?/")) s = s.slice(4);
  if (!s) return "";
  try {
    s = path.resolve(s).replace(/\\\\/g, "/");
  } catch {}
  s = s.replace(/\\/+$/, "");
  return process.platform === "win32" ? s.toLowerCase() : s;
}

function resolveHomeDirSafe(overrideHome) {
  if (overrideHome && String(overrideHome).trim()) {
    return { homeDir: path.resolve(String(overrideHome).trim()), resolved: true, source: "override" };
  }
  try {
    const h = os.homedir();
    if (h && String(h).trim()) return { homeDir: String(h).trim(), resolved: true, source: "os.homedir" };
  } catch {}
  const envHome =
    process.env.USERPROFILE ||
    process.env.HOME ||
    (process.env.HOMEDRIVE && process.env.HOMEPATH ? process.env.HOMEDRIVE + process.env.HOMEPATH : "");
  if (envHome && String(envHome).trim()) {
    return { homeDir: String(envHome).trim(), resolved: true, source: "env" };
  }
  return { homeDir: "", resolved: false, source: "missing" };
}

function parseTomlDoubleString(inner) {
  try {
    return JSON.parse('"' + inner + '"');
  } catch {
    return inner;
  }
}

function parseTomlArrayStrings(raw) {
  const out = [];
  const re = /"((?:[^"\\\\]|\\\\.)*)"|'([^']*)'/g;
  let m;
  while ((m = re.exec(String(raw || ""))) !== null) {
    out.push(m[1] !== undefined ? parseTomlDoubleString(m[1]) : m[2]);
  }
  return out;
}

function parseCodexTomlConfig(raw) {
  const servers = [];
  const projects = [];
  const toolApprovals = [];
  const lines = String(raw || "").split(/\\r?\\n/);
  let currentServer = null;
  let currentProject = null;
  let currentToolApproval = null;
  let collectingArgs = false;
  let argsBuf = "";

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    if (collectingArgs && currentServer) {
      const closeIdx = line.indexOf("]");
      if (closeIdx >= 0) {
        argsBuf += " " + line.slice(0, closeIdx);
        currentServer.args = parseTomlArrayStrings(argsBuf);
        collectingArgs = false;
        argsBuf = "";
      } else {
        argsBuf += " " + line;
      }
      continue;
    }

    const secMatch = /^\\s*\\[(.+)\\]\\s*(?:#.*)?$/.exec(line);
    if (secMatch) {
      const header = secMatch[1].trim();
      currentServer = null;
      currentProject = null;
      currentToolApproval = null;
      const toolMatch = /^mcp_servers\\.(?:"((?:[^"\\\\]|\\\\.)+)"|'([^']+)'|([A-Za-z0-9_-]+))\\.tools\\.(?:"((?:[^"\\\\]|\\\\.)+)"|'([^']+)'|([A-Za-z0-9_-]+))$/.exec(header);
      if (toolMatch) {
        const srv = toolMatch[1] !== undefined ? parseTomlDoubleString(toolMatch[1]) : (toolMatch[2] || toolMatch[3]);
        const tool = toolMatch[4] !== undefined ? parseTomlDoubleString(toolMatch[4]) : (toolMatch[5] || toolMatch[6]);
        currentToolApproval = { serverName: srv, toolName: tool, approvalMode: "" };
        toolApprovals.push(currentToolApproval);
        continue;
      }
      const mcpMatch = /^mcp_servers\\.(?:"((?:[^"\\\\]|\\\\.)+)"|'([^']+)'|([A-Za-z0-9_-]+))$/.exec(header);
      if (mcpMatch) {
        const name = mcpMatch[1] !== undefined ? parseTomlDoubleString(mcpMatch[1]) : (mcpMatch[2] || mcpMatch[3]);
        currentServer = { serverName: name, command: "", args: [] };
        servers.push(currentServer);
        continue;
      }
      const projMatch = /^projects\\.(?:"((?:[^"\\\\]|\\\\.)+)"|'([^']+)')$/.exec(header);
      if (projMatch) {
        const key = projMatch[1] !== undefined ? parseTomlDoubleString(projMatch[1]) : projMatch[2];
        currentProject = { key, trustLevel: "" };
        projects.push(currentProject);
      }
      continue;
    }

    if (currentServer) {
      const cmdMatch = /^command\\s*=\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|'([^']*)')/.exec(line);
      if (cmdMatch) {
        currentServer.command = cmdMatch[1] !== undefined ? parseTomlDoubleString(cmdMatch[1]) : cmdMatch[2];
        continue;
      }
      const argsStart = /^args\\s*=\\s*\\[(.*)$/.exec(line);
      if (argsStart) {
        const rest = argsStart[1];
        const closeIdx = rest.indexOf("]");
        if (closeIdx >= 0) {
          currentServer.args = parseTomlArrayStrings(rest.slice(0, closeIdx));
        } else {
          collectingArgs = true;
          argsBuf = rest;
        }
      }
      continue;
    }

    if (currentProject) {
      const trustMatch = /^trust_level\\s*=\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|'([^']*)')/.exec(line);
      if (trustMatch) {
        currentProject.trustLevel = trustMatch[1] !== undefined ? parseTomlDoubleString(trustMatch[1]) : trustMatch[2];
      }
      continue;
    }

    if (currentToolApproval) {
      const appMatch = /^approval_mode\\s*=\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|'([^']*)')/.exec(line);
      if (appMatch) {
        currentToolApproval.approvalMode = appMatch[1] !== undefined ? parseTomlDoubleString(appMatch[1]) : appMatch[2];
      }
    }
  }

  return { servers, projects, toolApprovals };
}

function extractTargetScriptFromArgs(args, baseDir) {
  const list = Array.isArray(args) ? args : [];
  for (const rawTok of list) {
    const tok = String(rawTok || "").trim();
    if (/\\.(?:mjs|cjs|js)$/i.test(tok)) {
      if (path.isAbsolute(tok) || /^[A-Za-z]:[\\\\/]/.test(tok)) return tok;
      return baseDir ? path.resolve(baseDir, tok) : tok;
    }
  }
  return null;
}

function isPlanforgeMcpEntry(name, command, args) {
  if (/^planforge/i.test(String(name || ""))) return true;
  const hay = [String(command || ""), ...(Array.isArray(args) ? args.map(String) : [])].join(" ").toLowerCase();
  return hay.includes("worker.mjs") || hay.includes("global-mcp.mjs") || hay.includes("planforge");
}

function parseJsonMcpConfigEntries(filePath, shape, scope, agentKey, root) {
  const out = [];
  if (!fs.existsSync(filePath)) return out;
  let obj = null;
  try {
    obj = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    out.push({
      scope,
      agentKey,
      path: filePath,
      serverName: "(json-invalid)",
      command: "",
      args: [],
      targetScript: null,
      scriptExists: false,
      parseError: err instanceof Error ? err.message : String(err)
    });
    return out;
  }
  if (!obj || typeof obj !== "object") return out;
  let map = null;
  if (shape === "servers") map = obj.servers;
  else if (shape === "opencode") map = (obj.mcp && obj.mcp.servers) || obj.mcp;
  else map = obj.mcpServers || obj.servers;
  if (!map || typeof map !== "object") return out;

  for (const [serverName, rawSpec] of Object.entries(map)) {
    if (!rawSpec || typeof rawSpec !== "object") continue;
    let command = "";
    let args = [];
    if (Array.isArray(rawSpec.command)) {
      command = String(rawSpec.command[0] || "");
      args = rawSpec.command.slice(1).map(String);
    } else {
      command = String(rawSpec.command || "");
      args = Array.isArray(rawSpec.args) ? rawSpec.args.map(String) : [];
    }
    if (!isPlanforgeMcpEntry(serverName, command, args)) continue;
    const targetScript = extractTargetScriptFromArgs(args, scope === "local" ? root : path.dirname(filePath));
    out.push({
      scope,
      agentKey,
      path: filePath,
      serverName,
      command,
      args,
      targetScript,
      scriptExists: Boolean(targetScript && fs.existsSync(targetScript)),
      parseError: null
    });
  }
  return out;
}

function resolveVscodeGlobalMcpPath(homeDir) {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(homeDir, "AppData", "Roaming");
    return path.join(appData, "Code", "User", "mcp.json");
  }
  if (process.platform === "darwin") {
    return path.join(homeDir, "Library", "Application Support", "Code", "User", "mcp.json");
  }
  return path.join(homeDir, ".config", "Code", "User", "mcp.json");
}

function probeMcpServerHandshake(spec) {
  const REQUIRED_TOOLS = ["plan_status", "audit_plan", "next_task", "mark_done", "verify_status"];
  const t0 = Date.now();
  if (!spec.scriptPath || !fs.existsSync(spec.scriptPath)) {
    return Promise.resolve({
      label: spec.label,
      scope: spec.scope,
      scriptPath: spec.scriptPath || "",
      args: spec.args || [],
      scriptExists: false,
      started: false,
      handshakeOk: false,
      latencyMs: 0,
      serverName: null,
      serverVersion: null,
      toolCount: 0,
      tools: [],
      missingRequiredTools: REQUIRED_TOOLS,
      exitCode: null,
      error: "File server MCP tidak ditemukan di disk: " + (spec.scriptPath || "(kosong)")
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    let started = false;
    let initOk = false;
    let serverName = null;
    let serverVersion = null;
    let stderrTail = "";
    let stdoutBuf = "";
    let exitCode = null;
    let proc = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { if (proc && proc.stdin && !proc.stdin.destroyed) proc.stdin.end(); } catch {}
      try { if (proc && !proc.killed) proc.kill(); } catch {}
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({
        label: spec.label,
        scope: spec.scope,
        scriptPath: spec.scriptPath,
        args: spec.args,
        scriptExists: true,
        started,
        handshakeOk: false,
        latencyMs: Date.now() - t0,
        serverName,
        serverVersion,
        toolCount: 0,
        tools: [],
        missingRequiredTools: REQUIRED_TOOLS,
        exitCode,
        error: "Timeout handshake MCP (8 detik)" + (stderrTail.trim() ? " | stderr: " + shortText(stderrTail, 240) : "")
      });
    }, 8000);

    try {
      proc = spawn(process.execPath, spec.args, {
        cwd: spec.cwd,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true
      });
      started = Boolean(proc && proc.pid);
    } catch (err) {
      finish({
        label: spec.label,
        scope: spec.scope,
        scriptPath: spec.scriptPath,
        args: spec.args,
        scriptExists: true,
        started: false,
        handshakeOk: false,
        latencyMs: Date.now() - t0,
        serverName: null,
        serverVersion: null,
        toolCount: 0,
        tools: [],
        missingRequiredTools: REQUIRED_TOOLS,
        exitCode: null,
        error: "Gagal spawn Node MCP server: " + (err instanceof Error ? err.message : String(err))
      });
      return;
    }

    proc.stderr.setEncoding("utf8");
    proc.stderr.on("data", (d) => {
      stderrTail = (stderrTail + String(d)).slice(-1024);
    });

    proc.on("error", (err) => {
      finish({
        label: spec.label,
        scope: spec.scope,
        scriptPath: spec.scriptPath,
        args: spec.args,
        scriptExists: true,
        started,
        handshakeOk: false,
        latencyMs: Date.now() - t0,
        serverName,
        serverVersion,
        toolCount: 0,
        tools: [],
        missingRequiredTools: REQUIRED_TOOLS,
        exitCode,
        error: "Error proses MCP: " + (err instanceof Error ? err.message : String(err))
      });
    });

    proc.on("exit", (code) => {
      exitCode = code == null ? 0 : code;
      if (!settled) {
        finish({
          label: spec.label,
          scope: spec.scope,
          scriptPath: spec.scriptPath,
          args: spec.args,
          scriptExists: true,
          started,
          handshakeOk: false,
          latencyMs: Date.now() - t0,
          serverName,
          serverVersion,
          toolCount: 0,
          tools: [],
          missingRequiredTools: REQUIRED_TOOLS,
          exitCode,
          error:
            "Server MCP berhenti sebelum handshake selesai (exit=" + exitCode + ")" +
            (stderrTail.trim() ? " | stderr: " + shortText(stderrTail, 240) : "")
        });
      }
    });

    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk) => {
      stdoutBuf += String(chunk);
      let idx;
      while ((idx = stdoutBuf.indexOf("\\n")) >= 0) {
        const line = stdoutBuf.slice(0, idx).trim();
        stdoutBuf = stdoutBuf.slice(idx + 1);
        if (!line || !line.startsWith("{")) continue;
        let msg = null;
        try { msg = JSON.parse(line); } catch { continue; }
        if (!msg || typeof msg !== "object") continue;

        if (Number(msg.id) === 1) {
          if (msg.error) {
            finish({
              label: spec.label,
              scope: spec.scope,
              scriptPath: spec.scriptPath,
              args: spec.args,
              scriptExists: true,
              started,
              handshakeOk: false,
              latencyMs: Date.now() - t0,
              serverName: null,
              serverVersion: null,
              toolCount: 0,
              tools: [],
              missingRequiredTools: REQUIRED_TOOLS,
              exitCode,
              error: "Handshake initialize ditolak: " + (msg.error.message || JSON.stringify(msg.error))
            });
            return;
          }
          initOk = true;
          const info = (msg.result && msg.result.serverInfo) || {};
          serverName = info.name ? String(info.name) : null;
          serverVersion = info.version ? String(info.version) : null;
          try {
            proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\\n");
            proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }) + "\\n");
          } catch {}
        } else if (Number(msg.id) === 2) {
          if (msg.error) {
            finish({
              label: spec.label,
              scope: spec.scope,
              scriptPath: spec.scriptPath,
              args: spec.args,
              scriptExists: true,
              started,
              handshakeOk: false,
              latencyMs: Date.now() - t0,
              serverName,
              serverVersion,
              toolCount: 0,
              tools: [],
              missingRequiredTools: REQUIRED_TOOLS,
              exitCode,
              error: "tools/list gagal: " + (msg.error.message || JSON.stringify(msg.error))
            });
            return;
          }
          const rawTools = (msg.result && Array.isArray(msg.result.tools)) ? msg.result.tools : [];
          const tools = rawTools.map((t) => String(t && t.name || "")).filter(Boolean);
          const missingRequiredTools = REQUIRED_TOOLS.filter((req) => !tools.includes(req));
          finish({
            label: spec.label,
            scope: spec.scope,
            scriptPath: spec.scriptPath,
            args: spec.args,
            scriptExists: true,
            started,
            handshakeOk: initOk && missingRequiredTools.length === 0,
            latencyMs: Date.now() - t0,
            serverName,
            serverVersion,
            toolCount: tools.length,
            tools,
            missingRequiredTools,
            exitCode: 0,
            error:
              missingRequiredTools.length > 0
                ? "Tool wajib tidak ditemukan di tools/list: " + missingRequiredTools.join(", ")
                : null
          });
          return;
        }
      }
    });

    try {
      proc.stdin.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2024-11-05",
            capabilities: {},
            clientInfo: { name: "planforge-mcp-check", version: WORKER_V2_VERSION }
          }
        }) + "\\n"
      );
    } catch (err) {
      finish({
        label: spec.label,
        scope: spec.scope,
        scriptPath: spec.scriptPath,
        args: spec.args,
        scriptExists: true,
        started,
        handshakeOk: false,
        latencyMs: Date.now() - t0,
        serverName: null,
        serverVersion: null,
        toolCount: 0,
        tools: [],
        missingRequiredTools: REQUIRED_TOOLS,
        exitCode,
        error: "Gagal menulis initialize ke stdin server MCP: " + (err instanceof Error ? err.message : String(err))
      });
    }
  });
}

async function runMcpCheckV2(root, opts) {
  const agentFilter = opts && opts.agentKey ? String(opts.agentKey).trim().toLowerCase() : "";
  const overrideHome = opts && opts.homeOverride ? String(opts.homeOverride).trim() : "";
  const homeInfo = resolveHomeDirSafe(overrideHome);
  const codexHomeDir = overrideHome
    ? path.join(homeInfo.homeDir, ".codex")
    : process.env.CODEX_HOME
      ? path.resolve(process.env.CODEX_HOME)
      : homeInfo.resolved
        ? path.join(homeInfo.homeDir, ".codex")
        : "";

  const configs = [];
  const codexToolApprovalEntries = [];
  const normRoot = normalizeFsCompare(root);

  // 1. Inspect local project MCP configs
  const localCodexPath = path.join(root, ".codex", "config.toml");
  if (fs.existsSync(localCodexPath)) {
    try {
      const parsedToml = parseCodexTomlConfig(fs.readFileSync(localCodexPath, "utf8"));
      for (const a of parsedToml.toolApprovals || []) {
        if (/^planforge/i.test(String(a.serverName || ""))) codexToolApprovalEntries.push(a);
      }
      for (const s of parsedToml.servers) {
        if (!isPlanforgeMcpEntry(s.serverName, s.command, s.args)) continue;
        const targetScript = extractTargetScriptFromArgs(s.args, root);
        configs.push({
          scope: "local",
          agentKey: "codex",
          path: localCodexPath,
          serverName: s.serverName,
          command: s.command,
          args: s.args,
          targetScript,
          scriptExists: Boolean(targetScript && fs.existsSync(targetScript)),
          parseError: null
        });
      }
    } catch (err) {
      configs.push({
        scope: "local",
        agentKey: "codex",
        path: localCodexPath,
        serverName: "(toml-invalid)",
        command: "",
        args: [],
        targetScript: null,
        scriptExists: false,
        parseError: err instanceof Error ? err.message : String(err)
      });
    }
  }

  const localJsonSpecs = [
    { agentKey: "claude", rel: ".mcp.json", shape: "mcpServers" },
    { agentKey: "cursor", rel: ".cursor/mcp.json", shape: "mcpServers" },
    { agentKey: "vscode", rel: ".vscode/mcp.json", shape: "servers" },
    { agentKey: "opencode", rel: "opencode.json", shape: "opencode" },
    { agentKey: "agy", rel: ".agents/mcp_config.json", shape: "mcpServers" }
  ];
  for (const spec of localJsonSpecs) {
    configs.push(...parseJsonMcpConfigEntries(path.join(root, spec.rel), spec.shape, "local", spec.agentKey, root));
  }

  // 2. Inspect global MCP configs + read-only Codex trust_level
  const globalCodexPath = codexHomeDir ? path.join(codexHomeDir, "config.toml") : "";
  const codexTrust = {
    globalConfigPath: globalCodexPath,
    globalConfigExists: Boolean(globalCodexPath && fs.existsSync(globalCodexPath)),
    trusted: null,
    matchedKey: null,
    note: ""
  };

  if (globalCodexPath && fs.existsSync(globalCodexPath)) {
    try {
      const parsedToml = parseCodexTomlConfig(fs.readFileSync(globalCodexPath, "utf8"));
      for (const a of parsedToml.toolApprovals || []) {
        if (/^planforge/i.test(String(a.serverName || ""))) codexToolApprovalEntries.push(a);
      }
      for (const s of parsedToml.servers) {
        if (!isPlanforgeMcpEntry(s.serverName, s.command, s.args)) continue;
        const targetScript = extractTargetScriptFromArgs(s.args, codexHomeDir);
        configs.push({
          scope: "global",
          agentKey: "codex",
          path: globalCodexPath,
          serverName: s.serverName,
          command: s.command,
          args: s.args,
          targetScript,
          scriptExists: Boolean(targetScript && fs.existsSync(targetScript)),
          parseError: null
        });
      }
      const matchedProj = parsedToml.projects.find((p) => normalizeFsCompare(p.key) === normRoot);
      if (matchedProj) {
        codexTrust.matchedKey = matchedProj.key;
        codexTrust.trusted = String(matchedProj.trustLevel || "").toLowerCase() === "trusted";
        codexTrust.note = codexTrust.trusted
          ? "Folder proyek tercatat trusted di " + globalCodexPath + "."
          : "Folder proyek tercatat dengan trust_level='" + (matchedProj.trustLevel || "kosong") + "' di " + globalCodexPath + "; Codex mungkin tidak memuat .codex/config.toml proyek.";
      } else {
        codexTrust.trusted = false;
        codexTrust.note =
          "Folder proyek belum memiliki entri trust_level='trusted' di " + globalCodexPath +
          ". Jika memakai .codex/config.toml lokal, tandai folder sebagai trusted di Codex (atau pakai Global MCP / mode CLI).";
      }
    } catch (err) {
      codexTrust.note = "Gagal membaca " + globalCodexPath + ": " + (err instanceof Error ? err.message : String(err));
    }
  } else if (!homeInfo.resolved && !process.env.CODEX_HOME) {
    codexTrust.note =
      "HOME/USERPROFILE dan CODEX_HOME tidak tersedia di lingkungan terminal ini, sehingga ~/.codex/config.toml tidak dapat diperiksa.";
  } else {
    codexTrust.note =
      "~/.codex/config.toml belum ditemukan (normal jika kamu belum memasang Global MCP Codex atau hanya memakai mode CLI).";
  }

  if (homeInfo.resolved) {
    const globalJsonSpecs = [
      { agentKey: "agy", abs: path.join(homeInfo.homeDir, ".gemini", "antigravity", "mcp_config.json"), shape: "mcpServers" },
      { agentKey: "cursor", abs: path.join(homeInfo.homeDir, ".cursor", "mcp.json"), shape: "mcpServers" },
      { agentKey: "claude", abs: path.join(homeInfo.homeDir, ".claude.json"), shape: "mcpServers" },
      { agentKey: "windsurf", abs: path.join(homeInfo.homeDir, ".codeium", "windsurf", "mcp_config.json"), shape: "mcpServers" },
      { agentKey: "opencode", abs: path.join(homeInfo.homeDir, ".config", "opencode", "opencode.json"), shape: "opencode" },
      { agentKey: "vscode", abs: resolveVscodeGlobalMcpPath(homeInfo.homeDir), shape: "servers" }
    ];
    for (const spec of globalJsonSpecs) {
      configs.push(...parseJsonMcpConfigEntries(spec.abs, spec.shape, "global", spec.agentKey, root));
    }
  }

  const visibleConfigs = agentFilter
    ? configs.filter((c) => c.agentKey === agentFilter)
    : configs;

  // 3. Detect local vs global override conflicts & stale cross-project targets
  const conflicts = [];
  const locals = visibleConfigs.filter((c) => c.scope === "local" && !c.parseError);
  const globals = visibleConfigs.filter((c) => c.scope === "global" && !c.parseError);
  for (const loc of locals) {
    for (const glob of globals) {
      if (loc.agentKey !== glob.agentKey) continue;
      if (loc.serverName.toLowerCase() !== glob.serverName.toLowerCase()) continue;
      const locTarget = normalizeFsCompare(loc.targetScript || "");
      const globTarget = normalizeFsCompare(glob.targetScript || "");
      if (locTarget !== globTarget) {
        conflicts.push({
          agentKey: loc.agentKey,
          serverName: loc.serverName,
          localPath: loc.path,
          globalPath: glob.path,
          localTarget: loc.targetScript || "(kosong)",
          globalTarget: glob.targetScript || "(kosong)",
          message:
            "Konflik konfigurasi MCP '" + loc.serverName + "' (" + loc.agentKey + "): config lokal (" + loc.path +
            " -> " + (loc.targetScript || "-") + ") berbeda dan berpotensi menimpa config global (" + glob.path +
            " -> " + (glob.targetScript || "-") + "). Pilih 1 sumber saja (Global MCP ATAU Project MCP) lalu hapus entri yang tidak dipakai."
        });
      }
    }
    if (loc.targetScript && /worker\\.mjs$/i.test(loc.targetScript)) {
      const expectedLocal = normalizeFsCompare(path.join(root, "worker.mjs"));
      if (normalizeFsCompare(loc.targetScript) !== expectedLocal) {
        conflicts.push({
          agentKey: loc.agentKey,
          serverName: loc.serverName,
          localPath: loc.path,
          globalPath: path.join(root, "worker.mjs"),
          localTarget: loc.targetScript,
          globalTarget: path.join(root, "worker.mjs"),
          message:
            "Config MCP lokal (" + loc.path + ") menunjuk worker.mjs di folder lain (" + loc.targetScript +
            "), bukan folder proyek ini (" + path.join(root, "worker.mjs") + "). Jalankan 1-Klik Connect ulang."
        });
      }
    }
  }

  // 4. Layer 2: Real spawn & JSON-RPC MCP handshake probes
  const probeSpecs = [];
  const seenProbeKeys = new Set();
  const addProbe = (spec) => {
    const k = normalizeFsCompare(spec.scriptPath) + "|" + spec.args.join("|");
    if (seenProbeKeys.has(k)) return;
    seenProbeKeys.add(k);
    probeSpecs.push(spec);
  };

  const localWorkerPath = path.join(root, "worker.mjs");
  if (fs.existsSync(localWorkerPath)) {
    addProbe({
      label: "Worker MCP Proyek (worker.mjs)",
      scope: "local",
      scriptPath: localWorkerPath,
      args: [localWorkerPath, "mcp", "--dir", root],
      cwd: root
    });
  }

  for (const cfg of visibleConfigs) {
    if (cfg.parseError || !cfg.targetScript) continue;
    const isLocalSelf = normalizeFsCompare(cfg.targetScript) === normalizeFsCompare(localWorkerPath);
    if (isLocalSelf) continue;
    const resolvedArgs = cfg.args.map((a) => {
      if (cfg.scope === "local" && /\\.(?:mjs|cjs|js)$/i.test(a) && !path.isAbsolute(a)) {
        return path.resolve(root, a);
      }
      return a;
    });
    addProbe({
      label:
        cfg.scope === "global"
          ? "Global MCP Router (" + path.basename(cfg.targetScript) + ")"
          : "Config MCP Lokal (" + cfg.agentKey + ": " + cfg.serverName + ")",
      scope: cfg.scope,
      scriptPath: cfg.targetScript,
      args: resolvedArgs.length ? resolvedArgs : [cfg.targetScript],
      cwd: root
    });
  }

  if (homeInfo.resolved) {
    const defaultGlobalRouter = path.join(homeInfo.homeDir, ".planforge", "global-mcp.mjs");
    if (fs.existsSync(defaultGlobalRouter)) {
      addProbe({
        label: "Global MCP Router (global-mcp.mjs)",
        scope: "global",
        scriptPath: defaultGlobalRouter,
        args: [defaultGlobalRouter],
        cwd: root
      });
    }
  }

  const probes = [];
  for (const spec of probeSpecs) {
    probes.push(await probeMcpServerHandshake(spec));
  }

  const localCount = visibleConfigs.filter((c) => c.scope === "local" && !c.parseError).length;
  const globalCount = visibleConfigs.filter((c) => c.scope === "global" && !c.parseError).length;
  const brokenConfigCount = visibleConfigs.filter((c) => Boolean(c.parseError) || !c.scriptExists).length;

  let configStatus = "missing";
  let configSummary = "Belum ada konfigurasi MCP PlanForge tersimpan (lokal maupun global). Kamu tetap bisa memakai Mode CLI: node worker.mjs cli next.";
  if (conflicts.length > 0) {
    configStatus = "conflict";
    configSummary =
      "Konfigurasi tersimpan (" + localCount + " lokal, " + globalCount + " global), tetapi ditemukan " +
      conflicts.length + " konflik/tumpang tindih lokal vs global.";
  } else if (brokenConfigCount > 0 && visibleConfigs.length > 0) {
    configStatus = "conflict";
    configSummary =
      "Ditemukan " + visibleConfigs.length + " entri konfigurasi, tetapi " + brokenConfigCount +
      " entri menunjuk file yang hilang atau JSON/TOML rusak.";
  } else if (localCount + globalCount > 0) {
    configStatus = "ok";
    configSummary =
      "Konfigurasi MCP tersimpan rapi (" + localCount + " lokal, " + globalCount + " global, 0 konflik).";
  }

  const okProbe = probes.find((p) => p.handshakeOk) || null;
  const anyBrokenProbe = probes.some((p) => !p.handshakeOk);
  let handshakeStatus = "missing";
  let handshakeSummary = "Tidak ada server MCP PlanForge yang ditemukan untuk diuji.";
  if (okProbe && !anyBrokenProbe) {
    handshakeStatus = "ok";
    handshakeSummary =
      "Server MCP berhasil menyala & lulus handshake JSON-RPC (" + okProbe.toolCount + " tool terekspos · " + okProbe.latencyMs + " ms).";
  } else if (okProbe && anyBrokenProbe) {
    handshakeStatus = "ok";
    handshakeSummary =
      okProbe.label + " lulus handshake (" + okProbe.toolCount + " tool · " + okProbe.latencyMs +
      " ms), namun ada target server lain yang gagal — cek detail di bawah.";
  } else if (probes.length > 0) {
    handshakeStatus = "failed";
    handshakeSummary = "Server MCP gagal startup/handshake: " + (probes[0].error || "error tidak diketahui");
  }

  const WORKFLOW_APPROVAL_TOOLS = ["plan_status", "audit_plan", "next_task", "mark_done", "verify_status"];
  const approvedSet = new Set();
  for (const item of codexToolApprovalEntries) {
    if (String(item.approvalMode || "").toLowerCase() === "approve" && item.toolName) {
      approvedSet.add(String(item.toolName));
    }
  }
  const approvedTools = WORKFLOW_APPROVAL_TOOLS.filter((t) => approvedSet.has(t));
  const missingApprovalTools = WORKFLOW_APPROVAL_TOOLS.filter((t) => !approvedSet.has(t));
  const partialApprovals = approvedTools.length > 0 && missingApprovalTools.length > 0;
  const hasCodexConfig = visibleConfigs.some((c) => c.agentKey === "codex") || codexTrust.globalConfigExists;
  const codexToolApprovals = {
    checked: Boolean(hasCodexConfig),
    approvedTools,
    missingTools: missingApprovalTools,
    partial: partialApprovals,
    note: !hasCodexConfig
      ? ""
      : partialApprovals
        ? "Persetujuan tool MCP Codex baru aktif sebagian (" + approvedTools.join(", ") + " disetujui; BELUM termasuk " + missingApprovalTools.join(", ") + "). Di mode approval_policy = never, tool yang belum disetujui bisa ditolak — aktifkan Full Access atau pakai fallback CLI 'node worker.mjs cli next'."
        : approvedTools.length === WORKFLOW_APPROVAL_TOOLS.length
          ? "Seluruh 5 tool inti PlanForge (" + WORKFLOW_APPROVAL_TOOLS.join(", ") + ") sudah berstatus approval_mode = 'approve' di Codex."
          : "Belum ada entri [mcp_servers.planforge.tools.*] approval_mode = 'approve' di config Codex; jika sesi memakai approval_policy = never, aktifkan Full Access atau gunakan CLI 'node worker.mjs cli next'."
  };

  const windowsNotes = [];
  if (process.platform === "win32" || agentFilter === "codex" || visibleConfigs.some((c) => c.agentKey === "codex")) {
    windowsNotes.push(
      "PowerShell ExecutionPolicy: jika 'codex mcp list' diblokir karena 'codex.ps1', gunakan 'codex.cmd' atau jalankan diagnostik mandiri 'node worker.mjs cli mcp-check' (tidak bergantung pada CLI Codex)."
    );
    windowsNotes.push(
      "Sandbox tanpa HOME/CODEX_HOME: bila 'codex.cmd mcp list' gagal dengan 'Could not find home directory' / 'failed to resolve CODEX_HOME', 'node worker.mjs cli mcp-check' tetap memverifikasi server proyek lokal tanpa 'CODEX_HOME'."
    );
    windowsNotes.push(
      "Codex project trust: Codex hanya memuat '.codex/config.toml' lokal bila folder proyek ditandai trust_level = 'trusted' di '~/.codex/config.toml'."
    );
    if (codexToolApprovals.checked && codexToolApprovals.partial) {
      windowsNotes.push(codexToolApprovals.note);
    }
  }
  windowsNotes.push(
    "Jalur darurat tanpa macet: jika tool MCP tidak muncul atau ditolak kebijakan approval sesi ('requires approval'), jalankan langsung 'node worker.mjs cli status' -> 'node worker.mjs cli audit' -> 'node worker.mjs cli next'."
  );

  return {
    checkedAt: new Date().toISOString(),
    projectDir: root,
    platform: process.platform,
    nodePath: process.execPath,
    nodeVersion: process.version,
    homeDir: homeInfo.homeDir,
    homeResolved: homeInfo.resolved,
    codexHome: codexHomeDir || null,
    layers: {
      configSaved: {
        ok: configStatus === "ok",
        status: configStatus,
        summary: configSummary,
        localCount,
        globalCount
      },
      serverHandshake: {
        ok: handshakeStatus === "ok",
        status: handshakeStatus,
        summary: handshakeSummary,
        toolCount: okProbe ? okProbe.toolCount : 0,
        latencyMs: okProbe ? okProbe.latencyMs : null
      },
      agentHostVisibility: {
        status: "unverifiable_outside_host",
        summary:
          "Status konfigurasi tersimpan & server MCP berjalan TIDAK otomatis membuktikan host agent sudah memuat atau menyetujui seluruh tool di sesi aktif.",
        guidance: [
          "Konfirmasi di chat agent apakah tool 'plan_status' dan 'audit_plan' muncul serta disetujui kebijakan sesi.",
          "Jika belum muncul atau ditolak ('requires approval'): (1) pastikan tidak ada konflik config lokal vs global, (2) aktifkan Full Access / izinkan tool MCP di Codex, (3) mulai sesi baru, atau (4) langsung beralih ke CLI 'node worker.mjs cli next'."
        ]
      }
    },
    configs: visibleConfigs,
    conflicts,
    codexTrust,
    codexToolApprovals,
    probes,
    windowsNotes,
    cliFallbackCommand: "node worker.mjs cli status && node worker.mjs cli audit && node worker.mjs cli next"
  };
}

function formatMcpCheckHuman(report) {
  const lines = [
    "=== PlanForge MCP Check (Diagnostik Mandiri Tanpa CLI Host) ===",
    "Node     : " + report.nodePath + " (" + report.nodeVersion + ")",
    "Proyek   : " + report.projectDir,
    "Home     : " + (report.homeResolved ? report.homeDir : "(tidak terdeteksi — mode sandbox tanpa HOME/USERPROFILE)") +
      (report.codexHome ? " | CODEX_HOME: " + report.codexHome : ""),
    "",
    "[1/3] Konfigurasi Tersimpan: " + report.layers.configSaved.status.toUpperCase() + " — " + report.layers.configSaved.summary
  ];
  if (report.configs.length === 0) {
    lines.push("  - (tidak ada file config MCP PlanForge yang ditemukan)");
  } else {
    for (const c of report.configs) {
      const targetInfo = c.parseError
        ? "ERROR PARSE: " + c.parseError
        : (c.command || "node") + " -> " + (c.targetScript || "-") + " [" + (c.scriptExists ? "file ADA" : "file HILANG") + "]";
      lines.push("  - [" + c.scope + "/" + c.agentKey + "] " + c.serverName + " @ " + c.path + " :: " + targetInfo);
    }
  }
  for (const cf of report.conflicts) {
    lines.push("  ! KONFLIK: " + cf.message);
  }
  if (report.codexTrust && report.codexTrust.note) {
    const trustBadge =
      report.codexTrust.trusted === true ? "TRUSTED" : report.codexTrust.trusted === false ? "BELUM TRUSTED" : "INFO";
    lines.push("  - [Codex Trust: " + trustBadge + "] " + report.codexTrust.note);
  }
  if (report.codexToolApprovals && report.codexToolApprovals.checked && report.codexToolApprovals.note) {
    const appBadge = report.codexToolApprovals.partial
      ? "PARSIAL"
      : report.codexToolApprovals.missingTools.length === 0
        ? "LENGKAP"
        : "PERLU IZIN SESI";
    lines.push("  - [Codex Tool Approval: " + appBadge + "] " + report.codexToolApprovals.note);
  }

  lines.push("");
  lines.push("[2/3] Server Berjalan & Handshake MCP: " + report.layers.serverHandshake.status.toUpperCase() + " — " + report.layers.serverHandshake.summary);
  if (report.probes.length === 0) {
    lines.push("  - (tidak ada script server MCP untuk diuji)");
  } else {
    for (const p of report.probes) {
      if (p.handshakeOk) {
        lines.push(
          "  - OK " + p.label + " (" + p.latencyMs + " ms) · server=" + (p.serverName || "-") +
          " · " + p.toolCount + " tool: " + p.tools.join(", ")
        );
      } else {
        lines.push(
          "  - GAGAL " + p.label + " (" + p.scriptPath + ") · exists=" + p.scriptExists +
          ", started=" + p.started + " :: " + (p.error || "handshake gagal")
        );
      }
    }
  }

  lines.push("");
  lines.push("[3/3] Ketersediaan Tool di Sesi Agent: PERLU KONFIRMASI HOST");
  lines.push("  - " + report.layers.agentHostVisibility.summary);
  for (const g of report.layers.agentHostVisibility.guidance) {
    lines.push("  - " + g);
  }

  if (report.windowsNotes.length > 0) {
    lines.push("");
    lines.push("Catatan Windows & Fallback CLI:");
    for (const w of report.windowsNotes) {
      lines.push("  - " + w);
    }
  }

  return lines.join("\\n");
}

function formatSubFeaturesClean(subFeatures) {
  if (!Array.isArray(subFeatures) || subFeatures.length === 0) return "";
  return subFeatures
    .map((sf) => {
      if (typeof sf === "string") return sf.trim();
      if (sf && typeof sf === "object") {
        const n = String(sf.name || sf.title || "").trim();
        const d = String(sf.description || "").trim();
        if (n && d) return n + ": " + d;
        return n || d;
      }
      return "";
    })
    .filter(Boolean)
    .join("; ");
}

function enrichTaskRpcResponse(res, ctx, explicitTaskId) {
  if (!res || !res.result || !Array.isArray(res.result.content) || !res.result.content[0]) return res;
  let txt = String(res.result.content[0].text || "");
  if (!txt.trim()) return res;

  // Never corrupt GILIRAN cards, all-done summaries, not-found errors, or stopped/blocked notices
  if (/^GILIRAN-\\d+\\b/m.test(txt)) return res;
  if (!explicitTaskId && ctx && ctx.state && ctx.state.giliran && !ctx.state.giliran.gagal) return res;
  const idHeaderMatch = /^TASK\\s+(\\S+):/m.exec(txt);
  if (!idHeaderMatch) return res;

  const allTasks = (ctx && ctx.plan && ctx.plan.tasks && Array.isArray(ctx.plan.tasks.tasks))
    ? ctx.plan.tasks.tasks
    : [];
  let targetTask = null;
  if (explicitTaskId) {
    const want = String(explicitTaskId).trim().toLowerCase();
    targetTask = allTasks.find((item) => String(item && item.id || "").trim().toLowerCase() === want) || null;
  }
  if (!targetTask && idHeaderMatch[1]) {
    const want = idHeaderMatch[1].trim().toLowerCase();
    targetTask = allTasks.find((item) => String(item && item.id || "").trim().toLowerCase() === want) || null;
  }
  if (!targetTask && !explicitTaskId && ctx && ctx.plan && ctx.state) {
    const nxt = core.nextTask(ctx.plan, ctx.state);
    if (nxt && !nxt.__blocked) targetTask = nxt;
  }
  if (!targetTask) return res;

  const prd = (ctx && ctx.plan && ctx.plan.prd) || {};

  // Fix legacy taskCard() bug: "[object Object]" when feat.sub_features holds { name, description } objects
  if (txt.includes("[object Object]")) {
    const featList = Array.isArray(prd.features) ? prd.features : [];
    const feat = featList.find(
      (f) => String(f && f.name || "").trim().toLowerCase() === String(targetTask.feature || "").trim().toLowerCase()
    );
    const cleanSubs = feat ? formatSubFeaturesClean(feat.sub_features) : "";
    if (cleanSubs) {
      txt = txt.replace(/(sub-fitur:\\s*)[^\\n]+/i, (_, prefix) => prefix + cleanSubs);
    }
    txt = txt.replace(/\\[object Object\\](?:,\\s*\\[object Object\\])*/g, () => cleanSubs || "(lihat detail fitur di PRD)");
  }

  if (txt.includes("=== RESEP EKSEKUSI AGEN (agent_prompt) ===") || txt.includes("=== HUKUM WAJIB PROYEK (.planforge/SOP.md & DESIGN.md) ===")) {
    res.result.content[0].text = txt;
    return res;
  }

  const extra = [];
  const agentPrompt = String(targetTask.agent_prompt || "").trim();
  if (agentPrompt) {
    extra.push("=== RESEP EKSEKUSI AGEN (agent_prompt) ===\\n" + agentPrompt);
  }

  // Filter relevant Data & API contracts concisely
  const featLower = String(targetTask.feature || "").trim().toLowerCase();
  const layer = String(targetTask.layer || "").trim().toLowerCase();
  const contractLines = [];
  const apis = Array.isArray(prd.api_contracts) ? prd.api_contracts : [];
  const matchedApis = apis.filter((a) => {
    if (!a) return false;
    if (layer === "integration") return true;
    const ref = String(a.feature_ref || "").trim().toLowerCase();
    return Boolean(featLower) && (ref === featLower || ref.includes(featLower) || featLower.includes(ref));
  });
  const selectedApis = (matchedApis.length > 0 ? matchedApis : layer === "api" ? apis : []).slice(0, 6);
  for (const api of selectedApis) {
    const reqPart = api.request_body ? " | req=" + String(api.request_body).slice(0, 120) : "";
    const resPart = api.response_sample ? " | res=" + String(api.response_sample).slice(0, 120) : "";
    contractLines.push("- API " + api.method + " " + api.path + " [" + (api.auth || "user") + "]: " + (api.summary || "") + reqPart + resPart);
  }

  const schemas = Array.isArray(prd.data_schema) ? prd.data_schema : [];
  if (schemas.length > 0 && (layer === "data" || layer === "api" || layer === "integration" || layer === "scaffold" || layer === "test")) {
    const taskBlob = (String(targetTask.title || "") + " " + String(targetTask.description || "") + " " + agentPrompt).toLowerCase();
    const mentioned = schemas.filter((s) => s && s.entity && taskBlob.includes(String(s.entity).toLowerCase()));
    const pickedSchemas = (mentioned.length > 0 ? mentioned : layer === "test" ? [] : schemas).slice(0, 5);
    for (const tbl of pickedSchemas) {
      const cols = (Array.isArray(tbl.fields) ? tbl.fields : [])
        .slice(0, 8)
        .map((f) => f.name + ":" + f.type + (f.constraints ? "(" + f.constraints + ")" : ""))
        .join(", ");
      contractLines.push("- TABEL " + tbl.entity + ": " + (cols || tbl.description || ""));
    }
  }

  const localSchemas = Array.isArray(prd.local_storage_schema) ? prd.local_storage_schema : [];
  if (localSchemas.length > 0 && (prd.storage_mode === "local_storage" || prd.storage_mode === "hybrid")) {
    for (const ls of localSchemas.slice(0, 4)) {
      contractLines.push("- LOCAL_STORAGE " + ls.key + ": " + (ls.description || "") + " " + String(ls.sample_json || "").slice(0, 120));
    }
  }

  if (contractLines.length > 0) {
    extra.push("=== KONTRAK DATA & API TERKAIT ===\\n" + contractLines.join("\\n"));
  }

  const sopLines = [
    "- WAJIB patuhi .planforge/SOP.md & .planforge/DESIGN.md sebelum menulis kode (storage_mode terkunci: " + (prd.storage_mode || "database") + ")."
  ];
  if (layer === "ui" || layer === "polish" || Boolean(targetTask.behavior)) {
    sopLines.push("- Task UI: wajib terapkan 5 kondisi UI (Loading, Empty, Populated, Error, Offline/Double-Submit Guard), 0 orphan wrap desktop, kontras >= 4.5:1 Terang & Gelap, serta Ponytail tanpa paket menganggur.");
  }
  if (layer === "data" || layer === "api" || layer === "integration") {
    sopLines.push("- Task Data/API: wajib kunci validasi batas/input ketat, transaksi atomik/constraint anti-bentrok, transisi state machine yang sah, nominal uang INTEGER tanpa float, dan dilarang silent catch.");
  }
  const sopObj = prd.blueprint_sop && typeof prd.blueprint_sop === "object" ? prd.blueprint_sop : null;
  if (sopObj && sopObj.pro_builder_sop_md) {
    const clipped = String(sopObj.pro_builder_sop_md).trim().slice(0, 420);
    if (clipped) sopLines.push("- Cuplikan SOP Proyek:\\n" + clipped);
  }
  extra.push("=== HUKUM WAJIB PROYEK (.planforge/SOP.md & DESIGN.md) ===\\n" + sopLines.join("\\n"));

  res.result.content[0].text = txt + "\\n\\n" + extra.join("\\n\\n");
  return res;
}

function handleLedgerRpc(root, msg) {
  return withLedger(root, (ctx, job) => {
    const name = msg.params?.name;
    const id = msg.params?.arguments?.id;
    const stop = text => ({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text }] } });
    const failure = name === "mark_failed" || name === "mark_blocked";
    if (name === "mark_done") return stop("TOLAK: gunakan verifikasi Supervisor.");
    if (failure || name === "next_task") {
      if (halted(ctx)) return stop("BERHENTI: perlu keputusan manusia melalui giliran --ulang atau --lewati.");
      if (failure) {
        if (!ctx.evidence.contracts.has(id) && !(name === "mark_failed" && ctx.state.giliran?.id === id && id))
          return stop("TOLAK: task tidak ditemukan.");
        if (ctx.state.giliran && id !== ctx.state.giliran.id) return stop("TOLAK: giliran masih terbuka.");
        if (ctx.state.tasks[id]?.status === "selesai") ctx.evidence.retire(id, "reopened");
      } else if (job?.status === "running") return stop(busyMessage(job));
    }
    const { state, sesi } = ctx;
    const before = sesi.kerja;
    if (name === "next_task" || name === "plan_status") {
      // Check both ceilings against observed work without writing connector
      // charges into the core agent counters. The core still decides eligibility.
      const limit = core.sisaBudget({ gates: ctx.gates, state: {
        ...state, calls: state.calls + state.mcpCalls, callsThisRun: sesi.agentCalls + before
      } });
      if (name === "plan_status") {
        const delivery = describeDelivery(state, ctx.evidence, limit, job?.status === "running");
        const res = core.mcpHandle(msg, ctx, {});
        return stop(appendStatusDiagnostics(root, ctx, res.result?.content?.[0]?.text || "", delivery));
      }
      if (limit) {
        const delivery = describeDelivery(state, ctx.evidence, limit, false);
        return stop("BERHENTI - " + (delivery.reasonCode === "completed" ? limit + ". " : "") +
          delivery.headline + ". " + delivery.reasonText);
      }
    }
    // Include any closing turn in the same core save as the failed task.
    const closing = name === "mark_failed" && !ctx.state.giliran && ctx.state.sinceFull > 0
      ? scheduleReview(ctx, null, id) : null;
    const res = core.mcpHandle(msg, ctx, {});
    if (name === "next_task" && res.result?.content?.[0]?.text === "tidak ada task") {
      const delivery = describeDelivery(state, ctx.evidence, null, false);
      if (delivery.reasonCode !== "completed" && delivery.reasonCode !== "waived")
        return stop("BERHENTI - " + delivery.headline + ". " + delivery.reasonText);
    }
    if (closing) res.result.content[0].text += "\\nBERIKUTNYA: " + closing.id + ". Panggil next_task.";
    if (name === "next_task" && ctx.evidence.skipped.size && !ctx.state.giliran &&
        ctx.state.doneTasks === ctx.plan.tasks.tasks.length)
      return stop("BERHENTI - BLOCKED: review dilewati manusia untuk " + [...ctx.evidence.skipped].join(", ") + ". Belum disetujui.");
    if (failure) {
      if (job?.status === "running") stopJob(root, job, name);
      latestJob(loadLedger(root));
    }
    if (ctx.state.giliran && !halted(ctx) && (name === "next_task" || (name === "get_task" && id === ctx.state.giliran.id)) &&
        res.result?.content?.[0]?.text?.includes(ctx.state.giliran.id + ": GILIRAN")) {
      res.result.content[0].text = reviewCard(ctx);
    }
    if (name === "next_task" && sesi.kerja > before) {
      // The core may save only when Git has a snapshot. Commit the grant
      // under the writer lock before stdout, even in a project without Git.
      const task = state.giliran || core.nextTask(ctx.plan, state);
      const previous = state.lastDispatch;
      state.lastDispatch = { id: task.id, runId: state.runId, call: state.mcpCalls, at: new Date().toISOString() };
      core.saveCtx(ctx);
      if (state.mcpCallsAtRunStart == null && res.result) res.result.content[0].text +=
        "\\nLedger lama: penggunaan sebelumnya mungkin tidak seluruhnya tercatat.";
      if (previous?.id === task.id && res.result) res.result.content[0].text +=
        "\\nKartu pernah diotorisasi. Periksa perubahan dan bukti sebelumnya sebelum melanjutkan.";
      rememberDispatch(ctx, res);
    }
    if (name === "next_task" || name === "get_task") enrichTaskRpcResponse(res, ctx, id || null);
    return res;
  });
}

function runMcpV2(root) {
  console.log = console.error;
  const send = (obj) => {
    if (!obj) return;
    process.stdout.write(JSON.stringify(obj) + "\\n");
  };
  const replyText = (id, text) => send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });

  async function handleMessage(msg) {
    if (!msg || typeof msg !== "object") return;
    const method = msg.method;
    const P = msg.params || {};

    if (method === "initialize") {
      return send({
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion: (P && P.protocolVersion) || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "planforge-worker", version: WORKER_V2_VERSION }
        }
      });
    }
    if (msg.id === undefined || msg.id === null) return;
    if (method === "ping") {
      return send({ jsonrpc: "2.0", id: msg.id, result: {} });
    }
    if (method === "tools/list") {
      const toolsWithAnnotations = [...core.MCP_TOOLS, VERIFY_STATUS_TOOL, RETRY_BLOCKED_TOOL, DOCTOR_TOOL].map((t) =>
        t && !t.annotations && MCP_TOOL_ANNOTATIONS[t.name]
          ? { ...t, annotations: MCP_TOOL_ANNOTATIONS[t.name] }
          : t
      );
      for (const tool of toolsWithAnnotations) {
        if (tool.name === "next_task") tool.description = "Ambil satu task atau GILIRAN sesuai batas run tersimpan. Reconnect tidak mengatur ulang batas.";
        if (["mark_done", "retry_blocked"].includes(tool.name)) {
          tool.inputSchema.properties.files = { type: "array", items: { type: "string" }, description: "Hanya path relatif yang seluruh perubahannya milik agen untuk task ini. Tanpa daftar, verifikasi tetap berjalan tanpa commit." };
        }
      }
      return send({ jsonrpc: "2.0", id: msg.id, result: { tools: toolsWithAnnotations } });
    }

    if (method === "tools/call" && P.name === "doctor") {
      // The MCP tool is read-only. Never start a project command on this path.
      const report = await runDoctorV2(root, { skipServerProbe: "MCP read-only, gunakan cli doctor untuk cek langsung" });
      return replyText(msg.id, report);
    }

    if (method === "tools/call" && P.name === "retry_blocked") {
      const args = P.arguments || {};
      const retried = retryBlockedTaskOnDisk(root, args.id);
      if (!retried.ok || !String(args.verification || "").trim()) return replyText(msg.id, retried.message);
      P.name = "mark_done";
    }

    if (method === "tools/call" && P.name === "verify_status") {
      const args = P.arguments || {};
      const job = withLedger(root, (_, job) => job);
      if (!job || (args.jobId && job.jobId !== args.jobId)) {
        return replyText(msg.id, "Tidak ada job verifikasi dengan ID tersebut. Panggil plan_status untuk melihat posisi terbaru.");
      }
      if (job.status === "running") {
        const ageMs = Date.now() - Date.parse(job.startedAt || 0);
        if (job.pid > 0 && !isPidAlive(job.pid) && ageMs > 3000) {
          return replyText(msg.id, "Job " + job.jobId + " berhenti tak terduga (PID " + job.pid + " tidak aktif). Panggil plan_status lalu coba mark_done lagi.");
        }
        const elapsedSec = Math.max(1, Math.round(ageMs / 1000));
        return replyText(
          msg.id,
          "STATUS: running · jobId: " + job.jobId + " · task: " + job.id + " · durasi: " + elapsedSec + " detik · fase: " + (job.progress || job.phase || "verifikasi") +
            "\\nTunggu 6-10 detik lalu panggil verify_status({ jobId: \\"" + job.jobId + "\\" }) lagi."
        );
      }
      return replyText(msg.id, job.text || ("Job " + job.jobId + " selesai dengan status: " + job.status));
    }

    if (method === "tools/call" && P.name === "mark_done") {
      const { job: jobRecord, child, error } = admit(root, P.arguments || {}, true);
      if (error) return replyText(msg.id, error);
      const { jobId } = jobRecord;

      // The detached child exits after writing the terminal record. Waiting
      // for exit avoids polling the file while the child replaces it.
      await new Promise(resolve => {
        const timer = setTimeout(resolve, ASYNC_HANDOFF_MS);
        child.once("exit", () => { clearTimeout(timer); resolve(); });
      });

      const live = withLedger(root, (_, job) => job);
      if (live?.jobId !== jobId) return replyText(msg.id, "Verifikasi digantikan. Periksa plan_status.");
      if (live.status !== "running") return replyText(msg.id, live.text);
      return replyText(
        msg.id,
        "STATUS: running · jobId: " + jobId + " · task: " + jobRecord.id + " · fase: " + (live.progress || live.phase) +
          "\\nVerifikasi berat sedang berjalan di background agar tidak terkena timeout 3 menit IDE. JANGAN commit manual; panggil verify_status({ jobId: \\"" + jobId + "\\" }) setiap 6-10 detik sampai selesai."
      );
    }

    return send(handleLedgerRpc(root, msg));
  }

  let buf = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        void handleMessage(msg).catch(err => send({ jsonrpc: "2.0", id: msg.id, error: { code: -32000, message: String(err.message || err) } }));
      } catch (err) {
        send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON tidak valid: " + String(err) } });
      }
    }
  });
}

function getFlagValue(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : "";
}

async function runCliMode(root, rawSubArgs) {
  const subArgs = [];
  for (let i = 0; i < rawSubArgs.length; i++) {
    if (rawSubArgs[i] === "--dir" && rawSubArgs[i + 1]) {
      i++;
      continue;
    }
    subArgs.push(rawSubArgs[i]);
  }
  const action = (subArgs[0] || "status").toLowerCase();

  if (action === "mcp-check" || action === "mcp_check") {
    const report = await runMcpCheckV2(root, {
      agentKey: getFlagValue(subArgs, "--agent"),
      homeOverride: getFlagValue(subArgs, "--home")
    });
    if (subArgs.includes("--json")) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatMcpCheckHuman(report));
    }
    return report.layers.serverHandshake.ok ? 0 : 1;
  }

  const printRpc = (res) => {
    const text =
      (res && res.result && res.result.content && res.result.content[0] && res.result.content[0].text) ||
      (res && res.error && res.error.message) ||
      JSON.stringify(res || {});
    console.log(text);
    return text;
  };

  if (action === "new-run") {
    if (subArgs.length !== 1) return 1;
    return withLedger(root, (ctx, job) => {
      if (job?.status === "running" || halted(ctx)) {
        console.error("BERHENTI: verifikasi aktif atau menunggu keputusan manusia.");
        return 1;
      }
      ctx.state.mcpCallsAtRunStart = ctx.state.mcpCalls;
      console.log("Run baru " + core.mulaiSesi(ctx) + ". Total panggilan, tugas dan GILIRAN dipertahankan.");
      return 0;
    });
  }
  if (action === "status" || action === "plan_status") {
    printRpc(handleLedgerRpc(root, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "plan_status", arguments: {} } }));
    return 0;
  }
  if (action === "doctor") {
    const report = await runDoctorV2(root, { skipServerProbe: subArgs.includes("--no-gates") && "--no-gates" });
    console.log(report);
    return /GAGAL|ERROR/i.test(report) ? 1 : 0;
  }
  if (action === "retry" || action === "retry_blocked") {
    const id = subArgs[1] && !subArgs[1].startsWith("--") ? subArgs[1] : getFlagValue(subArgs, "--id");
    const retried = retryBlockedTaskOnDisk(root, id);
    console.log(retried.message);
    return retried.ok ? 0 : 1;
  }
  if (action === "audit" || action === "audit_plan") {
    const out = printRpc(handleLedgerRpc(root, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "audit_plan", arguments: {} } }));
    return /\\b0 error\\b/i.test(out) ? 0 : 1;
  }
  if (action === "gates" || action === "gate_list") {
    printRpc(handleLedgerRpc(root, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gate_list", arguments: {} } }));
    return 0;
  }
  if (action === "next" || action === "next_task") {
    const res = handleLedgerRpc(root, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "next_task", arguments: {} } });
    printRpc(res);
    return 0;
  }
  if (action === "get" || action === "get_task") {
    const id = subArgs[1] || getFlagValue(subArgs, "--id");
    const res = handleLedgerRpc(root, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_task", arguments: { id } } });
    printRpc(res);
    return 0;
  }
  if (action === "verify-status" || action === "verify_status") {
    const jobId = getFlagValue(subArgs, "--job") || subArgs[1];
    const job = withLedger(root, (_, job) => job);
    if (!job || (jobId && job.jobId !== jobId)) {
      console.log("Tidak ada job verifikasi dengan ID tersebut.");
      return 0;
    }
    console.log(job.text || ("STATUS: " + job.status + " · jobId: " + job.jobId + " · fase: " + (job.progress || job.phase)));
    return job.status === "done" || job.status === "running" ? 0 : 1;
  }
  if (action === "done" || action === "mark_done") {
    const id = subArgs[1] && !subArgs[1].startsWith("--") ? subArgs[1] : getFlagValue(subArgs, "--id");
    if (/^GILIRAN-/i.test(id)) {
      let reports = 0;
      const start = subArgs[1] === "--id" ? 3 : 2;
      for (let i = start; i < subArgs.length; i++) {
        const arg = subArgs[i];
        if (arg === "--proof" || arg === "--verification" || arg === "--file") {
          if (!subArgs[++i] || subArgs[i].startsWith("--")) return 1;
          if (arg !== "--file") reports++;
        } else if (i === 2 && !arg.startsWith("--")) reports++;
        else return 1;
      }
      if (reports !== 1) {
        console.error("TOLAK: gunakan tepat satu --proof untuk GILIRAN.");
        return 1;
      }
    }
    const proof =
      getFlagValue(subArgs, "--proof") ||
      getFlagValue(subArgs, "--verification") ||
      (subArgs[2] && !subArgs[2].startsWith("--") ? subArgs.slice(2).join(" ") : "");
    if (!id) {
      console.error("Format: node worker.mjs cli done <TASK_ID|GILIRAN-n> --proof \\"<bukti verifikasi>\\"");
      return 1;
    }
    const { job, error } = admit(root, { id, verification: proof,
      files: subArgs.flatMap((arg, i) => arg === "--file" ? [subArgs[i + 1]] : []) }, false);
    if (error) { console.log(error); return 1; }
    await executeVerifyJob(root, job.jobId);
    const result = withLedger(root, (_, job) => job);
    if (result?.jobId !== job.jobId) { console.log("Verifikasi digantikan. Periksa status."); return 1; }
    console.log(result.text);
    return result.status === "done" ? 0 : 1;
  }
  if (action === "blocked" || action === "mark_blocked") {
    const id = subArgs[1] && !subArgs[1].startsWith("--") ? subArgs[1] : getFlagValue(subArgs, "--id");
    const reason = getFlagValue(subArgs, "--reason") || (subArgs[2] && !subArgs[2].startsWith("--") ? subArgs.slice(2).join(" ") : "");
    printRpc(handleLedgerRpc(root, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mark_blocked", arguments: { id, reason } } }));
    return 0;
  }
  if (action === "failed" || action === "mark_failed") {
    const id = subArgs[1] && !subArgs[1].startsWith("--") ? subArgs[1] : getFlagValue(subArgs, "--id");
    const reason = getFlagValue(subArgs, "--reason") || (subArgs[2] && !subArgs[2].startsWith("--") ? subArgs.slice(2).join(" ") : "");
    printRpc(handleLedgerRpc(root, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mark_failed", arguments: { id, reason } } }));
    return 0;
  }

  console.log("Perintah CLI Mode Tanpa-MCP: node worker.mjs cli <status|doctor|mcp-check|audit|gates|next|get|done|verify-status|retry|blocked|failed|new-run>");
  return 0;
}

const cliArgs = process.argv.slice(2);
const cmd = cliArgs[0] || "";

if (cmd === "_verify-job") {
  const dir = path.resolve(getFlagValue(cliArgs, "--dir") || process.cwd());
  const jobId = getFlagValue(cliArgs, "--job");
  await executeVerifyJob(dir, jobId);
  process.exit(0);
} else if (cmd === "cli") {
  const dir = path.resolve(getFlagValue(cliArgs, "--dir") || core.findRoot(process.cwd()) || process.cwd());
  const code = await runCliMode(dir, cliArgs.slice(1));
  if (code !== 0) process.exit(code);
} else if (cmd === "mcp-check" || cmd === "mcp_check") {
  const dir = path.resolve(getFlagValue(cliArgs, "--dir") || core.findRoot(process.cwd()) || process.cwd());
  const code = await runCliMode(dir, ["mcp-check", ...cliArgs.slice(1)]);
  if (code !== 0) process.exit(code);
} else if (cmd === "mcp") {
  const dir = path.resolve(getFlagValue(cliArgs, "--dir") || core.findRoot(process.cwd()) || process.cwd());
  runMcpV2(dir);
} else if (cmd === "doctor") {
  const dir = core.resolveRoot(core.parseArgs(cliArgs));
  const exitCode = dir ? withLedger(dir, () => core.main(cliArgs)) : core.main(cliArgs);
  if (dir && fs.existsSync(path.join(dir, ".planforge", "plan.json"))) {
    const v2Report = await runDoctorV2(dir, { skipServerProbe: cliArgs.includes("--no-gates") && "--no-gates" });
    console.log("\\n[Worker v2 Doctor]\\n" + v2Report);
    if (/^3\\. Server Dev & Port Dinamis: (GAGAL|ERROR)/m.test(v2Report)) process.exitCode = 1;
  }
  if (typeof exitCode === "number" && exitCode !== 0) process.exit(exitCode);
} else {
  const parsed = core.parseArgs(cliArgs);
  const [action, agent] = parsed._;
  const root = core.resolveRoot(parsed);
  if (action === "mcp" || (action === "run" && !parsed["dry-run"])) {
    console.error("Runner lama tidak mendukung bukti terikat. Gunakan worker.mjs mcp atau cli next/cli done.");
    process.exit(1);
  }
  if (action === "verify" || action === "verifikasi") {
    if (!root || parsed["no-gates"] || parsed.cwd) {
      console.error("Gunakan cli done di proyek dengan semua verifikasi aktif.");
      process.exit(1);
    }
    process.exit(await runCliMode(root, ["done", agent || parsed.only || "", "--proof", "Verifikasi ulang oleh Supervisor"]));
  }
  if (action === "connect" && root && agent && !parsed.list) {
    const adapter = core.AGENT_ADAPTERS[agent];
    for (const file of [adapter?.rules, adapter?.file].filter(Boolean)) {
      const target = path.join(root, file);
      if (fs.lstatSync(target, { throwIfNoEntry: false }) || fs.lstatSync(path.dirname(target), { throwIfNoEntry: false })?.isSymbolicLink()) {
        console.error("Konflik " + file + ". Gunakan Connect di PlanForge untuk mempertahankan konfigurasi.");
        process.exit(1);
      }
    }
  }
  const exitCode = !root || !action || ["init", "__browser", "embed", "setup-env"].includes(action)
    ? core.main(cliArgs)
    : withLedger(root, (ctx, job) => {
      if (action === "giliran" && (parsed.ulang || parsed.lewati)) {
        let g = ctx.state.giliran;
        // A legacy runner may have stored only fullHalt. Restore its outstanding
        // range for an explicit human decision, never for automatic completion.
        const upto = ctx.state.fullHalt?.upto;
        if (!g && upto && ctx.evidence.contracts.has(upto)) {
          const steps = ctx.gates.reviews.filter(r => r.enabled && r.tier === "full").map(r => r.id);
          g = { id: "GILIRAN-" + ((ctx.state.giliranKe || 0) + 1), langkah: steps,
            from: ctx.state.lastFullMark || ctx.plan.tasks.tasks[0].id, to: upto, gagal: ctx.state.fullHalt.kenapa };
        }
        if (!g || (parsed.ulang && parsed.lewati) || (parsed.ulang || parsed.lewati) !== true ||
            !/^GILIRAN-\\d+$/.test(g.id) || (parsed.ulang && !g.langkah?.length) ||
            parsed._.length !== 1 || cliArgs.filter(a => a === "--ulang" || a === "--lewati").length !== 1 ||
            Object.keys(parsed).some(k => !["_", "dir", "ulang", "lewati"].includes(k)) || job?.status === "running" ||
            (ctx.state.fullHalt?.upto && ctx.state.fullHalt.upto !== g.to) ||
            (parsed.ulang && (!ctx.evidence.contracts.has(g.from) || !ctx.evidence.contracts.has(g.to)))) {
          console.error("Keputusan giliran tidak valid.");
          return 1;
        }
        if (parsed.lewati) {
          // A human waiver permits dispatch, never an approved review. Carry
          // these obligations into the next scheduled turn.
          const list = g.coverage || Object.keys(ctx.state.tasks).filter(id => ctx.state.tasks[id].pendingReview);
          const record = { gate: g.id, at: new Date().toISOString(), from: g.from, to: g.to,
            out: "DILEWATI manusia" + (g.gagal ? ": " + g.gagal : ""), assurance: "skipped",
            contract: ctx.evidence.review(g.id, list), coverage: ctx.evidence.coverage(list) };
          record.seal = ctx.evidence.reviewSeal(record);
          ctx.state.history.push(record);
          if (!ctx.state.giliran) ctx.state.giliranKe = (ctx.state.giliranKe || 0) + 1;
          delete ctx.state.giliran;
          delete ctx.state.fullHalt;
          core.saveCtx(ctx);
          core.log(ctx, g.id + " DILEWATI manusia, belum disetujui.");
          latestJob(loadLedger(root));
          return 0;
        }
        if (!ctx.state.giliran) {
          ctx.state.giliran = g;
          ctx.state.giliranKe = (ctx.state.giliranKe || 0) + 1;
          core.saveCtx(ctx);
        }
      }
      if (["giliran", "reset", "pin"].includes(action)) {
        if (job?.status === "running" || (halted(ctx) && action !== "giliran")) return 1;
        if (action === "reset" && ctx.evidence.contracts.has(agent) && ctx.state.tasks[agent]?.gate) {
          ctx.evidence.retire(agent, "reset");
          core.saveCtx(ctx);
        }
        const code = core.main(cliArgs);
        latestJob(loadLedger(root));
        return code;
      }
      return core.main(cliArgs);
    });
  if (typeof exitCode === "number" && exitCode !== 0) process.exit(exitCode);
}
`;
}
