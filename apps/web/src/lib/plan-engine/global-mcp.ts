import { randomUUID } from "node:crypto";
import { ProjectConflict } from "./project-install.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildGlobalKickoffPrompt,
  buildGlobalMcpSnippet,
  buildZeroMcpCliKickoffPrompt,
  upsertCodexTomlMcpServer,
  type ConnectMode,
  type GlobalIdeTargetStatus,
  type GlobalMcpStatusReport,
  type McpConfigShape
} from "./connect-bundle.ts";

export {
  buildGlobalKickoffPrompt,
  buildGlobalMcpSnippet,
  buildZeroMcpCliKickoffPrompt,
  type ConnectMode,
  type GlobalIdeTargetStatus,
  type GlobalMcpStatusReport
};

const LEGACY_SERVER_RE = /^planforge-.+-[a-f0-9]{8}$/i;

/**
 * Runtime-safe path join that prevents Next.js NFT static file tracer from globbing
 * the user's home directory (`C:\Users\...\Application Data` EPERM on Windows).
 */
function runtimeJoin(base: string, ...segments: string[]): string {
  const parts = [base, ...segments];
  return path.resolve(...parts);
}

export function getGlobalPlanforgeHome(homeOverride?: string): string {
  const home = homeOverride || os.homedir();
  return runtimeJoin(home, ".planforge");
}

export function getGlobalMcpScriptPath(homeOverride?: string): string {
  return runtimeJoin(getGlobalPlanforgeHome(homeOverride), "global-mcp.mjs");
}

export function getActiveProjectPointerPath(homeOverride?: string): string {
  return runtimeJoin(getGlobalPlanforgeHome(homeOverride), "active-project.json");
}

function listKnownIdeConfigTargets(homeOverride?: string): Array<{
  key: string;
  label: string;
  configPath: string;
  shape: McpConfigShape;
}> {
  const home = homeOverride || os.homedir();
  const appData = homeOverride
    ? runtimeJoin(home, "AppData", "Roaming")
    : process.env.APPDATA || runtimeJoin(home, "AppData", "Roaming");
  const isWin = process.platform === "win32";
  const isMac = process.platform === "darwin";

  const vscodePath = isWin
    ? runtimeJoin(appData, "Code", "User", "mcp.json")
    : isMac
      ? runtimeJoin(home, "Library", "Application Support", "Code", "User", "mcp.json")
      : runtimeJoin(home, ".config", "Code", "User", "mcp.json");

  return [
    {
      key: "agy",
      label: "Antigravity IDE",
      configPath: runtimeJoin(home, ".gemini", "antigravity", "mcp_config.json"),
      shape: "mcpServers"
    },
    {
      key: "codex",
      label: "Codex CLI",
      configPath: runtimeJoin(home, ".codex", "config.toml"),
      shape: "toml"
    },
    {
      key: "cursor",
      label: "Cursor",
      configPath: runtimeJoin(home, ".cursor", "mcp.json"),
      shape: "mcpServers"
    },
    {
      key: "claude",
      label: "Claude Code",
      configPath: runtimeJoin(home, ".claude.json"),
      shape: "mcpServers"
    },
    {
      key: "windsurf",
      label: "Windsurf",
      configPath: runtimeJoin(home, ".codeium", "windsurf", "mcp_config.json"),
      shape: "mcpServers"
    },
    {
      key: "cline",
      label: "Cline",
      configPath: runtimeJoin(home, ".cline", "data", "settings", "cline_mcp_settings.json"),
      shape: "mcpServers"
    },
    {
      key: "opencode",
      label: "OpenCode",
      configPath: runtimeJoin(home, ".config", "opencode", "opencode.json"),
      shape: "mcp"
    },
    {
      key: "workbuddy",
      label: "WorkBuddy / CodeBuddy",
      configPath: runtimeJoin(home, ".workbuddy-ai", "mcp.json"),
      shape: "mcpServers"
    },
    {
      key: "vscode",
      label: "VS Code (Copilot)",
      configPath: vscodePath,
      shape: "servers"
    }
  ];
}

function readJsonObjSafe(filePath: string): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8").trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function getServerMap(
  doc: Record<string, unknown>,
  shape: "mcpServers" | "mcp" | "servers"
): Record<string, unknown> {
  if (shape === "mcp") {
    const mcp = doc.mcp;
    if (mcp && typeof mcp === "object" && !Array.isArray(mcp)) {
      const srv = (mcp as Record<string, unknown>).servers;
      if (srv && typeof srv === "object" && !Array.isArray(srv)) {
        return srv as Record<string, unknown>;
      }
    }
    return {};
  }
  const key = shape === "servers" ? "servers" : "mcpServers";
  const map = doc[key];
  return map && typeof map === "object" && !Array.isArray(map)
    ? (map as Record<string, unknown>)
    : {};
}

function isGlobalRouterEntry(entry: unknown): boolean {
  if (!entry || typeof entry !== "object") return false;
  try {
    return /global-mcp\.mjs/i.test(JSON.stringify(entry));
  } catch {
    return false;
  }
}

function inspectCodexTomlMcp(filePath: string): {
  hasGlobalRouter: boolean;
  legacyCount: number;
} {
  try {
    if (!fs.existsSync(filePath)) return { hasGlobalRouter: false, legacyCount: 0 };
    const raw = fs.readFileSync(filePath, "utf8");
    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    let currentKey = "";
    let inPlanforgeBlock = false;
    let hasGlobalRouter = false;
    const legacySet = new Set<string>();
    for (const line of lines) {
      const m = /^\s*\[\s*mcp_servers\.([^\]]+?)\s*\]\s*(?:#.*)?$/.exec(line);
      if (m) {
        const cleaned = m[1].trim().replace(/^["']|["']$/g, "");
        currentKey = cleaned.split(".")[0];
        inPlanforgeBlock = currentKey.toLowerCase() === "planforge";
        if (LEGACY_SERVER_RE.test(currentKey)) legacySet.add(currentKey);
        continue;
      }
      if (/^\s*\[/.test(line)) {
        inPlanforgeBlock = false;
        continue;
      }
      if (inPlanforgeBlock && /global-mcp\.mjs/i.test(line)) {
        hasGlobalRouter = true;
      }
    }
    return { hasGlobalRouter, legacyCount: legacySet.size };
  } catch {
    return { hasGlobalRouter: false, legacyCount: 0 };
  }
}

export function inspectGlobalMcpStatus(homeOverride?: string): GlobalMcpStatusReport {
  const scriptPath = getGlobalMcpScriptPath(homeOverride);
  const scriptInstalled = fs.existsSync(scriptPath);
  const ptrDoc = readJsonObjSafe(getActiveProjectPointerPath(homeOverride));
  const activeProjectDir =
    ptrDoc && typeof ptrDoc.projectDir === "string" && ptrDoc.projectDir.trim()
      ? ptrDoc.projectDir.trim()
      : null;

  const targets: GlobalIdeTargetStatus[] = listKnownIdeConfigTargets(homeOverride).map((t) => {
    const configExists = fs.existsSync(t.configPath);
    const parentExists = fs.existsSync(path.dirname(t.configPath));
    if (t.shape === "toml") {
      const tomlInfo = configExists
        ? inspectCodexTomlMcp(t.configPath)
        : { hasGlobalRouter: false, legacyCount: 0 };
      return {
        ...t,
        configExists,
        parentExists,
        globalInstalled: scriptInstalled && tomlInfo.hasGlobalRouter,
        legacyPlanforgeCount: tomlInfo.legacyCount
      };
    }
    const doc = configExists ? readJsonObjSafe(t.configPath) : null;
    const map = doc ? getServerMap(doc, t.shape) : {};
    const globalInstalled = scriptInstalled && isGlobalRouterEntry(map.planforge);
    const legacyPlanforgeCount = Object.keys(map).filter((k) => LEGACY_SERVER_RE.test(k)).length;
    return {
      ...t,
      configExists,
      parentExists,
      globalInstalled,
      legacyPlanforgeCount
    };
  });

  return {
    scriptPath,
    scriptInstalled,
    activeProjectDir,
    targets,
    installedCount: targets.filter((t) => t.globalInstalled).length,
    legacyTotalCount: targets.reduce((sum, t) => sum + t.legacyPlanforgeCount, 0)
  };
}

export function prepareActiveProjectPointer(projectDir: string, homeOverride?: string) {
  const file = getActiveProjectPointerPath(homeOverride);
  const dir = path.dirname(file);
  const conflict = () => new ProjectConflict("~/.planforge/active-project.json");
  const read = () => {
    const parent = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (parent && (!parent.isDirectory() || parent.isSymbolicLink())) throw conflict();
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) return null;
    if (!stat.isFile() || stat.nlink !== 1) throw conflict();
    const raw = fs.readFileSync(file, "utf8");
    const doc = readJsonObjSafe(file);
    if (!doc || typeof doc.projectDir !== "string" || typeof doc.updatedAt !== "string" ||
        !Number.isFinite(Date.parse(doc.updatedAt)) || raw !== JSON.stringify({ projectDir: doc.projectDir, updatedAt: doc.updatedAt }, null, 2) + "\n") {
      throw conflict();
    }
    return doc.projectDir;
  };
  const previous = read();
  const next = projectDir.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return () => {
    if (read() !== previous) throw conflict();
    if (previous === next) return;
    fs.mkdirSync(dir, { recursive: true });
    const text = JSON.stringify({ projectDir: next, updatedAt: new Date().toISOString() }, null, 2) + "\n";
    if (previous === null) return fs.writeFileSync(file, text, { flag: "wx" });
    const tmp = file + ".tmp-" + randomUUID();
    fs.writeFileSync(tmp, text, { flag: "wx" });
    try {
      if (read() !== previous) throw conflict();
      fs.renameSync(tmp, file);
    } finally { fs.rmSync(tmp, { force: true }); }
  };
}

export function updateActiveProjectPointer(projectDir: string, homeOverride?: string): void {
  prepareActiveProjectPointer(projectDir, homeOverride)();
}

export function installGlobalMcpForIdes(opts?: {
  homeOverride?: string;
  targetKeys?: string[];
  pruneLegacy?: boolean;
}): {
  scriptPath: string;
  updatedTargets: Array<{ key: string; label: string; configPath: string; prunedCount: number }>;
  skippedTargets: Array<{ key: string; label: string; reason: string }>;
  status: GlobalMcpStatusReport;
} {
  const scriptPath = getGlobalMcpScriptPath(opts?.homeOverride);
  fs.mkdirSync(path.dirname(scriptPath), { recursive: true });
  fs.writeFileSync(scriptPath, buildGlobalMcpRouterScript(), "utf8");

  const normScript = scriptPath.replace(/\\/g, "/");
  const allTargets = listKnownIdeConfigTargets(opts?.homeOverride);
  const wanted = opts?.targetKeys?.length ? new Set(opts.targetKeys) : null;

  const updatedTargets: Array<{ key: string; label: string; configPath: string; prunedCount: number }> = [];
  const skippedTargets: Array<{ key: string; label: string; reason: string }> = [];

  for (const t of allTargets) {
    const parentExists = fs.existsSync(path.dirname(t.configPath));
    const configExists = fs.existsSync(t.configPath);
    if (wanted) {
      if (!wanted.has(t.key)) continue;
    } else if (!configExists && !parentExists && t.key !== "agy") {
      continue;
    }

    if (t.shape === "toml") {
      const existingRaw = configExists ? fs.readFileSync(t.configPath, "utf8") : "";
      const { content, prunedCount } = upsertCodexTomlMcpServer(existingRaw, "planforge", [normScript], {
        pruneLegacy: Boolean(opts?.pruneLegacy)
      });
      fs.mkdirSync(path.dirname(t.configPath), { recursive: true });
      fs.writeFileSync(t.configPath, content, "utf8");
      updatedTargets.push({ key: t.key, label: t.label, configPath: t.configPath, prunedCount });
      continue;
    }

    let doc: Record<string, unknown>;
    if (configExists) {
      const parsed = readJsonObjSafe(t.configPath);
      if (!parsed) {
        skippedTargets.push({
          key: t.key,
          label: t.label,
          reason: "File konfigurasi JSON rusak — dilewati agar tidak menimpa data."
        });
        continue;
      }
      doc = parsed;
    } else {
      doc = {};
    }

    let map: Record<string, unknown>;
    if (t.shape === "mcp") {
      const mcpObj =
        doc.mcp && typeof doc.mcp === "object" && !Array.isArray(doc.mcp)
          ? (doc.mcp as Record<string, unknown>)
          : {};
      const srvObj =
        mcpObj.servers && typeof mcpObj.servers === "object" && !Array.isArray(mcpObj.servers)
          ? (mcpObj.servers as Record<string, unknown>)
          : {};
      map = { ...srvObj };
      map.planforge = {
        type: "local",
        command: ["node", normScript],
        environment: {},
        enabled: true
      };
      let prunedCount = 0;
      if (opts?.pruneLegacy) {
        for (const k of Object.keys(map)) {
          if (LEGACY_SERVER_RE.test(k)) {
            delete map[k];
            prunedCount++;
          }
        }
      }
      doc.mcp = { ...mcpObj, servers: map };
      fs.mkdirSync(path.dirname(t.configPath), { recursive: true });
      fs.writeFileSync(t.configPath, JSON.stringify(doc, null, 2) + "\n", "utf8");
      updatedTargets.push({ key: t.key, label: t.label, configPath: t.configPath, prunedCount });
      continue;
    }

    const rootKey = t.shape === "servers" ? "servers" : "mcpServers";
    const existing =
      doc[rootKey] && typeof doc[rootKey] === "object" && !Array.isArray(doc[rootKey])
        ? (doc[rootKey] as Record<string, unknown>)
        : {};
    map = { ...existing };
    map.planforge =
      t.shape === "servers"
        ? { type: "stdio", command: "node", args: [normScript] }
        : { command: "node", args: [normScript], env: {}, disabled: false, timeout: 600 };

    let prunedCount = 0;
    if (opts?.pruneLegacy) {
      for (const k of Object.keys(map)) {
        if (LEGACY_SERVER_RE.test(k)) {
          delete map[k];
          prunedCount++;
        }
      }
    }
    doc[rootKey] = map;
    fs.mkdirSync(path.dirname(t.configPath), { recursive: true });
    fs.writeFileSync(t.configPath, JSON.stringify(doc, null, 2) + "\n", "utf8");
    updatedTargets.push({ key: t.key, label: t.label, configPath: t.configPath, prunedCount });
  }

  return {
    scriptPath,
    updatedTargets,
    skippedTargets,
    status: inspectGlobalMcpStatus(opts?.homeOverride)
  };
}

/**
 * Generates the zero-dependency Global Universal PlanForge MCP Router (`~/.planforge/global-mcp.mjs`).
 * Install ONCE per IDE; dynamically routes every tool call to `<projectDir>/worker.mjs mcp --dir <projectDir>`
 * with lazy child lifecycle, automatic idle cleanup, and zero orphan worker processes on exit.
 */
export function buildGlobalMcpRouterScript(): string {
  return `#!/usr/bin/env node
// PlanForge Global Universal MCP Router (Install 1x -> works across ALL PlanForge projects!)
// Zero dependencies. Routes tool calls by \`projectDir\` to each project's local \`worker.mjs\`.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROUTER_DIR = path.dirname(fileURLToPath(import.meta.url));
function resolvePointerFile() {
  const localSibling = path.join(ROUTER_DIR, "active-project.json");
  if (fs.existsSync(localSibling)) return localSibling;
  try {
    const h = os.homedir();
    if (h) return path.join(h, ".planforge", "active-project.json");
  } catch {}
  return localSibling;
}
const ACTIVE_POINTER_FILE = resolvePointerFile();
const IDLE_REAP_MS = 15 * 60 * 1000;

const PROJECT_DIR_PROP = {
  projectDir: {
    type: "string",
    description:
      "Path absolut folder proyek PlanForge target (mis. D:/PROJECTS/proyek-saya). Wajib diisi agar tidak salah proyek."
  }
};

const READ_ONLY_HINT = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
};
const WORKFLOW_MUTATE_HINT = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: false
};

const GLOBAL_TOOLS = [
  {
    name: "plan_status",
    description: "Cek status ledger PlanForge, folder proyek aktual, dan progres task.",
    inputSchema: { type: "object", properties: { ...PROJECT_DIR_PROP } },
    annotations: { ...READ_ONLY_HINT }
  },
  {
    name: "audit_plan",
    description: "Audit kesehatan plan.json & gates.json sebelum mulai mengerjakan task.",
    inputSchema: { type: "object", properties: { ...PROJECT_DIR_PROP } },
    annotations: { ...READ_ONLY_HINT }
  },
  {
    name: "gate_list",
    description: "Daftar gerbang keras (hard checks) dan ritme GILIRAN proyek.",
    inputSchema: { type: "object", properties: { ...PROJECT_DIR_PROP } },
    annotations: { ...READ_ONLY_HINT }
  },
  {
    name: "next_task",
    description: "Ambil tepat 1 task berikutnya (atau GILIRAN penuh jika jatuh tempo).",
    inputSchema: { type: "object", properties: { ...PROJECT_DIR_PROP } },
    annotations: { ...WORKFLOW_MUTATE_HINT }
  },
  {
    name: "get_task",
    description: "Baca detail lengkap satu task berdasarkan ID (mis. T-001).",
    inputSchema: {
      type: "object",
      properties: { ...PROJECT_DIR_PROP, id: { type: "string", description: "ID task (mis. T-001)" } },
      required: ["id"]
    },
    annotations: { ...READ_ONLY_HINT }
  },
  {
    name: "mark_done",
    description:
      "Laporkan task/GILIRAN selesai dengan bukti nyata. Worker v2 menjalankan gerbang & melaporkan status Git (jika >25 detik, mengembalikan jobId untuk dipantau lewat verify_status).",
    inputSchema: {
      type: "object",
      properties: {
        ...PROJECT_DIR_PROP,
        id: { type: "string", description: "ID task atau GILIRAN (mis. T-001 / GILIRAN-1)" },
        verification: { type: "string", description: "Perintah & output verifikasi asli" },
        files: { type: "array", items: { type: "string" }, description: "Klaim hanya file relatif yang seluruh perubahannya milik agen. Tanpa daftar tidak ada auto-commit." }
      },
      required: ["id", "verification"]
    },
    annotations: { ...WORKFLOW_MUTATE_HINT }
  },
  {
    name: "verify_status",
    description: "Cek progres atau hasil akhir job verifikasi background dari mark_done (anti-timeout 3 menit).",
    inputSchema: {
      type: "object",
      properties: {
        ...PROJECT_DIR_PROP,
        jobId: { type: "string", description: "ID job dari mark_done (opsional — kosongkan untuk job terakhir)" }
      }
    },
    annotations: { ...READ_ONLY_HINT }
  },
  {
    name: "mark_blocked",
    description: "Laporkan task terkendala faktor eksternal nyata (kredensial/izin sistem tidak ada).",
    inputSchema: {
      type: "object",
      properties: {
        ...PROJECT_DIR_PROP,
        id: { type: "string", description: "ID task" },
        reason: { type: "string", description: "Alasan kendala eksternal nyata" }
      },
      required: ["id", "reason"]
    },
    annotations: { ...WORKFLOW_MUTATE_HINT }
  },
  {
    name: "mark_failed",
    description: "Tandai task/GILIRAN gagal setelah percobaan perbaikan tidak berhasil.",
    inputSchema: {
      type: "object",
      properties: {
        ...PROJECT_DIR_PROP,
        id: { type: "string", description: "ID task/GILIRAN" },
        reason: { type: "string", description: "Ringkasan penyebab gagal" }
      },
      required: ["id", "reason"]
    },
    annotations: { ...WORKFLOW_MUTATE_HINT }
  },
  {
    name: "retry_blocked",
    description:
      "Buka kunci task yang berstatus terkendala/gagal (mis. T-008) agar bisa dicoba ulang tanpa mengulang task yang sudah selesai. Jika verification diisi, langsung menjalankan ulang mark_done.",
    inputSchema: {
      type: "object",
      properties: {
        ...PROJECT_DIR_PROP,
        id: { type: "string", description: "ID task terkendala/gagal (mis. T-008)" },
        verification: { type: "string", description: "Opsional: bukti/perintah verifikasi untuk langsung menjalankan ulang mark_done." },
        files: { type: "array", items: { type: "string" }, description: "Klaim hanya file relatif yang seluruh perubahannya milik agen. Tanpa daftar tidak ada auto-commit." }
      },
      required: ["id"]
    },
    annotations: { ...WORKFLOW_MUTATE_HINT }
  },
  {
    name: "doctor",
    description:
      "Diagnostik lengkap PlanForge: cek koneksi MCP, versi & PID worker aktif vs disk, port dinamis server dev, dan browser headless/CDP.",
    inputSchema: {
      type: "object",
      properties: { ...PROJECT_DIR_PROP }
    },
    annotations: { ...READ_ONLY_HINT }
  }
];

function sendOut(obj) {
  process.stdout.write(JSON.stringify(obj) + "\\n");
}

function normDirKey(dir) {
  return path.resolve(dir).replace(/\\\\/g, "/").replace(/\\/+$/, "").toLowerCase();
}

function resolveProjectDir(args) {
  const explicit = String((args && (args.projectDir || args.dir)) || "").trim();
  if (explicit) return path.resolve(explicit);

  // If process cwd itself is a PlanForge project, prefer it
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, ".planforge", "plan.json"))) {
    return cwd;
  }

  // Fallback to active project pointer written by PlanForge 1-Klik Connect
  try {
    if (fs.existsSync(ACTIVE_POINTER_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ACTIVE_POINTER_FILE, "utf8"));
      if (parsed && typeof parsed.projectDir === "string" && parsed.projectDir.trim()) {
        return path.resolve(parsed.projectDir.trim());
      }
    }
  } catch {}
  return null;
}

const pool = new Map();

function killSession(key) {
  const entry = pool.get(key);
  if (!entry) return;
  pool.delete(key);
  if (entry.idleTimer) clearTimeout(entry.idleTimer);
  for (const [, pending] of entry.pending) {
    clearTimeout(pending.timer);
    pending.reject(new Error("Sesi worker proyek ditutup."));
  }
  entry.pending.clear();
  try { entry.proc.kill(); } catch {}
}

function killAllSessions() {
  for (const key of Array.from(pool.keys())) {
    killSession(key);
  }
}

process.on("exit", killAllSessions);
process.on("SIGINT", () => { killAllSessions(); process.exit(0); });
process.on("SIGTERM", () => { killAllSessions(); process.exit(0); });

function getOrSpawnSession(projectDir) {
  const key = normDirKey(projectDir);
  const existing = pool.get(key);
  if (existing && !existing.proc.killed && existing.proc.exitCode === null) {
    if (existing.idleTimer) clearTimeout(existing.idleTimer);
    existing.idleTimer = setTimeout(() => killSession(key), IDLE_REAP_MS);
    existing.idleTimer.unref();
    return existing;
  }

  const workerFile = path.join(projectDir, "worker.mjs");
  const proc = spawn(process.execPath, [workerFile, "mcp", "--dir", projectDir], {
    cwd: projectDir,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true
  });

  const session = {
    key,
    projectDir,
    proc,
    nextId: 1,
    buf: "",
    pending: new Map(),
    initialized: false,
    initPromise: null,
    idleTimer: null
  };

  session.idleTimer = setTimeout(() => killSession(key), IDLE_REAP_MS);
  session.idleTimer.unref();

  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (chunk) => {
    session.buf += chunk;
    let idx;
    while ((idx = session.buf.indexOf("\\n")) >= 0) {
      const line = session.buf.slice(0, idx).trim();
      session.buf = session.buf.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        const p = session.pending.get(Number(msg.id));
        if (p) {
          session.pending.delete(Number(msg.id));
          clearTimeout(p.timer);
          p.resolve(msg);
        }
      } catch {}
    }
  });

  proc.on("exit", () => {
    killSession(key);
  });

  pool.set(key, session);
  return session;
}

function rpcToSession(session, method, params, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const id = session.nextId++;
    const timer = setTimeout(() => {
      session.pending.delete(id);
      reject(new Error("Worker proyek timeout saat memproses " + method));
    }, timeoutMs);
    session.pending.set(id, { resolve, reject, timer });
    session.proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\\n");
  });
}

async function ensureSessionReady(session) {
  if (session.initialized) return;
  if (!session.initPromise) {
    session.initPromise = rpcToSession(session, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "planforge-global-router", version: "2.0.0" }
    }, 15000).then(() => {
      session.initialized = true;
    });
  }
  await session.initPromise;
}

async function handleToolCall(name, rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? { ...rawArgs } : {};
  const projectDir = resolveProjectDir(args);
  delete args.projectDir;
  delete args.dir;

  if (!projectDir) {
    return {
      content: [
        {
          type: "text",
          text: "Folder proyek belum ditentukan. Kirim parameter \`projectDir\` (mis. \`D:/PROJECTS/proyek-saya\`) atau jalankan 1-Klik Connect di PlanForge terlebih dahulu."
        }
      ]
    };
  }

  const workerFile = path.join(projectDir, "worker.mjs");
  const planFile = path.join(projectDir, ".planforge", "plan.json");
  if (!fs.existsSync(workerFile) || !fs.existsSync(planFile)) {
    return {
      content: [
        {
          type: "text",
          text:
            "Folder \`" +
            projectDir.replace(/\\\\/g, "/") +
            "\` belum terhubung ke PlanForge (worker.mjs atau .planforge/plan.json tidak ditemukan). Jalankan 1-Klik Connect di PlanForge ke folder tersebut."
        }
      ]
    };
  }

  const session = getOrSpawnSession(projectDir);
  await ensureSessionReady(session);
  const res = await rpcToSession(session, "tools/call", { name, arguments: args }, 120000);
  if (res.error) {
    return {
      content: [{ type: "text", text: "Error dari worker proyek: " + (res.error.message || JSON.stringify(res.error)) }]
    };
  }
  return res.result || { content: [{ type: "text", text: "OK" }] };
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== "object") return;
  const { id, method, params } = msg;
  if (id === undefined || id === null) return;

  try {
    if (method === "initialize") {
      sendOut({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: (params && params.protocolVersion) || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "planforge-global-mcp", version: "2.0.0" }
        }
      });
      return;
    }
    if (method === "ping") {
      sendOut({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      sendOut({ jsonrpc: "2.0", id, result: { tools: GLOBAL_TOOLS } });
      return;
    }
    if (method === "tools/call") {
      const toolName = params && params.name;
      const toolArgs = params && params.arguments;
      const result = await handleToolCall(toolName, toolArgs);
      sendOut({ jsonrpc: "2.0", id, result });
      return;
    }
    sendOut({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method tidak dikenal: " + method } });
  } catch (err) {
    sendOut({
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: err instanceof Error ? err.message : String(err) }
    });
  }
}

let lineBuf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  lineBuf += chunk;
  let idx;
  while ((idx = lineBuf.indexOf("\\n")) >= 0) {
    const line = lineBuf.slice(0, idx).trim();
    lineBuf = lineBuf.slice(idx + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      void handleMessage(msg);
    } catch {}
  }
});
process.stdin.on("end", () => {
  killAllSessions();
});
`;
}
