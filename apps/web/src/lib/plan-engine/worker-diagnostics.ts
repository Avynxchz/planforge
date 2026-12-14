import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { WorkerProcessStatus } from "./monitor-helpers";

const execFileAsync = promisify(execFile);

const MCP_CONFIG_CANDIDATES = [
  ".codex/config.toml",
  ".agents/mcp_config.json",
  ".mcp.json",
  ".cursor/mcp.json",
  ".vscode/mcp.json",
  "opencode.json"
];

interface CachedWorkerProbe {
  at: number;
  value: WorkerProcessStatus;
}

const workerProbeCache = new Map<string, CachedWorkerProbe>();
const WORKER_PROBE_TTL_MS = 10_000;

function normalizeDirKey(dir: string): string {
  return path.resolve(dir).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

function extractDirArg(cmdLine: string): string | null {
  const tokens = Array.from(
    String(cmdLine || "").matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g),
    (m) => m[1] ?? m[2] ?? m[3] ?? ""
  );
  const idx = tokens.findIndex((t) => t === "--dir");
  if (idx >= 0 && tokens[idx + 1]) return tokens[idx + 1];
  const eq = tokens.find((t) => t.startsWith("--dir="));
  if (eq) return eq.slice("--dir=".length);
  return null;
}

async function listNodeWorkerProcesses(): Promise<Array<{ pid: number; startMs: number; cmd: string }>> {
  try {
    if (process.platform === "win32") {
      const psScript =
        "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*worker.mjs*' } | ForEach-Object " +
        "{ \"$($_.ProcessId)|$([Math]::Round((New-TimeSpan -Start ([DateTime]::new(1970,1,1,0,0,0,[DateTimeKind]::Utc)) -End $_.CreationDate.ToUniversalTime()).TotalMilliseconds))|$($_.CommandLine)\" }";
      const { stdout } = await execFileAsync("powershell", ["-NoProfile", "-Command", psScript], {
        timeout: 4000,
        windowsHide: true
      });
      return String(stdout || "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [pidStr, startStr, ...rest] = line.split("|");
          return {
            pid: Number(pidStr) || 0,
            startMs: Number(startStr) || 0,
            cmd: rest.join("|")
          };
        })
        .filter((p) => p.pid > 0 && /\bworker\.mjs\b/i.test(p.cmd) && /\bmcp\b/i.test(p.cmd));
    }

    const { stdout } = await execFileAsync("ps", ["-eo", "pid=,etimes=,args="], { timeout: 3000 });
    const now = Date.now();
    return String(stdout || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const m = /^(\d+)\s+(\d+)\s+(.+)$/.exec(line);
        if (!m) return null;
        return {
          pid: Number(m[1]),
          startMs: now - Number(m[2]) * 1000,
          cmd: m[3]
        };
      })
      .filter((p): p is { pid: number; startMs: number; cmd: string } =>
        Boolean(p && p.pid > 0 && /\bworker\.mjs\b/i.test(p.cmd) && /\bmcp\b/i.test(p.cmd))
      );
  } catch {
    return [];
  }
}

/**
 * Lightweight live MCP worker detector for Monitor polling.
 * Checks running `worker.mjs mcp --dir <projectDir>` processes without executing build/test gates,
 * cached for 10 seconds per folder so 5s Monitor auto-refresh stays instant.
 */
export async function detectLiveMcpWorkerProcess(
  projectDir: string,
  opts?: { bypassCache?: boolean }
): Promise<WorkerProcessStatus> {
  const key = normalizeDirKey(projectDir);
  const cached = workerProbeCache.get(key);
  if (!opts?.bypassCache && cached && Date.now() - cached.at < WORKER_PROBE_TTL_MS) {
    return cached.value;
  }

  const workerPath = path.join(projectDir, "worker.mjs");
  const planPath = path.join(projectDir, ".planforge", "plan.json");
  const workerInstalled = fs.existsSync(workerPath);
  const mcpConfigPresent = MCP_CONFIG_CANDIDATES.some((rel) => fs.existsSync(path.join(projectDir, rel)));

  let result: WorkerProcessStatus;
  if (!workerInstalled) {
    result = {
      state: "not_installed",
      pid: null,
      workerInstalled: false,
      mcpConfigPresent,
      ageMinutes: null,
      label: "Worker Belum Terpasang",
      detail: "Klik 1-Klik Connect & Pasang MCP di tab Connect untuk memasang worker.mjs."
    };
  } else {
    const procs = await listNodeWorkerProcesses();
    const matched = procs.find((p) => {
      const dirArg = extractDirArg(p.cmd);
      return dirArg ? normalizeDirKey(dirArg) === key : false;
    });

    if (matched) {
      const workerMtime = fs.statSync(workerPath).mtimeMs;
      const planMtime = fs.existsSync(planPath) ? fs.statSync(planPath).mtimeMs : 0;
      const isStale = matched.startMs > 0 && (matched.startMs + 2000 < workerMtime || matched.startMs + 2000 < planMtime);
      const ageMinutes =
        matched.startMs > 0 ? Math.max(0, Math.round((Date.now() - matched.startMs) / 60000)) : null;

      result = isStale
        ? {
            state: "stale",
            pid: matched.pid,
            workerInstalled: true,
            mcpConfigPresent,
            ageMinutes,
            label: `MCP Perlu Refresh (PID ${matched.pid})`,
            detail: "Proses worker mulai sebelum plan.json/worker.mjs terbaru ditulis. Reload MCP atau Refresh di Connect."
          }
        : {
            state: "running",
            pid: matched.pid,
            workerInstalled: true,
            mcpConfigPresent,
            ageMinutes,
            label: `MCP Worker Aktif (PID ${matched.pid})`,
            detail: `Connector MCP terhubung ke folder ini${ageMinutes != null ? ` · aktif ${ageMinutes} menit` : ""}.`
          };
    } else {
      result = {
        state: "standby",
        pid: null,
        workerInstalled: true,
        mcpConfigPresent,
        ageMinutes: null,
        label: "Worker Standby",
        detail: mcpConfigPresent
          ? "worker.mjs & MCP config terpasang; proses MCP akan otomatis menyala saat IDE memanggil connector."
          : "worker.mjs terpasang di folder ini (mode CLI atau menunggu pemasangan MCP IDE)."
      };
    }
  }

  workerProbeCache.set(key, { at: Date.now(), value: result });
  return result;
}

export interface WorkerAuditSummary {
  ok: boolean;
  exitCode: number;
  tasks: number;
  errors: number;
  warnings: number;
  errorLines: string[];
  warnLines: string[];
  raw: string;
}

export interface WorkerDoctorSummary {
  state: "connected_fresh" | "stale" | "waiting_ide" | "not_installed";
  pid: number | null;
  browserDetected: boolean;
  browserPath: string;
  behaviorTasks: number;
  missingUiBehavior: number;
  summary: string;
  raw: string;
  v2Checks?: {
    mcp: string;
    workerVersion: string;
    dynamicPort: string;
    browserCdp: string;
    blockedTasks: string;
  } | null;
}

export interface McpConfigEntry {
  scope: "local" | "global";
  agentKey: string;
  path: string;
  serverName: string;
  command: string;
  args: string[];
  targetScript: string | null;
  scriptExists: boolean;
  parseError?: string | null;
}

export interface McpConfigConflict {
  agentKey: string;
  serverName: string;
  localPath: string;
  globalPath: string;
  localTarget: string;
  globalTarget: string;
  message: string;
}

export interface McpServerProbeResult {
  label: string;
  scope: "local" | "global";
  scriptPath: string;
  args: string[];
  scriptExists: boolean;
  started: boolean;
  handshakeOk: boolean;
  latencyMs: number;
  serverName: string | null;
  serverVersion: string | null;
  toolCount: number;
  tools: string[];
  missingRequiredTools: string[];
  exitCode: number | null;
  error: string | null;
}

export interface CodexTrustStatus {
  globalConfigPath: string;
  globalConfigExists: boolean;
  trusted: boolean | null;
  matchedKey: string | null;
  note: string;
}

export interface CodexToolApprovalsStatus {
  checked: boolean;
  approvedTools: string[];
  missingTools: string[];
  partial: boolean;
  note: string;
}

export interface McpCheckReport {
  checkedAt: string;
  projectDir: string;
  platform: string;
  nodePath: string;
  nodeVersion: string;
  homeDir: string;
  homeResolved: boolean;
  codexHome: string | null;
  layers: {
    configSaved: {
      ok: boolean;
      status: "ok" | "conflict" | "missing";
      summary: string;
      localCount: number;
      globalCount: number;
    };
    serverHandshake: {
      ok: boolean;
      status: "ok" | "failed" | "missing";
      summary: string;
      toolCount: number;
      latencyMs: number | null;
    };
    agentHostVisibility: {
      status: "unverifiable_outside_host";
      summary: string;
      guidance: string[];
    };
  };
  configs: McpConfigEntry[];
  conflicts: McpConfigConflict[];
  codexTrust: CodexTrustStatus;
  codexToolApprovals?: CodexToolApprovalsStatus;
  probes: McpServerProbeResult[];
  windowsNotes: string[];
  cliFallbackCommand: string;
}

export interface WorkerDiagnosticsReport {
  workerInstalled: boolean;
  planExists: boolean;
  refreshed: boolean;
  refreshNote: string;
  audit: WorkerAuditSummary;
  doctor: WorkerDoctorSummary;
  mcpCheck?: McpCheckReport | null;
}

export function parseMcpCheckOutput(raw: string): McpCheckReport | null {
  const text = String(raw || "").trim();
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as McpCheckReport;
    if (!parsed || typeof parsed !== "object" || !parsed.layers?.configSaved || !parsed.layers?.serverHandshake) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseWorkerAuditOutput(raw: string, exitCode: number): WorkerAuditSummary {
  const lines = String(raw || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let tasks = 0;
  let errors = 0;
  let warnings = 0;

  for (const line of lines) {
    const m = /AUDIT\s+(\d+)\s+task\s*[^\d]+(\d+)\s+error\s*[^\d]+(\d+)\s+warning/i.exec(line);
    if (m) {
      tasks = Number(m[1]);
      errors = Number(m[2]);
      warnings = Number(m[3]);
      break;
    }
  }

  const errorLines = lines.filter((l) => l.startsWith("!!"));
  const warnLines = lines.filter((l) => l.startsWith("!") && !l.startsWith("!!"));

  if (errors === 0 && errorLines.length > 0) {
    errors = errorLines.length;
  }

  return {
    ok: exitCode === 0 && errors === 0,
    exitCode,
    tasks,
    errors,
    warnings,
    errorLines: errorLines.slice(0, 10),
    warnLines: warnLines.slice(0, 10),
    raw: raw.trim()
  };
}

export function parseWorkerDoctorOutput(raw: string): WorkerDoctorSummary {
  const text = String(raw || "");
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const browserLine = lines.find((l) => /ok\s+browser:/i.test(l));
  const browserDetected = Boolean(browserLine);
  const browserPath = browserLine ? browserLine.replace(/^.*browser:\s*/i, "").trim() : "";

  let behaviorTasks = 0;
  let missingUiBehavior = 0;
  const behMatch = /(\d+)\s+task punya behavior\s*[^\d]+(\d+)\s+task menyentuh UI/i.exec(text);
  if (behMatch) {
    behaviorTasks = Number(behMatch[1]);
    missingUiBehavior = Number(behMatch[2]);
  }

  const v2Mcp = lines.find((l) => /^1\.\s*Koneksi MCP/i.test(l)) || "";
  const v2Ver = lines.find((l) => /^2\.\s*Worker Aktif vs Disk/i.test(l)) || "";
  const v2Port = lines.find((l) => /^3\.\s*Server Dev & Port Dinamis/i.test(l)) || "";
  const v2Cdp = lines.find((l) => /^4\.\s*Browser Headless\/CDP/i.test(l)) || "";
  const v2Blocked = lines.find((l) => /^5\.\s*Task Terkendala/i.test(l)) || "";
  const v2Checks =
    v2Mcp || v2Ver || v2Port || v2Cdp || v2Blocked
      ? {
          mcp: v2Mcp.replace(/^1\.\s*Koneksi MCP[^:]*:\s*/i, ""),
          workerVersion: v2Ver.replace(/^2\.\s*Worker Aktif vs Disk:\s*/i, ""),
          dynamicPort: v2Port.replace(/^3\.\s*Server Dev & Port Dinamis:\s*/i, ""),
          browserCdp: v2Cdp.replace(/^4\.\s*Browser Headless\/CDP:\s*/i, ""),
          blockedTasks: v2Blocked.replace(/^5\.\s*Task Terkendala:\s*/i, "")
        }
      : null;

  const staleMatch = /!!\s*pid\s+(\d+).*(KODE LAMA|KARTU LAMA)/i.exec(text);
  if (staleMatch) {
    return {
      state: "stale",
      pid: Number(staleMatch[1]),
      browserDetected,
      browserPath,
      behaviorTasks,
      missingUiBehavior,
      summary: `Connector lama (PID ${staleMatch[1]}) masih aktif dengan ${staleMatch[2]}. Reload Window saja belum tentu mengganti proses lama — klik Refresh Koneksi untuk menyegarkannya.`,
      raw: text.trim(),
      v2Checks
    };
  }

  const freshMatch = /ok\s+pid\s+(\d+)\s*[^\n]*proyek sesuai/i.exec(text);
  if (freshMatch) {
    return {
      state: "connected_fresh",
      pid: Number(freshMatch[1]),
      browserDetected,
      browserPath,
      behaviorTasks,
      missingUiBehavior,
      summary: `Connector MCP aktif & sinkron (PID ${freshMatch[1]}). IDE siap langsung mengeksekusi task.`,
      raw: text.trim(),
      v2Checks
    };
  }

  return {
    state: "waiting_ide",
    pid: null,
    browserDetected,
    browserPath,
    behaviorTasks,
    missingUiBehavior,
    summary:
      "File & rencana sudah siap. Connector MCP akan otomatis menyala begitu kamu reload MCP atau tempel Prompt Kickoff di IDE.",
    raw: text.trim(),
    v2Checks
  };
}

async function runWorkerCmd(
  workerPath: string,
  args: string[],
  cwd: string
): Promise<{ exitCode: number; output: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [workerPath, ...args], {
      cwd,
      timeout: 20000
    });
    return { exitCode: 0, output: [stdout, stderr].filter(Boolean).join("\n").trim() };
  } catch (err) {
    const e = err as Error & { code?: number | string; stdout?: string; stderr?: string };
    const exitCode = typeof e.code === "number" ? e.code : 1;
    const output = [e.stdout, e.stderr, !e.stdout && !e.stderr ? e.message : ""]
      .filter(Boolean)
      .join("\n")
      .trim();
    return { exitCode, output };
  }
}

export async function runWorkerDiagnostics(
  projectDir: string,
  opts?: { forceRefresh?: boolean; autoRefreshStale?: boolean; agentKey?: string }
): Promise<WorkerDiagnosticsReport> {
  const workerPath = path.join(projectDir, "worker.mjs");
  const planPath = path.join(projectDir, ".planforge", "plan.json");
  const workerInstalled = fs.existsSync(workerPath);
  const planExists = fs.existsSync(planPath);

  if (!workerInstalled || !planExists) {
    return {
      workerInstalled,
      planExists,
      refreshed: false,
      refreshNote: "",
      audit: {
        ok: false,
        exitCode: 1,
        tasks: 0,
        errors: 1,
        warnings: 0,
        errorLines: [
          !workerInstalled
            ? "worker.mjs belum terpasang di folder proyek."
            : ".planforge/plan.json belum ada di folder proyek."
        ],
        warnLines: [],
        raw: ""
      },
      doctor: {
        state: "not_installed",
        pid: null,
        browserDetected: false,
        browserPath: "",
        behaviorTasks: 0,
        missingUiBehavior: 0,
        summary: "Klik 1-Klik Connect & Pasang MCP terlebih dahulu untuk memasang PlanForge ke folder ini.",
        raw: ""
      },
      mcpCheck: null
    };
  }

  let refreshed = false;
  let refreshNote = "";

  if (opts?.forceRefresh) {
    const refRes = await runWorkerCmd(workerPath, ["refresh", "--dir", projectDir], projectDir);
    refreshed = true;
    refreshNote = refRes.output.split(/\r?\n/).slice(0, 2).join(" ").trim();
  }

  const auditRes = await runWorkerCmd(workerPath, ["cli", "audit", "--dir", projectDir], projectDir);
  const audit = parseWorkerAuditOutput(auditRes.output, auditRes.exitCode);

  let doctorRes = await runWorkerCmd(workerPath, ["doctor", "--dir", projectDir, "--no-gates"], projectDir);
  let doctor = parseWorkerDoctorOutput(doctorRes.output);

  if (!opts?.forceRefresh && opts?.autoRefreshStale && doctor.state === "stale") {
    const refRes = await runWorkerCmd(workerPath, ["refresh", "--dir", projectDir], projectDir);
    refreshed = true;
    refreshNote = refRes.output.split(/\r?\n/).slice(0, 2).join(" ").trim();
    doctorRes = await runWorkerCmd(workerPath, ["doctor", "--dir", projectDir, "--no-gates"], projectDir);
    doctor = parseWorkerDoctorOutput(doctorRes.output);
  }

  const mcpCheckArgs = ["cli", "mcp-check", "--json", "--dir", projectDir];
  const agentKey = String(opts?.agentKey || "").trim().toLowerCase();
  if (agentKey && agentKey !== "generic") {
    mcpCheckArgs.push("--agent", agentKey);
  }
  const mcpCheckRes = await runWorkerCmd(workerPath, mcpCheckArgs, projectDir);
  const mcpCheck = parseMcpCheckOutput(mcpCheckRes.output);

  return {
    workerInstalled,
    planExists,
    refreshed,
    refreshNote,
    audit,
    doctor,
    mcpCheck
  };
}
