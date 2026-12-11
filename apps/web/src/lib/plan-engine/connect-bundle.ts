import type { PlanBundle, PrdDoc, RoadmapDoc, TasksDoc } from "./schema.ts";
import { buildProjectDesignMarkdown } from "./design-system.ts";
import { exportPrdToMarkdown, exportSopToMarkdown } from "./studio-helpers.ts";
import { ensureWorkerReadyPlan, isHeavySsrProject } from "./worker-contract.ts";

export { ensureWorkerReadyPlan, exportSopToMarkdown };

export interface HardCheckRule {
  id: string;
  label: string;
  cmd: string;
  enabled: boolean;
  blocking: boolean;
}

export interface FullGateRule {
  id: string;
  label: string;
  enabled: boolean;
  prompt: string;
}

export interface GatesConfigV2 {
  agent: string;
  watchlist: string[];
  fullEvery: number;
  lightReview: string;
  hardChecks: HardCheckRule[];
  fullGates: FullGateRule[];
  limits: {
    maxCostUsd: number;
    maxCallsPerRun: number;
    maxCalls: number;
    fullAtMilestoneEnd?: boolean;
  };
}

export type ConnectMode = "global-mcp" | "cli-only" | "project-mcp";

export type McpConfigShape = "mcpServers" | "mcp" | "servers" | "toml";

export interface GlobalIdeTargetStatus {
  key: string;
  label: string;
  configPath: string;
  shape: McpConfigShape;
  configExists: boolean;
  parentExists: boolean;
  globalInstalled: boolean;
  legacyPlanforgeCount: number;
}

export interface GlobalMcpStatusReport {
  scriptPath: string;
  scriptInstalled: boolean;
  activeProjectDir: string | null;
  targets: GlobalIdeTargetStatus[];
  installedCount: number;
  legacyTotalCount: number;
}

export interface ConnectMetaV2 {
  projectDir: string;
  agentKey: string;
  serverName: string;
  fingerprint: string;
  connectedAt: string;
  connectMode?: ConnectMode;
}

export interface ConnectAgentInfo {
  key: string;
  label: string;
  file: string | null;
  shape: McpConfigShape;
  rules: string;
  globalPath?: string;
  hint: string;
}

export const CONNECT_AGENTS: Record<string, ConnectAgentInfo> = {
  agy: {
    key: "agy",
    label: "Antigravity IDE",
    file: ".agents/mcp_config.json",
    shape: "mcpServers",
    rules: "AGENTS.md",
    globalPath: "~/.gemini/config/mcp_config.json",
    hint: "Salin blok mcpServers ke ~/.gemini/config/mcp_config.json tanpa menghapus server lain, lalu restart Antigravity IDE."
  },
  cursor: {
    key: "cursor",
    label: "Cursor",
    file: ".cursor/mcp.json",
    shape: "mcpServers",
    rules: ".cursorrules",
    hint: "Buka Cursor > Settings > MCP lalu klik Refresh atau Add Server."
  },
  claude: {
    key: "claude",
    label: "Claude Code",
    file: ".mcp.json",
    shape: "mcpServers",
    rules: "CLAUDE.md",
    hint: "Claude Code otomatis membaca .mcp.json proyek, atau jalankan: claude mcp add <nama-server> -- node worker.mjs mcp"
  },
  vscode: {
    key: "vscode",
    label: "VS Code + Copilot",
    file: ".vscode/mcp.json",
    shape: "servers",
    rules: ".github/copilot-instructions.md",
    hint: "Buka Copilot Chat > Agent Mode > Tools > MCP Servers > Reload."
  },
  windsurf: {
    key: "windsurf",
    label: "Windsurf",
    file: ".windsurf/mcp_config.json",
    shape: "mcpServers",
    rules: ".windsurfrules",
    hint: "Buka Windsurf > MCP Config > Refresh/Add Server."
  },
  cline: {
    key: "cline",
    label: "Cline",
    file: ".cline/cline_mcp_settings.json",
    shape: "mcpServers",
    rules: ".clinerules",
    globalPath: "~/.cline/data/settings/cline_mcp_settings.json",
    hint: "Cline membaca konfigurasi global: salin blok JSON ke ~/.cline/data/settings/cline_mcp_settings.json."
  },
  opencode: {
    key: "opencode",
    label: "opencode",
    file: "opencode.json",
    shape: "mcp",
    rules: "AGENTS.md",
    hint: "opencode membaca opencode.json proyek secara otomatis (atau salin ke ~/.config/opencode/opencode.json)."
  },
  workbuddy: {
    key: "workbuddy",
    label: "WorkBuddy / CodeBuddy",
    file: ".mcp.json",
    shape: "mcpServers",
    rules: "AGENTS.md",
    globalPath: "%USERPROFILE%\\.workbuddy-ai\\mcp.json",
    hint: "Daftarkan connector di Settings > Connectors / MCP > Add Server (stdio) memakai blok .mcp.json."
  },
  codex: {
    key: "codex",
    label: "Codex CLI",
    file: ".codex/config.toml",
    shape: "toml",
    rules: "AGENTS.md",
    globalPath: "~/.codex/config.toml",
    hint: "Codex CLI otomatis membaca .codex/config.toml proyek (atau ~/.codex/config.toml). Bisa juga daftarkan lewat: codex mcp add <nama-server> -- node worker.mjs mcp"
  },
  generic: {
    key: "generic",
    label: "MCP Universal",
    file: ".planforge/mcp-universal.json",
    shape: "mcpServers",
    rules: "AGENTS.md",
    hint: "Tempel blok stdio MCP ke pengaturan klien MCP pilihanmu."
  }
};

export function defaultGatesConfig(agent = "agy"): GatesConfigV2 {
  return {
    agent,
    watchlist: [
      "Pastikan tidak ada error TypeScript, import putus, atau console error saat build & runtime.",
      "Dilarang menyetel typescript.ignoreBuildErrors: true atau eslint.ignoreDuringBuilds: true di next.config.* atau konfigurasi build.",
      "Ikuti .planforge/DESIGN.md: maks 2 tombol CTA di Hero, bar filter/tab muat 1 baris di desktop (0 orphan wrap), kontras logo/SVG >= 4.5:1 pada mode Terang & Gelap, dan 0 overflow di 320px-1440px.",
      "Disiplin Ponytail: tulis kode minimal, utamakan API native sebelum menambah library, dan hapus dependensi menganggur di package.json yang tidak di-import di src/.",
      "Jangan menyimpan secret/API key secara hardcode di kode frontend."
    ],
    fullEvery: 5,
    lightReview: [
      "Kamu reviewer, bukan penulis. Nilai HANYA task di atas.",
      "Cek: (1) semua acceptance criteria & kontrak publik terpenuhi, (2) verification dijalankan dan hijau,",
      "(3) prinsip Ponytail terpenuhi: tidak ada kode mati, duplikasi baru, wrapper spekulatif, atau dependensi menganggur di package.json,",
      "(4) kepatuhan pada .planforge/SOP.md (state machine sah, anti-race-condition/double-submit, tanpa silent catch, dan 5 kondisi UI) serta .planforge/DESIGN.md (anti-slop, kontras jelas, tanpa fitur di luar scope; improvisasi kualitas internal/UI Y > X TETAP SAH selama kontrak & tes hijau),",
      "(5) tidak ada TODO sementara yang tertinggal.",
      'Balas HANYA JSON: {"pass": true|false, "issues": ["<temuan + file:line>"], "fix": "<perbaikan>"}'
    ].join("\n"),
    hardChecks: [
      { id: "build", label: "Build + type-check", cmd: "npm run build", enabled: true, blocking: true },
      { id: "tsc", label: "Type-check (tsc)", cmd: "npx tsc --noEmit", enabled: false, blocking: true },
      { id: "test", label: "Test otomatis", cmd: "npm test", enabled: true, blocking: true },
      { id: "lint", label: "Lint & kode mati", cmd: "npm run lint", enabled: false, blocking: false }
    ],
    fullGates: [
      {
        id: "audit",
        label: "Audit menyeluruh",
        enabled: true,
        prompt:
          'Audit kualitas kode dari task {FROM} sampai {TO} tanpa menambah fitur. Periksa kepatuhan terhadap .planforge/SOP.md (transisi state machine, pencegahan race condition/double-submit, 5-state UI), cari bug batas (empty/null/0), state tidak konsisten, error ditelan diam-diam, dan celah keamanan dasar. Balas JSON: {"issues":[{"file":"","line":0,"severity":"high|med|low","what":"","why":""}]}'
      },
      {
        id: "fixbug",
        label: "Perbaiki bug hasil audit",
        enabled: true,
        prompt:
          'Perbaiki HANYA temuan severity high dan med dari audit barusan satu per satu tanpa mengubah perilaku tampilan atau menambah fitur. Balas JSON: {"fixed":["..."],"skipped":["..."],"reason_skipped":"..."}'
      },
      {
        id: "visual",
        label: "Visual Polish & Anti-Slop Redline",
        enabled: true,
        prompt:
          'Evaluasi tampilan UI nyata dari task {FROM} sampai {TO} berdasarkan .planforge/DESIGN.md & web-design-guidelines (cek desktop 1440px, mobile 390px, serta mode Terang & Gelap jika ada): pastikan 0 orphan wrap pada bar filter/tab, maks 2 tombol CTA utama di Hero, kontras logo/SVG & teks tajam (bukan kotak gelap seperti skeleton), focus ring & keyboard a11y lengkap, serta label Data contoh jujur. Perbaiki cacat visual yang ditemukan. Balas JSON: {"checked":["1440px","390px"],"fixed":["..."],"notes":"..."}'
      },
      {
        id: "refactor",
        label: "Rapikan & Ponytail Hygiene",
        enabled: true,
        prompt:
          'Refactor mengikuti prinsip Ponytail tanpa mengubah perilaku: hapus kode mati/duplikasi/abstraksi spekulatif, rapikan fungsi panjang, dan audit dependencies di package.json untuk MENGHAPUS paket menganggur yang tidak pernah di-import di src/. Hasil verifikasi WAJIB tetap hijau. Balas JSON: {"changed":["..."],"removed":["..."],"unused_deps_removed":["..."]}'
      },
      {
        id: "perf",
        label: "Performa & ukuran bundle",
        enabled: true,
        prompt:
          'Optimalkan performa render, hindari loop sinkron berat atau animasi non-GPU, pastikan modul/modal tidak aktif tidak boros resource, dan jaga ukuran bundle ringan tanpa mengubah fitur. Balas JSON: {"changes":["..."],"measured":"..."}'
      }
    ],
    limits: {
      maxCostUsd: 0,
      maxCallsPerRun: 120,
      maxCalls: 240,
      fullAtMilestoneEnd: false
    }
  };
}

/**
 * Detects whether the planned project uses TypeScript so `tsc --noEmit` can be enabled
 * automatically in gates.json (closing the `ignoreBuildErrors: true` loophole).
 */
export function isTypeScriptProject(bundle?: PlanBundle | null, starterId = ""): boolean {
  if (
    starterId === "nextjs-fullstack" ||
    starterId === "monorepo-fnb" ||
    starterId === "mobile-expo" ||
    starterId === "tanstack-start" ||
    starterId === "static-3d-web"
  ) {
    return true;
  }
  const stack = (bundle?.prd?.tech_stack || []).map((s) => `${s.layer} ${s.decision}`).join(" ");
  const tree = (bundle?.prd?.folder_tree || []).map((f) => f.path).join(" ");
  const files = (bundle?.tasks?.tasks || []).flatMap((t) => t.files_or_areas || []).join(" ");
  return /\btypescript\b|tsconfig\.json|\.tsx?\b/i.test(`${stack} ${tree} ${files}`);
}

/**
 * Recommends a safe `fullEvery` cadence:
 * - Legacy sync MCP (`v2Async: false`): Heavy SSR `1`, fast Vite/static `2`.
 * - Worker v2 Async + 2-Tier Hard Gates (`v2Async: true`): `5` (safe up to `10` without 3m MCP timeout).
 */
export function recommendedFullEvery(
  bundle?: PlanBundle | null,
  starterId = "",
  opts?: { v2Async?: boolean }
): number {
  if (opts?.v2Async) {
    return 5;
  }
  const isHeavy =
    starterId === "nextjs-fullstack" ||
    starterId === "monorepo-fnb" ||
    isHeavySsrProject(bundle?.prd, bundle?.tasks?.tasks);
  return isHeavy ? 1 : 2;
}

/**
 * Computes a safe call budget so a multi-milestone autopilot run finishes 100% of tasks
 * plus periodic GILIRAN full gates in a single session without pausing 1 task early.
 */
export function recommendedCallBudget(
  taskCount: number,
  fullEvery = 2
): { maxCallsPerRun: number; maxCalls: number; estimatedCalls: number } {
  const n = Math.max(0, Math.floor(Number(taskCount) || 0));
  const fe = Math.max(1, Math.floor(Number(fullEvery) || 2));
  if (n === 0) {
    return { maxCallsPerRun: 120, maxCalls: 240, estimatedCalls: 0 };
  }
  const estGiliran = Math.ceil(n / fe) + 1;
  // Each task & GILIRAN uses ~2 MCP calls (next_task + mark_done) plus ~1.5x retry buffer.
  const estimatedCalls = Math.ceil((n + estGiliran) * 3) + 16;
  const maxCallsPerRun = Math.max(120, Math.min(500, Math.ceil(estimatedCalls / 10) * 10));
  const maxCalls = Math.max(240, Math.min(2000, maxCallsPerRun * 2));
  return { maxCallsPerRun, maxCalls, estimatedCalls };
}

/**
 * Standard CRC32 byte-compatible with src/shared/plan-identity.mjs and PKZIP.
 */
const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32Bytes(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function canonicalize(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonicalize);
  if (v && typeof v === "object") {
    const src = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(src).sort()) out[k] = canonicalize(src[k]);
    return out;
  }
  return v;
}

/**
 * Computes the exact 8-hex CRC32 plan fingerprint matching PlanForge v1 worker.mjs.
 */
export function planFingerprintV2(plan: PlanBundle): string {
  const ts = Array.isArray(plan?.tasks?.tasks) ? plan.tasks!.tasks : [];
  const core = {
    brief: plan?.brief ?? null,
    prd: plan?.prd || {},
    roadmap: plan?.roadmap || {},
    tasks: {
      tasks: ts.map((t) => {
        const copy: Record<string, unknown> = { ...(t as unknown as Record<string, unknown>) };
        delete copy.status;
        return copy;
      })
    }
  };
  const encoded = new TextEncoder().encode(JSON.stringify(canonicalize(core)));
  return crc32Bytes(encoded).toString(16).padStart(8, "0");
}

export function mcpServerNameV2(projectDir: string): string {
  const dir = String(projectDir || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+$/, "");
  if (!dir) return "planforge";
  const normal = /^(?:[a-z]:\/|\/\/)/i.test(dir) ? dir.toLowerCase() : dir;
  const slug =
    normal
      .split("/")
      .pop()!
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "proyek";
  let hash = 2166136261;
  for (let i = 0; i < normal.length; i++) {
    hash = Math.imul(hash ^ normal.charCodeAt(i), 16777619);
  }
  return `planforge-${slug}-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function tomlQuote(value: string): string {
  return JSON.stringify(String(value));
}

function tomlTableKey(name: string): string {
  return /^[A-Za-z0-9_-]+$/.test(name) ? name : tomlQuote(name);
}

export function formatCodexMcpTomlSection(serverName: string, args: string[]): string {
  const key = tomlTableKey(serverName);
  const argsToml = `[${args.map((a) => tomlQuote(a)).join(", ")}]`;
  return [
    `[mcp_servers.${key}]`,
    `command = "node"`,
    `args = ${argsToml}`
  ].join("\n");
}

const LEGACY_TOML_SERVER_RE = /^planforge-.+-[a-f0-9]{8}$/i;

/**
 * Safely upserts `[mcp_servers.<serverName>]` into a Codex TOML config file without
 * disturbing other settings (model, approval_policy, or unrelated MCP servers).
 */
export function upsertCodexTomlMcpServer(
  existingRaw: string | null,
  serverName: string,
  args: string[],
  opts?: { pruneLegacy?: boolean }
): { content: string; prunedCount: number } {
  const source = String(existingRaw || "").replace(/\r\n/g, "\n");
  const lines = source ? source.split("\n") : [];
  const targetNorm = serverName.trim().toLowerCase();

  const out: string[] = [];
  let skipping = false;
  let prunedCount = 0;

  for (const line of lines) {
    const headerMatch = /^\s*\[\s*mcp_servers\.([^\]]+?)\s*\]\s*(?:#.*)?$/.exec(line);
    const anyTableMatch = /^\s*\[/.test(line);
    if (headerMatch) {
      const rawKey = headerMatch[1].trim().replace(/^["']|["']$/g, "");
      const subKey = rawKey.split(".")[0];
      if (subKey.toLowerCase() === targetNorm) {
        skipping = true;
        continue;
      }
      if (opts?.pruneLegacy && LEGACY_TOML_SERVER_RE.test(subKey)) {
        skipping = true;
        if (!rawKey.includes(".")) prunedCount++;
        continue;
      }
      skipping = false;
    } else if (anyTableMatch) {
      skipping = false;
    }
    if (!skipping) out.push(line);
  }

  while (out.length > 0 && out[out.length - 1].trim() === "") out.pop();
  const block = formatCodexMcpTomlSection(serverName, args);
  const merged = out.length > 0 ? `${out.join("\n")}\n\n${block}\n` : `${block}\n`;
  return { content: merged, prunedCount };
}

export function buildMcpSnippetV2(projectDir: string, agentKey: string): string {
  const normDir = projectDir.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  const workerPath = `${normDir}/worker.mjs`;
  const args = [workerPath, "mcp", "--dir", normDir];
  const agent = CONNECT_AGENTS[agentKey] || CONNECT_AGENTS.generic;
  const name = mcpServerNameV2(normDir);

  if (agent.shape === "toml") {
    return [
      `# Simpan di .codex/config.toml (folder proyek) atau ~/.codex/config.toml`,
      formatCodexMcpTomlSection(name, args),
      `# Atau via terminal: codex mcp add ${name} -- node "${workerPath}" mcp --dir "${normDir}"`
    ].join("\n");
  }
  if (agent.shape === "servers") {
    return JSON.stringify(
      { servers: { [name]: { type: "stdio", command: "node", args, cwd: "${workspaceFolder}" } }, inputs: [] },
      null,
      2
    );
  }
  if (agent.shape === "mcp") {
    return JSON.stringify(
      {
        $schema: "https://opencode.ai/config.json",
        mcp: { servers: { [name]: { type: "local", command: ["node", ...args], environment: {}, enabled: true } } }
      },
      null,
      2
    );
  }
  return JSON.stringify(
    { mcpServers: { [name]: { command: "node", args, env: {}, disabled: false, timeout: 600 } } },
    null,
    2
  );
}

export function buildKickoffPromptV2(projectDir: string, agentKey: string): string {
  const agent = CONNECT_AGENTS[agentKey] || CONNECT_AGENTS.generic;
  const normDir = projectDir.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  const name = mcpServerNameV2(normDir);
  return `Baca ${agent.rules}, gunakan connector ${name}. Panggil plan_status: folder proyek harus ${normDir}. Jika berbeda atau tidak jelas, STOP tanpa mengubah task. Jika cocok, panggil audit_plan lalu kerjakan semua task berurutan lewat next_task dan mark_done.`;
}

export function buildGlobalMcpSnippet(scriptPath: string, agentKey: string): string {
  const norm = scriptPath.replace(/\\/g, "/");
  if (agentKey === "codex") {
    return [
      `# Simpan di ~/.codex/config.toml (atau gunakan .codex/config.toml proyek)`,
      formatCodexMcpTomlSection("planforge", [norm]),
      `# Atau via terminal: codex mcp add planforge -- node "${norm}"`
    ].join("\n");
  }
  if (agentKey === "vscode") {
    return JSON.stringify(
      { servers: { planforge: { type: "stdio", command: "node", args: [norm] } } },
      null,
      2
    );
  }
  if (agentKey === "opencode") {
    return JSON.stringify(
      {
        $schema: "https://opencode.ai/config.json",
        mcp: {
          servers: {
            planforge: { type: "local", command: ["node", norm], environment: {}, enabled: true }
          }
        }
      },
      null,
      2
    );
  }
  return JSON.stringify(
    { mcpServers: { planforge: { command: "node", args: [norm], env: {}, disabled: false, timeout: 600 } } },
    null,
    2
  );
}

export interface ProjectMcpConfigSpec {
  path: string;
  shape: McpConfigShape;
  serverName: string;
  args: string[];
  content: string;
}

/**
 * Merges a PlanForge MCP server entry into a project-scoped config file
 * (`.codex/config.toml`, `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`, `opencode.json`, etc.)
 * without overwriting sibling MCP servers.
 */
export function mergeProjectMcpConfigContent(
  existingRaw: string | null,
  params: {
    shape: McpConfigShape;
    serverName: string;
    args: string[];
    portable?: boolean;
  }
): string | null {
  const { shape, serverName, args, portable } = params;
  if (shape === "toml") {
    return upsertCodexTomlMcpServer(existingRaw, serverName, args).content;
  }

  let doc: Record<string, unknown> = {};
  if (existingRaw && existingRaw.trim()) {
    try {
      const parsed = JSON.parse(existingRaw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      doc = parsed as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  if (shape === "mcp") {
    const mcpObj =
      doc.mcp && typeof doc.mcp === "object" && !Array.isArray(doc.mcp)
        ? (doc.mcp as Record<string, unknown>)
        : {};
    const srvObj =
      mcpObj.servers && typeof mcpObj.servers === "object" && !Array.isArray(mcpObj.servers)
        ? (mcpObj.servers as Record<string, unknown>)
        : {};
    const nextDoc = {
      $schema: typeof doc.$schema === "string" ? doc.$schema : "https://opencode.ai/config.json",
      ...doc,
      mcp: {
        ...mcpObj,
        servers: {
          ...srvObj,
          [serverName]: { type: "local", command: ["node", ...args], environment: {}, enabled: true }
        }
      }
    };
    return JSON.stringify(nextDoc, null, 2) + "\n";
  }

  if (shape === "servers") {
    const existing =
      doc.servers && typeof doc.servers === "object" && !Array.isArray(doc.servers)
        ? (doc.servers as Record<string, unknown>)
        : {};
    const nextDoc = {
      ...doc,
      servers: {
        ...existing,
        [serverName]: {
          type: "stdio",
          command: "node",
          args,
          cwd: "${workspaceFolder}"
        }
      },
      inputs: Array.isArray(doc.inputs) ? doc.inputs : []
    };
    return JSON.stringify(nextDoc, null, 2) + "\n";
  }

  const existing =
    doc.mcpServers && typeof doc.mcpServers === "object" && !Array.isArray(doc.mcpServers)
      ? (doc.mcpServers as Record<string, unknown>)
      : {};
  const nextDoc = {
    ...doc,
    mcpServers: {
      ...existing,
      [serverName]: {
        command: "node",
        args,
        env: {},
        disabled: false,
        ...(portable ? {} : { timeout: 600 })
      }
    }
  };
  return JSON.stringify(nextDoc, null, 2) + "\n";
}

/**
 * Builds a project-scoped MCP config file placed directly inside the target project folder
 * (and inside exported ZIPs) so Codex CLI, Claude Code, Cursor, VS Code, and OpenCode can
 * connect immediately with zero hardcoded user/home paths when `portable: true`.
 */
export function buildProjectMcpConfigFile(params: {
  agentKey: string;
  projectDir?: string;
  serverName?: string;
  portable?: boolean;
}): ProjectMcpConfigSpec | null {
  const agent = CONNECT_AGENTS[params.agentKey] || CONNECT_AGENTS.generic;
  if (!agent.file) return null;
  const normDir = String(params.projectDir || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+$/, "");
  const portable = params.portable || !normDir;
  const serverName = params.serverName || (portable ? "planforge" : mcpServerNameV2(normDir));
  const args = portable
    ? ["worker.mjs", "mcp"]
    : [`${normDir}/worker.mjs`, "mcp", "--dir", normDir];
  const content = mergeProjectMcpConfigContent(null, {
    shape: agent.shape,
    serverName,
    args,
    portable
  });
  if (!content) return null;
  return {
    path: agent.file,
    shape: agent.shape,
    serverName,
    args,
    content
  };
}

export function buildGlobalKickoffPrompt(projectDir: string, rulesFile = "AGENTS.md"): string {
  const normDir = projectDir.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return `Baca ${rulesFile} & .planforge/DESIGN.md, gunakan connector MCP global \`planforge\` dengan parameter projectDir: "${normDir}". Panggil plan_status({ projectDir: "${normDir}" }) -> audit_plan({ projectDir: "${normDir}" }) lalu kerjakan semua task berurutan lewat next_task dan mark_done (jika status running, pantau lewat verify_status).`;
}

export function buildZeroMcpCliKickoffPrompt(projectDir: string, rulesFile = "AGENTS.md"): string {
  const normDir = projectDir.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return `Baca ${rulesFile} & .planforge/DESIGN.md di folder ${normDir}. Mode Tanpa-MCP aktif: jalankan mandor PlanForge langsung lewat terminal -> \`node worker.mjs cli status\`, \`node worker.mjs cli audit\`, lalu ulangi loop \`node worker.mjs cli next\` -> kerjakan 1 task -> verifikasi -> \`node worker.mjs cli done <TASK_ID> --proof "<ringkasan bukti>"\` sampai seluruh task selesai.`;
}

export function buildResumePromptV2(params: {
  projectDir: string;
  agentKey: string;
  connectMode?: ConnectMode;
  doneTasks: number;
  totalTasks: number;
  lastTask?: string | null;
  nextTaskId?: string | null;
  nextTaskTitle?: string | null;
  giliranCount?: number;
  pendingGiliranId?: string | null;
}): string {
  const agent = CONNECT_AGENTS[params.agentKey] || CONNECT_AGENTS.generic;
  const normDir = params.projectDir.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  const mode = params.connectMode || "project-mcp";
  const name = mcpServerNameV2(normDir);
  const progressBits = [
    `${params.doneTasks}/${params.totalTasks} task selesai`,
    params.lastTask ? `terakhir ${params.lastTask}` : "",
    params.giliranCount ? `${params.giliranCount} GILIRAN lulus` : ""
  ]
    .filter(Boolean)
    .join(" · ");
  const nextLabel = params.pendingGiliranId
    ? `${params.pendingGiliranId} (gerbang penuh)`
    : params.nextTaskId
      ? `${params.nextTaskId}${params.nextTaskTitle ? ` (${params.nextTaskTitle})` : ""}`
      : "task berikutnya";

  if (mode === "cli-only") {
    return [
      `Lanjutkan autopilot PlanForge (baca ${agent.rules} & .planforge/DESIGN.md) lewat Mode Tanpa-MCP di folder ${normDir}.`,
      `Status ledger saat ini: ${progressBits}. Pekerjaan berikutnya: ${nextLabel}.`,
      `1. Jalankan \`node worker.mjs cli status\` di terminal dan pastikan proyek cocok.`,
      `2. JANGAN mengulang task yang sudah selesai; langsung jalankan \`node worker.mjs cli next\` lalu ulangi loop (kerjakan -> verifikasi -> \`node worker.mjs cli done <ID> --proof "..."\`) sampai seluruh ${params.totalTasks} task selesai.`
    ].join("\n");
  }

  if (mode === "global-mcp") {
    return [
      `Lanjutkan autopilot PlanForge (baca ${agent.rules} & .planforge/DESIGN.md) menggunakan connector MCP global \`planforge\` dengan projectDir: "${normDir}".`,
      `Status ledger saat ini: ${progressBits}. Pekerjaan berikutnya: ${nextLabel}.`,
      `1. Panggil plan_status({ projectDir: "${normDir}" }) dan pastikan folder proyek cocok. Jika tidak cocok, STOP.`,
      `2. JANGAN mengulang task yang sudah selesai; langsung panggil next_task({ projectDir: "${normDir}" }) lalu lanjutkan loop otomatis (kerjakan -> verifikasi -> mark_done -> next_task) sampai seluruh ${params.totalTasks} task selesai.`
    ].join("\n");
  }

  return [
    `Lanjutkan autopilot PlanForge (baca ${agent.rules}) menggunakan connector ${name}.`,
    `Status ledger saat ini: ${progressBits}. Pekerjaan berikutnya: ${nextLabel}.`,
    `1. Panggil plan_status dan pastikan folder proyek cocok (${normDir}). Jika tidak cocok, STOP.`,
    `2. JANGAN mengulang task yang sudah selesai; langsung panggil next_task lalu lanjutkan loop otomatis (kerjakan -> verifikasi -> mark_done -> next_task) sampai seluruh ${params.totalTasks} task selesai.`
  ].join("\n");
}

export function exportRoadmapToMarkdown(roadmap?: RoadmapDoc | null, projectName = "Proyek"): string {
  if (!roadmap) return `# Roadmap — ${projectName}\n\nBelum tersedia.`;
  const lines = [`# Roadmap — ${projectName}`, ""];
  for (const m of [...roadmap.milestones].sort((a, b) => a.order - b.order)) {
    lines.push(`## ${m.id} — ${m.title} (Effort ${m.effort})`);
    if (m.outcome) lines.push(m.outcome);
    if (m.feature_refs.length) lines.push(`- **Fitur:** ${m.feature_refs.join(", ")}`);
    if (m.requirement_refs.length) lines.push(`- **Requirements:** ${m.requirement_refs.join(", ")}`);
    for (const ec of m.exit_criteria) lines.push(`- [ ] ${ec}`);
    lines.push("");
  }
  if (roadmap.sequencing_notes.length) {
    lines.push("## Catatan Urutan");
    for (const s of roadmap.sequencing_notes) lines.push(`- ${s}`);
  }
  return lines.join("\n").trim();
}

export function exportTasksToMarkdown(tasksDoc?: TasksDoc | null, projectName = "Proyek"): string {
  if (!tasksDoc?.tasks.length) return `# Tasks — ${projectName}\n\nBelum tersedia.`;
  const lines = [`# Tasks — ${projectName}`, ""];
  for (const t of tasksDoc.tasks) {
    const box = t.status === "selesai" ? "x" : " ";
    lines.push(`## [${box}] ${t.id} — ${t.title}`);
    lines.push(
      `- **Fitur:** ${t.feature} | **Milestone:** ${t.milestone_ref} | **Layer:** ${t.layer} | **Prioritas:** ${t.priority} | **Status:** ${t.status}`
    );
    if (t.depends_on.length) lines.push(`- **Dependensi:** ${t.depends_on.join(", ")}`);
    if (t.files_or_areas.length) lines.push(`- **File:** ${t.files_or_areas.map((f) => `\`${f}\``).join(", ")}`);
    if (t.description) lines.push(`\n${t.description}`);
    if (t.acceptance_criteria.length) {
      lines.push("\n**Acceptance Criteria:**");
      for (const ac of t.acceptance_criteria) lines.push(`- [ ] ${ac}`);
    }
    if (t.verification) lines.push(`\n**Verifikasi:** \`${t.verification}\``);
    lines.push("");
  }
  return lines.join("\n").trim();
}

/**
 * Generates a concise, IDE/MCP-focused rules file (AGENTS.md / .cursorrules / CLAUDE.md)
 * supporting all 3 connection modes:
 * - "global-mcp": uses the 1x-installed global `planforge` MCP router with explicit `projectDir`
 * - "cli-only": zero-MCP terminal mode (`node worker.mjs cli next` / `cli done`)
 * - "project-mcp": legacy per-project MCP server name (`planforge-<slug>-<hash>`)
 */
export function buildLeanMcpRulesMarkdown(params: {
  projectDir: string;
  agentKey: string;
  projectName?: string;
  connectMode?: "global-mcp" | "cli-only" | "project-mcp";
}): string {
  const normDir = params.projectDir.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  const mode = params.connectMode || "project-mcp";
  const serverName = mode === "global-mcp" ? "planforge" : mcpServerNameV2(normDir);
  const title = params.projectName?.trim() || "Proyek PlanForge";

  const workflowLines =
    mode === "cli-only"
      ? [
          `Mode koneksi aktif: **Tanpa MCP (Universal CLI Terminal)** | Folder proyek: \`${normDir}\``,
          "",
          "## Alur Wajib (Mode Terminal — Tanpa Pengaturan MCP)",
          "1. **Cek Status & Audit**: Jalankan `node worker.mjs cli status` lalu `node worker.mjs cli audit` (harus 0 error).",
          "2. **Loop Kerja Otomatis**: Jalankan `node worker.mjs cli next` -> kerjakan HANYA 1 task aktif secara tuntas -> verifikasi -> jalankan `node worker.mjs cli done <TASK_ID> --proof \"<perintah & output asli>\"`.",
          "3. **Ulangi Tanpa Henti**: Setiap kali `cli done` lulus (worker v2 otomatis memverifikasi + auto-commit Git), langsung panggil `node worker.mjs cli next` lagi sampai seluruh task selesai.",
          "4. **Jika Gagal / Terkendala**: Bila `cli done` menolak, perbaiki akar masalah lalu panggil `cli done` lagi. Gunakan `node worker.mjs cli blocked <ID> --reason \"<alasan>\"` HANYA untuk kendala eksternal nyata; untuk folder kosong pada `T-001` scaffold, bangun struktur proyek dari nol."
        ]
      : mode === "global-mcp"
        ? [
            `Connector MCP Global: \`planforge\` | Folder proyek: \`${normDir}\``,
            "",
            "## Alur Wajib (Global MCP — 1x Pasang untuk Semua Proyek)",
            `1. **Verifikasi Identitas**: Panggil \`plan_status({ projectDir: "${normDir}" })\`. Pastikan \`folder proyek\` cocok dengan direktori kerja ini. Jika berbeda, STOP tanpa mengubah file.`,
            `2. **Audit Awal**: Panggil \`audit_plan({ projectDir: "${normDir}" })\` (harus 0 error). Jika ada warning lingkungan ringan sebelum \`T-001\` scaffold, lanjutkan normal ke \`T-001\`.`,
            `3. **Loop Kerja Otomatis**: Selalu sertakan \`projectDir: "${normDir}"\` pada setiap panggilan: \`next_task\` -> kerjakan HANYA 1 task aktif secara tuntas -> jalankan perintah verifikasi di terminal -> \`mark_done\`.`,
            `4. **Verifikasi Async Anti-Timeout**: Jika \`mark_done\` mengembalikan \`status: "running"\` beserta \`jobId\`, JANGAN commit manual—panggil \`verify_status({ projectDir: "${normDir}", jobId })\` setiap 6-10 detik sampai \`done\` atau \`failed\`.`,
            "5. **Jika Gagal / Terkendala**: Bila verifikasi ditolak, perbaiki akar masalah lalu panggil `mark_done` ulang. Panggil `mark_blocked` HANYA untuk kendala eksternal nyata; untuk folder kosong pada `T-001` scaffold, bangun struktur proyek dari nol.",
            "6. **Fallback Terkendali ke CLI (Jika Tool MCP Tidak Tersedia atau Ditolak Kebijakan Sesi)**: Jika `plan_status` tidak muncul di daftar tool sesimu ATAU panggilan MCP apa pun (`plan_status`, `audit_plan`, `next_task`, `mark_done`, `verify_status`) ditolak host karena `requires approval` / `approval policy is never` / izin sesi / timeout, JANGAN berhenti dan JANGAN melewati gerbang kualitas atau menjalankan `git commit` manual. Kamu boleh menjalankan `node worker.mjs cli mcp-check` untuk cek cepat, lalu langsung beralih ke loop mandor setara di terminal: `node worker.mjs cli status` -> `node worker.mjs cli audit` -> ulangi `node worker.mjs cli next` -> kerjakan 1 task -> `node worker.mjs cli done <TASK_ID> --proof \"<bukti>\"`."
          ]
        : [
            `Connector MCP aktif: \`${serverName}\` | Folder proyek: \`${normDir}\``,
            "",
            "## Alur Wajib (Jalur IDE / MCP)",
            "1. **Verifikasi Identitas**: Panggil `plan_status` terlebih dahulu. Pastikan `folder proyek` cocok dengan direktori kerja ini. Jika berbeda atau tidak jelas, STOP tanpa mengubah file.",
            "2. **Audit Awal**: Panggil `audit_plan` (harus 0 error). Jika ada warning lingkungan ringan (mis. `package.json` belum ada sebelum `T-001` scaffold), lanjutkan normal ke `T-001`.",
            "3. **Loop Kerja Otomatis**: Panggil `next_task` -> kerjakan HANYA 1 task aktif secara tuntas -> jalankan perintah verifikasi di terminal -> panggil `mark_done`.",
            "4. **Verifikasi Async Anti-Timeout**: Jika `mark_done` (terutama saat `GILIRAN` atau build berat) mengembalikan `status: \"running\"` beserta `jobId`, JANGAN panik dan JANGAN commit manual—panggil `verify_status({ jobId })` setiap 6–10 detik sampai `status` menjadi `done` atau `failed`.",
            "5. **Jika Gagal / Terkendala**: Bila verifikasi ditolak, perbaiki akar masalah lalu panggil `mark_done` ulang. Panggil `mark_blocked` HANYA untuk kendala eksternal nyata (kredensial/API key rahasia tidak tersedia atau akses sistem ditolak); untuk folder kosong pada `T-001` scaffold, bangun struktur proyek dari nol.",
            "6. **Fallback Terkendali ke CLI (Jika Tool MCP Tidak Tersedia atau Ditolak Kebijakan Sesi)**: Jika `plan_status` tidak muncul di daftar tool sesimu ATAU panggilan MCP apa pun (`plan_status`, `audit_plan`, `next_task`, `mark_done`, `verify_status`) ditolak host karena `requires approval` / `approval policy is never` / izin sesi / timeout, JANGAN berhenti dan JANGAN melewati gerbang kualitas atau menjalankan `git commit` manual. Kamu boleh menjalankan `node worker.mjs cli mcp-check` untuk cek cepat, lalu langsung beralih ke loop mandor setara di terminal: `node worker.mjs cli status` -> `node worker.mjs cli audit` -> ulangi `node worker.mjs cli next` -> kerjakan 1 task -> `node worker.mjs cli done <TASK_ID> --proof \"<bukti>\"`."
          ];

  return [
    `# Aturan Eksekusi PlanForge — ${title}`,
    "",
    ...workflowLines,
    "",
    "## Aturan Integritas Mandor (Wajib Patuh)",
    "- **Dilarang `git commit` manual**: seluruh auto-commit Git ditangani otomatis oleh `worker.mjs` saat verifikasi lulus.",
    "- **Dilarang mengedit file kontrol PlanForge**: jangan menyentuh `.planforge/state.json`, `.planforge/plan.json`, `.planforge/gates.json`, atau `.planforge/RUN_LOG.md`.",
    "- **Ketat di kontrak & bukti, luwes di implementasi**: kontrak publik (skema data/API/storage_mode), Acceptance Criteria, dan verifikasi WAJIB hijau; untuk struktur kode internal & kualitas UI kamu bebas memilih pendekatan lebih bersih.",
    "- **Dilarang bypass type-check**: jangan pernah menyetel `typescript.ignoreBuildErrors: true` atau `eslint.ignoreDuringBuilds: true` di konfigurasi build.",
    "",
    "## Disiplin Hemat Token (Ponytail), SOP Proyek & Desain Anti-Slop",
    "- **Baca `.planforge/SOP.md` sebelum mengeksekusi task**: patuhi 5 Hukum SOP Pro-Builder, gembok integritas data/constraint, aturan transisi state machine, kontrak 5 kondisi UI, dan pencegahan skenario konflik proyek ini.",
    "- **Baca `.planforge/DESIGN.md` sebelum menyentuh file UI**: ikuti 1 kompas desain tunggal tersebut (Hero maks 2 CTA, bar filter/tab 1 baris utuh di desktop tanpa orphan wrap, kontras logo/SVG >=4.5:1 di mode Terang & Gelap, jujur melabeli `Data contoh`).",
    "- **Tangga Minimal-Code Ponytail**: (1) YAGNI dulu -> (2) reuse kode yang ada -> (3) stdlib & HTML/CSS/Browser API native -> (4) baru tulis kode kustom secukupnya tanpa boilerplate spekulatif.",
    "- **Zero dependensi menganggur**: DILARANG menambah paket ke `package.json` (`three`, `framer-motion`, dll.) jika tidak benar-benar di-`import` di `src/`; hapus paket tak terpakai sebelum commit.",
    "- **Berhenti bila tuntas**: jika semua task selesai seluruhnya, tampilkan ringkasan hasil akhir ke pengguna.",
    ""
  ].join("\n");
}

export function toWorkerGatesJson(
  gates: GatesConfigV2,
  opts?: {
    taskCount?: number;
    maxSafeFullEvery?: number;
    autoScaleBudget?: boolean;
    enableTsc?: boolean;
    twoTierHardGates?: boolean;
  }
): Record<string, unknown> {
  const watchText = gates.watchlist
    .map((w) => w.trim())
    .filter(Boolean)
    .map((w, i) => `${i + 1}. ${w}`)
    .join("\n");

  const fullGates = [
    ...gates.fullGates.map((g) => ({ ...g, tier: "full" })),
    {
      id: "watch",
      label: "Watchlist tambahanmu",
      tier: "full",
      enabled: Boolean(watchText),
      prompt: watchText
        ? `Periksa watchlist proyek wajib berikut satu per satu:\n${watchText}\nBalas JSON: {"issues":[{"file":"","line":0,"severity":"high|med|low","what":"","why":""}]}`
        : ""
    }
  ];

  const hard = gates.hardChecks.map((h) => {
    if (opts?.enableTsc && h.id === "tsc") {
      return { ...h, enabled: true, blocking: true, tier: "hard" };
    }
    return { ...h, tier: "hard" };
  });
  const reviews = [
    {
      id: "light",
      label: "Review ringan tiap task",
      tier: "light",
      enabled: true,
      prompt: gates.lightReview
    },
    ...fullGates
  ];
  const rawFullEvery = Math.max(1, Number(gates.fullEvery) || 5);
  const fullEvery =
    opts?.autoScaleBudget !== false &&
    opts?.maxSafeFullEvery &&
    opts.maxSafeFullEvery >= 1 &&
    opts?.twoTierHardGates !== true
      ? Math.min(rawFullEvery, opts.maxSafeFullEvery)
      : Math.min(20, rawFullEvery);
  const fullAtMilestoneEnd = gates.limits?.fullAtMilestoneEnd === true;
  const taskCount = Math.max(0, Number(opts?.taskCount) || 0);
  const autoScale = opts?.autoScaleBudget !== false && taskCount > 0;
  const rec = recommendedCallBudget(taskCount, fullEvery);
  const rawPerRun = Math.max(5, Number(gates.limits?.maxCallsPerRun) || 120);
  const rawTotal = Math.max(10, Number(gates.limits?.maxCalls) || 240);
  const maxCallsPerRun = autoScale ? Math.max(rawPerRun, rec.maxCallsPerRun) : rawPerRun;
  const maxCalls = autoScale ? Math.max(rawTotal, rec.maxCalls, maxCallsPerRun) : Math.max(rawTotal, maxCallsPerRun);

  // Uses exact worker.mjs schema (`hard`, `reviews`, `limits.fullEvery`) while omitting string `agent`
  // so worker.mjs preserves its structured `defaultGates().agent` object.
  return {
    v: 2,
    agentKey: gates.agent || "agy",
    fullEvery,
    lightReview: gates.lightReview,
    hard,
    reviews,
    watchlist: gates.watchlist,
    limits: {
      maxCostUsd: gates.limits.maxCostUsd,
      maxCallsPerRun,
      maxCalls,
      fullEvery,
      fullAtMilestoneEnd,
      maxConsecutiveFails: 3,
      fixRounds: 2,
      autoCommit: true,
      twoTierHardGates: opts?.twoTierHardGates !== false,
      dedupeCommands: true
    }
  };
}

export function buildPlanforgeBundleFiles(params: {
  bundle: PlanBundle;
  gates?: GatesConfigV2 | null;
  starterId?: string;
  domainPack?: string;
  projectDir?: string;
  agentKey?: string;
  hasExistingProject?: boolean;
  packageScripts?: string[] | Record<string, string> | null;
}): Array<{ path: string; content: string }> {
  const {
    bundle,
    starterId = "",
    domainPack = "auto",
    projectDir = "",
    agentKey = "agy",
    hasExistingProject = false,
    packageScripts = null
  } = params;
  const gates = params.gates || defaultGatesConfig(agentKey);
  const prepared = ensureWorkerReadyPlan(bundle, { starterId, hasExistingProject, packageScripts });
  const readyBundle = prepared.bundle;
  const fingerprint = planFingerprintV2(readyBundle);
  const projectName = readyBundle.prd?.project_name || readyBundle.brief?.project_name || "Proyek PlanForge";

  const planJson = {
    meta: {
      schemaVersion: "2.0",
      fingerprint,
      starterId,
      domainPack,
      generatedAt: new Date().toISOString()
    },
    brief: readyBundle.brief ?? null,
    prd: readyBundle.prd ?? {},
    roadmap: readyBundle.roadmap ?? { milestones: [], sequencing_notes: [], release_plan: [] },
    tasks: readyBundle.tasks ?? { tasks: [] }
  };

  const taskCount = readyBundle.tasks?.tasks.length || 0;
  const maxSafeFullEvery = recommendedFullEvery(readyBundle, starterId, { v2Async: true });
  const enableTsc = isTypeScriptProject(readyBundle, starterId);
  const files: Array<{ path: string; content: string }> = [
    { path: ".planforge/plan.json", content: JSON.stringify(planJson, null, 2) },
    {
      path: ".planforge/gates.json",
      content: JSON.stringify(
        toWorkerGatesJson(gates, {
          taskCount,
          maxSafeFullEvery,
          enableTsc,
          twoTierHardGates: true
        }),
        null,
        2
      )
    },
    {
      path: ".planforge/DESIGN.md",
      content: buildProjectDesignMarkdown({
        bundle: readyBundle,
        domainPack,
        starterId
      })
    },
    {
      path: ".planforge/SOP.md",
      content: exportSopToMarkdown(readyBundle.prd, projectName)
    },
    {
      path: ".planforge/PRD.md",
      content: readyBundle.prd ? exportPrdToMarkdown(readyBundle.prd as PrdDoc) : `# PRD — ${projectName}\n`
    },
    {
      path: ".planforge/ROADMAP.md",
      content: exportRoadmapToMarkdown(readyBundle.roadmap, projectName)
    },
    {
      path: ".planforge/TASKS.md",
      content: exportTasksToMarkdown(readyBundle.tasks, projectName)
    }
  ];

  if (projectDir) {
    files.push({
      path: ".planforge/KICKOFF.txt",
      content: buildKickoffPromptV2(projectDir, agentKey)
    });
  }

  files.push({
    path: ".planforge/SETUP.md",
    content: [
      `# Setup Cepat PlanForge — ${projectName}`,
      "",
      "## Cara 1 — Paling Gampang (Tanpa Setting MCP, Jalan di Semua Agen)",
      "1. Ekstrak seluruh isi arsip ZIP ini ke dalam folder root proyekmu.",
      "2. Buka folder proyek di Codex CLI, Claude Code, Cursor, VS Code, Antigravity, atau terminal biasa.",
      "3. Langsung jalankan perintah CLI tanpa setting MCP apa pun:",
      "   - `node worker.mjs cli status`",
      "   - `node worker.mjs cli audit`",
      "   - `node worker.mjs cli next` -> kerjakan 1 task -> `node worker.mjs cli done T-001 --proof \"ringkasan bukti\"`",
      "",
      "## Cara 2 — Pakai MCP Langsung dari Folder Proyek",
      `1. File konfigurasi MCP portabel untuk \`${CONNECT_AGENTS[agentKey]?.label || agentKey}\` sudah disertakan langsung di dalam folder proyek (tanpa path laptop/server siapa pun).`,
      `2. Buka folder proyek di IDE/CLI pilihanmu (untuk Codex CLI: \`.codex/config.toml\`; Claude: \`.mcp.json\`; Cursor: \`.cursor/mcp.json\`; VS Code: \`.vscode/mcp.json\`), reload MCP bila diminta, lalu tempel prompt di \`.planforge/KICKOFF.txt\`.`,
      "",
      "## Cara 3 — Baca atau Tempel Dokumen Planning Saja",
      "- Buka `PLANNING-LENGKAP.md` (atau file satuan di `.planforge/PRD.md`, `.planforge/SOP.md`, `.planforge/ROADMAP.md`, `.planforge/TASKS.md`) lalu berikan langsung ke AI coding pilihanmu.",
      "",
      "## Diagnostik MCP Mandiri & Catatan Windows (Codex CLI)",
      "- Jalankan `node worker.mjs cli mcp-check` untuk memeriksa 3 lapis terpisah tanpa bergantung pada CLI host (`codex mcp list`): (1) konfigurasi lokal vs global & deteksi konflik, (2) startup + handshake JSON-RPC nyata + daftar tool yang diekspos, dan (3) status ketersediaan tool di sesi agent.",
      "- **PowerShell ExecutionPolicy (`codex.ps1` diblokir)**: jalankan `codex.cmd` sebagai pengganti `codex`, atau gunakan `node worker.mjs cli mcp-check` langsung lewat Node.",
      "- **Terminal sandbox tanpa `HOME` / `CODEX_HOME`**: jika `codex.cmd mcp list` gagal dengan error `Could not find home directory`, diagnostik `node worker.mjs cli mcp-check` tetap berjalan untuk mengecek server proyek.",
      "- **Codex project trust**: Codex hanya memuat `.codex/config.toml` lokal bila folder ditandai `trust_level = \"trusted\"` di `~/.codex/config.toml`. Jika tool MCP belum muncul di sesi chat, agen bisa langsung beralih ke Cara 1 (`node worker.mjs cli status` -> `cli next` -> `cli done`) tanpa melewati gerbang kualitas.",
      "",
      "## Cara Kerja Eksekusi Otomatis (Ketat di Hasil, Luwes di Cara)",
      "- Agen menerima 1 task per giliran lewat `next_task` agar fokus dan akurat.",
      "- Kontrak publik (skema data/API/storage_mode), Acceptance Criteria, dan perintah verifikasi WAJIB terpenuhi. Untuk implementasi internal atau kualitas UI/UX, agen bebas menerapkan cara Y yang lebih bersih/unggul selama kontrak dan seluruh tes tetap hijau.",
      "- Setiap selesai 1 task, `worker.mjs` menjalankan verifikasi nyata (build/test/browser behavior) + auto-commit Git.",
      "- Setelah lulus, agen otomatis lanjut ke task berikutnya sampai seluruh task selesai (atau berhenti aman jika ada blocker/budget).",
      ""
    ].join("\n")
  });

  return files;
}

/**
 * Zero-dependency standard PKZIP archive generator (stored method 0 with valid CRC32).
 * Opens cleanly in Windows Explorer, macOS Finder, and Linux unzip.
 */
export function createZipBuffer(
  entries: Array<{ name: string; content: string | Uint8Array }>
): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name.replace(/\\/g, "/"));
    const dataBytes =
      typeof entry.content === "string" ? encoder.encode(entry.content) : entry.content;
    const crc = crc32Bytes(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + name + data)
    const local = new Uint8Array(30 + nameBytes.length + size);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // compression: store
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5621, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    // Central directory header (46 bytes + name)
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5621, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}
