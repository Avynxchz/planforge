import { BehaviorContractError } from "@/lib/plan-engine/worker-contract";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { z } from "zod";
import { PlanDocsSchema } from "@/app/api/plan-request";
import { getCurrentUser, getGuestId } from "@/lib/auth";
import { commitPlan, verifyOwnedPlan } from "@/lib/plan-history";
import { formatSafeServerError, isLocalFsBridgeAllowed, validateSafeProjectPath } from "@/lib/security";
import {
  buildKickoffPromptV2,
  buildMcpSnippetV2,
  buildPlanforgeBundleFiles,
  CONNECT_AGENTS,
  ensureWorkerReadyPlan,
  mcpServerNameV2,
  planFingerprintV2
} from "@/lib/plan-engine/connect-bundle";
import { readGatesConfig } from "@/lib/plan-engine/gates-config";
import { evaluatePlanHealthV2 } from "@/lib/plan-engine/health";
import {
  buildGlobalKickoffPrompt,
  buildGlobalMcpSnippet,
  buildZeroMcpCliKickoffPrompt,
  getGlobalMcpScriptPath,
  prepareActiveProjectPointer,
  type ConnectMode
} from "@/lib/plan-engine/global-mcp";
import { runWorkerDiagnostics } from "@/lib/plan-engine/worker-diagnostics";
import { ProjectConflict, ProjectInstall } from "@/lib/plan-engine/project-install";
import { parsePlanBundle } from "@/lib/plan-engine/normalize";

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
  docs: PlanDocsSchema
});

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
    if (fs.lstatSync(dst, { throwIfNoEntry: false })?.isSymbolicLink()) return;
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      if (skipNames.has(entry.name)) continue;
      const from = path.join(src, entry.name);
      const to = path.join(dst, entry.name);
      if (entry.isDirectory()) {
        walk(from, to);
      } else if (!fs.lstatSync(to, { throwIfNoEntry: false })) {
        fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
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
    const { planId } = parsed.data;
    const user = planId ? await getCurrentUser() : null;
    const owned = planId ? await verifyOwnedPlan(planId, user?.id || null, user ? null : await getGuestId()) : null;
    if (planId && !owned) return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
    if (owned && owned.updatedAt.toISOString() !== raw.revision) {
      return NextResponse.json({ ok: false, error: "Sesi berubah. Muat ulang sesi." }, { status: 409 });
    }

    const agentKey = CONNECT_AGENTS[input.agentKey] ? input.agentKey : "generic";
    const bundle = parsePlanBundle(input.docs);

    if (!bundle.tasks?.tasks.length) {
      return NextResponse.json(
        { ok: false, error: "Daftar task masih kosong. Bangun rencana sampai tahap Tasks sebelum Connect." },
        { status: 400 }
      );
    }

    const gates = readGatesConfig(input.gates, agentKey);
    if (!gates) return NextResponse.json({ ok: false, error: "Konfigurasi gates tidak valid." }, { status: 400 });

    fs.mkdirSync(projectDir, { recursive: true });

    const install = new ProjectInstall(projectDir);
    install.worker();
    const starterSrc = input.includeStarter ? findRootStarterDir() : null;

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
    const hasExistingProject = !!starterSrc || baseProjectFiles.some((f) => fs.existsSync(path.join(projectDir, f)));
    let packageScripts: Record<string, string> | null = null;
    const pkgJsonPath = path.join(starterSrc && !fs.existsSync(path.join(projectDir, "package.json")) ? starterSrc : projectDir, "package.json");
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

    const connectMode: ConnectMode = input.connectMode;
    const agent = CONNECT_AGENTS[agentKey];
    const rulesFileName = agent?.rules || "AGENTS.md";

    const serverName =
      connectMode === "global-mcp"
        ? "planforge"
        : connectMode === "cli-only"
          ? "cli-terminal"
          : mcpServerNameV2(projectDir);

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

    install.agent(agentKey, connectMode, readyBundle.prd?.project_name || readyBundle.brief?.project_name, kickoffPrompt);
    for (const file of bundleFiles) {
      if (file.path === ".planforge/KICKOFF.txt") continue;
      if (file.path === ".planforge/gates.json" && input.gates == null && fs.existsSync(path.join(projectDir, file.path))) continue;
      install.document(file.path, file.content);
    }
    const updatePointer = connectMode === "global-mcp" ? prepareActiveProjectPointer(projectDir) : null;
    const filesWritten = install.apply();
    const starterCopied = starterSrc ? copyStarterSafe(starterSrc, projectDir) : 0;
    if (starterCopied) filesWritten.push(`starter/* (${starterCopied} file fondasi)`);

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

    updatePointer?.();
    const cliOutput = connectMode === "project-mcp"
      ? "Konfigurasi MCP proyek siap. Periksa hasil diagnostik untuk status koneksi."
      : connectMode === "global-mcp" ? "Pointer proyek Global MCP diperbarui." : "Mode Tanpa-MCP (CLI) aktif.";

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

    const revision = owned ? await commitPlan(owned, {
      connectMetaJson: JSON.stringify(connectMeta),
      gatesJson: JSON.stringify(gates),
      ...(prepared.autoFixes.length > 0 && readyBundle.tasks
        ? {
            tasksJson: JSON.stringify(readyBundle.tasks),
            healthJson: JSON.stringify(updatedHealth)
          }
        : {})
    }) : undefined;

    const modeHint =
      connectMode === "global-mcp"
        ? "Global MCP 'planforge' cukup dipasang 1x per IDE. Untuk proyek baru selanjutnya kamu TIDAK perlu buka Pengaturan MCP lagi — cukup klik 1-Klik Siapkan Folder lalu tempel Prompt Kickoff di chat IDE!"
        : connectMode === "cli-only"
          ? "Mode Tanpa-MCP aktif: 0% konfigurasi pengaturan IDE. Bisa dipakai di IDE / agen terminal mana pun cukup lewat `node worker.mjs cli next` & `cli done`."
          : agent.hint.replace("<nama-server>", serverName);

    return NextResponse.json({
      ok: true,
      revision,
      ...(owned && !revision ? { warning: "Folder diperbarui tetapi sesi berubah dan belum disimpan." } : {}),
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
    if (err instanceof BehaviorContractError) return NextResponse.json({ ok: false, error: err.message }, { status: 422 });
    if (err instanceof ProjectConflict) {
      return NextResponse.json({ ok: false, code: "ownership_conflict", file: err.file, error: err.message }, { status: 409 });
    }
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal menghubungkan folder proyek lokal.") },
      { status: 500 }
    );
  }
}
