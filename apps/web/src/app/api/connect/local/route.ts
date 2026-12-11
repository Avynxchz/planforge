import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getGuestId } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import { buildPlanOwnerFilter, verifyOwnedPlan } from "@/lib/plan-history";
import { formatSafeServerError, isLocalFsBridgeAllowed, validateSafeProjectPath } from "@/lib/security";
import {
  buildKickoffPromptV2,
  buildLeanMcpRulesMarkdown,
  buildMcpSnippetV2,
  buildPlanforgeBundleFiles,
  buildProjectMcpConfigFile,
  CONNECT_AGENTS,
  defaultGatesConfig,
  ensureWorkerReadyPlan,
  mcpServerNameV2,
  mergeProjectMcpConfigContent,
  planFingerprintV2,
  type GatesConfigV2
} from "@/lib/plan-engine/connect-bundle";
import { evaluatePlanHealthV2 } from "@/lib/plan-engine/health";
import {
  buildGlobalKickoffPrompt,
  buildGlobalMcpSnippet,
  buildZeroMcpCliKickoffPrompt,
  getGlobalMcpScriptPath,
  updateActiveProjectPointer,
  type ConnectMode
} from "@/lib/plan-engine/global-mcp";
import { runWorkerDiagnostics } from "@/lib/plan-engine/worker-diagnostics";
import { buildWorkerV2SupervisorScript } from "@/lib/plan-engine/worker-v2";
import {
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import type { PlanBundle } from "@/lib/plan-engine/schema";

export const runtime = "nodejs";

const execFileAsync = promisify(execFile);

const ConnectLocalSchema = z.object({
  planId: z.string().optional().default(""),
  projectDir: z.string().trim().min(3, "Masukkan path absolut folder proyek."),
  agentKey: z.string().trim().default("agy"),
  connectMode: z.enum(["global-mcp", "cli-only", "project-mcp"]).optional().default("global-mcp"),
  includeStarter: z.boolean().optional().default(false),
  starterId: z.string().optional().default(""),
  domainPack: z.string().optional().default("auto"),
  gates: z.unknown().optional(),
  docs: z.object({
    brief: z.unknown().optional(),
    prd: z.unknown().optional(),
    roadmap: z.unknown().optional(),
    tasks: z.unknown().optional()
  })
});

function findRootWorkerFile(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "../../worker.mjs"),
    path.resolve(process.cwd(), "../worker.mjs"),
    path.resolve(process.cwd(), "worker.mjs")
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function findRootStarterDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "../../starter"),
    path.resolve(process.cwd(), "../starter")
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isDirectory()) || null;
}

function copyStarterSafe(srcDir: string, dstDir: string): number {
  let count = 0;
  const skipNames = new Set(["node_modules", ".next", ".git", ".planforge"]);
  const walk = (src: string, dst: string) => {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      if (skipNames.has(entry.name)) continue;
      const from = path.join(src, entry.name);
      const to = path.join(dst, entry.name);
      if (entry.isDirectory()) {
        walk(from, to);
      } else if (!fs.existsSync(to)) {
        fs.copyFileSync(from, to);
        count++;
      }
    }
  };
  walk(srcDir, dstDir);
  return count;
}

export async function POST(req: Request) {
  try {
    if (!isLocalFsBridgeAllowed(req)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Bridge folder lokal dinonaktifkan pada server publik demi keamanan. Gunakan tombol Unduh Bundel .planforge/ (.zip)."
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = ConnectLocalSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Payload Connect tidak valid.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const pathCheck = validateSafeProjectPath(input.projectDir);
    if (!pathCheck.ok) {
      return NextResponse.json({ ok: false, error: pathCheck.reason }, { status: 400 });
    }
    const projectDir = pathCheck.normalized;

    const agentKey = CONNECT_AGENTS[input.agentKey] ? input.agentKey : "generic";
    const bundle: PlanBundle = {
      brief: input.docs.brief ? parseBriefDoc(input.docs.brief) : undefined,
      prd: input.docs.prd ? parsePrdDoc(input.docs.prd) : undefined,
      roadmap: input.docs.roadmap ? parseRoadmapDoc(input.docs.roadmap) : undefined,
      tasks: input.docs.tasks ? parseTasksDoc(input.docs.tasks) : undefined
    };

    if (!bundle.tasks?.tasks.length) {
      return NextResponse.json(
        { ok: false, error: "Daftar task masih kosong. Bangun rencana sampai tahap Tasks sebelum Connect." },
        { status: 400 }
      );
    }

    const gates: GatesConfigV2 =
      input.gates && typeof input.gates === "object"
        ? { ...defaultGatesConfig(agentKey), ...(input.gates as Partial<GatesConfigV2>) }
        : defaultGatesConfig(agentKey);

    fs.mkdirSync(projectDir, { recursive: true });

    const filesWritten: string[] = [];

    // Optional: copy official starter/ into target folder without overwriting existing user files
    let starterCopied = 0;
    if (input.includeStarter) {
      const starterSrc = findRootStarterDir();
      if (starterSrc) {
        starterCopied = copyStarterSafe(starterSrc, projectDir);
        if (starterCopied > 0) filesWritten.push(`starter/* (${starterCopied} file fondasi)`);
      }
    }

    const baseProjectFiles = [
      "index.html",
      "package.json",
      "src",
      "app.js",
      "main.py",
      "pyproject.toml",
      "Cargo.toml",
      "go.mod"
    ];
    const hasExistingProject = baseProjectFiles.some((f) => fs.existsSync(path.join(projectDir, f)));
    let packageScripts: Record<string, string> | null = null;
    const pkgJsonPath = path.join(projectDir, "package.json");
    if (fs.existsSync(pkgJsonPath)) {
      try {
        const parsedPkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")) as {
          scripts?: Record<string, string>;
        };
        if (parsedPkg && parsedPkg.scripts && typeof parsedPkg.scripts === "object") {
          packageScripts = parsedPkg.scripts;
        }
      } catch {
        // ignore malformed package.json on disk
      }
    }

    const effectiveStarterId = input.includeStarter ? input.starterId || "nextjs-fullstack" : input.starterId;
    const prepared = ensureWorkerReadyPlan(bundle, {
      starterId: effectiveStarterId,
      hasExistingProject,
      packageScripts
    });
    const readyBundle = prepared.bundle;
    const updatedHealth = evaluatePlanHealthV2(readyBundle, effectiveStarterId);

    // Write .planforge/* bundle files
    const bundleFiles = buildPlanforgeBundleFiles({
      bundle: readyBundle,
      gates,
      starterId: effectiveStarterId,
      domainPack: input.domainPack,
      projectDir,
      agentKey,
      hasExistingProject,
      packageScripts
    });

    for (const file of bundleFiles) {
      const absTarget = path.join(projectDir, file.path);
      fs.mkdirSync(path.dirname(absTarget), { recursive: true });
      fs.writeFileSync(absTarget, file.content, "utf8");
      filesWritten.push(file.path);
    }

    // Auto-isolate Git per project folder so parent repos (with sibling projects) never pollute potretKotor
    const localGitDir = path.join(projectDir, ".git");
    if (!fs.existsSync(localGitDir)) {
      try {
        await execFileAsync("git", ["init"], { cwd: projectDir, timeout: 10000, windowsHide: true });
        prepared.autoFixes.push(
          "Menginisialisasi repo Git mandiri (.git) di folder proyek agar terisolasi dari folder induk"
        );
        filesWritten.push(".git/ (repo mandiri)");
      } catch {
        // git may not be installed; continue cleanly
      }
    }

    // Deploy PlanForge Worker v2 Supervisor:
    // - .planforge/worker-core.mjs = exact untouched root worker.mjs core
    // - worker.mjs = v2 Supervisor (Async MCP verify_status, command dedup, 2-tier hard gates, sticky git, dynamic port)
    const rootWorker = findRootWorkerFile();
    let cliOutput = "";
    if (rootWorker) {
      const targetCoreWorker = path.join(projectDir, ".planforge", "worker-core.mjs");
      fs.mkdirSync(path.dirname(targetCoreWorker), { recursive: true });
      fs.copyFileSync(rootWorker, targetCoreWorker);
      filesWritten.push(".planforge/worker-core.mjs");

      const targetWorker = path.join(projectDir, "worker.mjs");
      fs.writeFileSync(targetWorker, buildWorkerV2SupervisorScript(), "utf8");
      filesWritten.push("worker.mjs (Engine v2)");

      const connectMode: ConnectMode = input.connectMode || "global-mcp";
      if (connectMode === "global-mcp") {
        updateActiveProjectPointer(projectDir);
        cliOutput =
          "Mode Global MCP aktif: pointer proyek aktif diperbarui tanpa menambah entri MCP baru di pengaturan IDE.";
      } else if (connectMode === "cli-only") {
        cliOutput =
          "Mode Tanpa-MCP (Universal CLI) aktif: siap dijalankan lewat `node worker.mjs cli next` & `cli done` tanpa konfigurasi IDE.";
      } else {
        try {
          const { stdout, stderr } = await execFileAsync(
            process.execPath,
            [targetWorker, "connect", agentKey, "--dir", projectDir],
            { cwd: projectDir, timeout: 15000, windowsHide: true }
          );
          cliOutput = [stdout, stderr].filter(Boolean).join("\n").trim();
        } catch (err) {
          cliOutput = err instanceof Error ? err.message : String(err);
        }
      }
    }

    const connectMode: ConnectMode = input.connectMode || "global-mcp";
    const agent = CONNECT_AGENTS[agentKey];
    const rulesFileName = agent?.rules || "AGENTS.md";

    const serverName =
      connectMode === "global-mcp"
        ? "planforge"
        : connectMode === "cli-only"
          ? "cli-terminal"
          : mcpServerNameV2(projectDir);

    // Single Source of Truth for MCP config:
    // - "cli-only": writes 0 MCP config files (uses `node worker.mjs cli ...`).
    // - "global-mcp": uses only the 1x global router (`~/.planforge/global-mcp.mjs`) without
    //   writing a competing local `[mcp_servers.planforge]` file that conflicts with global config.
    // - "project-mcp": auto-writes/merges project-level MCP config inside projectDir
    //   (.codex/config.toml, .mcp.json, .cursor/mcp.json, .vscode/mcp.json, opencode.json).
    if (connectMode === "project-mcp") {
      const projectMcpSpec = buildProjectMcpConfigFile({
        agentKey,
        projectDir,
        serverName,
        portable: false
      });
      if (projectMcpSpec) {
        const absMcpPath = path.join(projectDir, projectMcpSpec.path);
        const existingRaw = fs.existsSync(absMcpPath) ? fs.readFileSync(absMcpPath, "utf8") : null;
        const merged = mergeProjectMcpConfigContent(existingRaw, {
          shape: projectMcpSpec.shape,
          serverName: projectMcpSpec.serverName,
          args: projectMcpSpec.args,
          portable: false
        });
        if (merged) {
          fs.mkdirSync(path.dirname(absMcpPath), { recursive: true });
          fs.writeFileSync(absMcpPath, merged, "utf8");
          if (!filesWritten.includes(projectMcpSpec.path)) {
            filesWritten.push(`${projectMcpSpec.path} (MCP lokal proyek)`);
          }
        }
      }
    }

    // Write concise, mode-matched rules file (Global MCP / Zero-MCP CLI / Legacy per-project MCP)
    if (agent?.rules) {
      const rulesTarget = path.join(projectDir, agent.rules);
      fs.mkdirSync(path.dirname(rulesTarget), { recursive: true });
      const leanRules = buildLeanMcpRulesMarkdown({
        projectDir,
        agentKey,
        connectMode,
        projectName: readyBundle.prd?.project_name || readyBundle.brief?.project_name
      });
      fs.writeFileSync(rulesTarget, leanRules, "utf8");
      if (!filesWritten.includes(agent.rules)) filesWritten.push(agent.rules);
    }

    const fingerprint = planFingerprintV2(readyBundle);
    const mcpSnippet =
      connectMode === "global-mcp"
        ? buildGlobalMcpSnippet(getGlobalMcpScriptPath(), agentKey)
        : connectMode === "cli-only"
          ? `node worker.mjs cli status\nnode worker.mjs cli audit\nnode worker.mjs cli next`
          : buildMcpSnippetV2(projectDir, agentKey);
    const kickoffPrompt =
      connectMode === "global-mcp"
        ? buildGlobalKickoffPrompt(projectDir, rulesFileName)
        : connectMode === "cli-only"
          ? buildZeroMcpCliKickoffPrompt(projectDir, rulesFileName)
          : buildKickoffPromptV2(projectDir, agentKey);

    // Keep .planforge/KICKOFF.txt synced with the chosen connection mode
    fs.writeFileSync(path.join(projectDir, ".planforge", "KICKOFF.txt"), kickoffPrompt + "\n", "utf8");

    // Run real pre-flight `worker.mjs audit` + `doctor` + 3-layer `mcp-check`
    const diagnostics = await runWorkerDiagnostics(projectDir, {
      autoRefreshStale: connectMode === "project-mcp",
      agentKey
    });

    const connectMeta = {
      projectDir,
      agentKey,
      serverName,
      fingerprint,
      connectedAt: new Date().toISOString(),
      connectMode
    };

    // Persist connectMeta (and any worker-contract auto-patched tasks/health) to plan DB if owned
    if (input.planId) {
      const user = await getCurrentUser();
      const guestId = user ? null : await getGuestId();
      const owned = await verifyOwnedPlan(input.planId, user?.id || null, guestId);
      if (owned) {
        const ownerFilter = buildPlanOwnerFilter(user?.id || null, guestId);
        const db = await getDb();
        await db
          .update(schema.plans)
          .set({
            connectMetaJson: JSON.stringify(connectMeta),
            gatesJson: JSON.stringify(gates),
            ...(prepared.autoFixes.length > 0 && readyBundle.tasks
              ? {
                  tasksJson: JSON.stringify(readyBundle.tasks),
                  healthJson: JSON.stringify(updatedHealth)
                }
              : {}),
            updatedAt: new Date()
          })
          .where(ownerFilter ? and(eq(schema.plans.id, owned.id), ownerFilter) : eq(schema.plans.id, owned.id));
      }
    }

    const modeHint =
      connectMode === "global-mcp"
        ? "Global MCP 'planforge' cukup dipasang 1x per IDE. Untuk proyek baru selanjutnya kamu TIDAK perlu buka Pengaturan MCP lagi — cukup klik 1-Klik Siapkan Folder lalu tempel Prompt Kickoff di chat IDE!"
        : connectMode === "cli-only"
          ? "Mode Tanpa-MCP aktif: 0% konfigurasi pengaturan IDE. Bisa dipakai di IDE / agen terminal mana pun cukup lewat `node worker.mjs cli next` & `cli done`."
          : agent.hint.replace("<nama-server>", serverName);

    return NextResponse.json({
      ok: true,
      connectMeta,
      filesWritten,
      starterCopied,
      autoFixes: prepared.autoFixes,
      updatedTasks: prepared.autoFixes.length > 0 ? readyBundle.tasks : null,
      updatedHealth: prepared.autoFixes.length > 0 ? updatedHealth : null,
      diagnostics,
      mcpSnippet,
      kickoffPrompt,
      globalPath: agent.globalPath || null,
      hint: modeHint,
      cliOutput
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal menghubungkan folder proyek lokal.") },
      { status: 500 }
    );
  }
}
