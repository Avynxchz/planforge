import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildGlobalKickoffPrompt,
  buildGlobalMcpSnippet,
  buildLeanMcpRulesMarkdown,
  buildPlanforgeBundleFiles,
  buildResumePromptV2,
  buildZeroMcpCliKickoffPrompt,
  defaultGatesConfig
} from "../plan-engine/connect-bundle.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import {
  buildGlobalMcpRouterScript,
  inspectGlobalMcpStatus,
  installGlobalMcpForIdes,
  updateActiveProjectPointer
} from "../plan-engine/global-mcp.ts";
import { buildWorkerV2SupervisorScript } from "../plan-engine/worker-v2.ts";

function createIsolatedWorkerV2Project(rootWorker: string, prefix: string): string {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  spawnSync("git", ["init"], { cwd: tmpDir, encoding: "utf8", windowsHide: true });
  spawnSync("git", ["config", "user.name", "PlanForge Test"], { cwd: tmpDir, windowsHide: true });
  spawnSync("git", ["config", "user.email", "test@planforge.local"], { cwd: tmpDir, windowsHide: true });

  fs.writeFileSync(
    path.join(tmpDir, "package.json"),
    JSON.stringify(
      {
        name: "paket-d-e2e-sample",
        version: "1.0.0",
        scripts: {
          test: "node -e \"console.log('TEST_OK')\"",
          build: "node -e \"console.log('BUILD_OK')\""
        }
      },
      null,
      2
    ),
    "utf8"
  );
  spawnSync("git", ["add", "package.json"], { cwd: tmpDir, windowsHide: true });
  spawnSync("git", ["commit", "-m", "init"], { cwd: tmpDir, windowsHide: true });

  const demo = structuredClone(getDemoPlanV2("pos-fnb"));
  demo.tasks!.tasks = [
    {
      ...demo.tasks!.tasks[0],
      id: "T-001",
      title: "Buat utilitas inti paket D",
      layer: "scaffold",
      ui: false,
      behavior: undefined,
      files_or_areas: ["src/core.js"],
      verification: "npm test",
      depends_on: []
    },
    {
      ...demo.tasks!.tasks[1],
      id: "T-002",
      title: "Tambah helper lanjutan",
      layer: "data",
      ui: false,
      behavior: undefined,
      files_or_areas: ["src/extra.js"],
      verification: "npm test",
      depends_on: ["T-001"]
    }
  ];

  const bundleFiles = buildPlanforgeBundleFiles({
    bundle: demo,
    gates: {
      ...defaultGatesConfig("agy"),
      hardChecks: [
        { id: "build", label: "Build", cmd: "npm run build", enabled: true, blocking: true },
        { id: "test", label: "Test", cmd: "npm test", enabled: true, blocking: true }
      ]
    },
    projectDir: tmpDir,
    agentKey: "agy",
    hasExistingProject: true,
    packageScripts: ["test", "build"]
  });
  for (const f of bundleFiles) {
    const abs = path.join(tmpDir, f.path);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, f.content, "utf8");
  }

  fs.copyFileSync(rootWorker, path.join(tmpDir, ".planforge", "worker-core.mjs"));
  fs.writeFileSync(path.join(tmpDir, "worker.mjs"), buildWorkerV2SupervisorScript(), "utf8");
  return tmpDir;
}

test("paket D: installGlobalMcpForIdes registers 1 universal 'planforge' server across IDE shapes, keeps sibling servers, and prunes legacy entries", () => {
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "pf-fake-home-"));
  try {
    // Seed Antigravity, Cursor (with sibling + legacy), OpenCode, and malformed Windsurf config
    const agyCfg = path.join(fakeHome, ".gemini", "antigravity", "mcp_config.json");
    fs.mkdirSync(path.dirname(agyCfg), { recursive: true });
    fs.writeFileSync(
      agyCfg,
      JSON.stringify(
        {
          mcpServers: {
            blender: { command: "uvx", args: ["blender-mcp"] },
            "planforge-tes-old-65dd020f": { command: "node", args: ["old/worker.mjs", "mcp"] },
            "planforge-demo-1234abcd": { command: "node", args: ["old2/worker.mjs", "mcp"] }
          }
        },
        null,
        2
      ),
      "utf8"
    );

    const openCodeCfg = path.join(fakeHome, ".config", "opencode", "opencode.json");
    fs.mkdirSync(path.dirname(openCodeCfg), { recursive: true });
    fs.writeFileSync(
      openCodeCfg,
      JSON.stringify(
        {
          mcp: {
            servers: {
              github: { type: "local", command: ["npx", "github-mcp"] },
              "planforge-lama-a1b2c3d4": { type: "local", command: ["node", "worker.mjs", "mcp"] }
            }
          }
        },
        null,
        2
      ),
      "utf8"
    );

    const windsurfCfg = path.join(fakeHome, ".codeium", "windsurf", "mcp_config.json");
    fs.mkdirSync(path.dirname(windsurfCfg), { recursive: true });
    fs.writeFileSync(windsurfCfg, "{ broken json", "utf8");

    // Seed an old non-router `planforge` entry in WorkBuddy to verify zero false positives
    const wbCfg = path.join(fakeHome, ".workbuddy-ai", "mcp.json");
    fs.mkdirSync(path.dirname(wbCfg), { recursive: true });
    fs.writeFileSync(
      wbCfg,
      JSON.stringify({ mcpServers: { planforge: { command: "node", args: ["old-proj/worker.mjs", "mcp"] } } }),
      "utf8"
    );

    const before = inspectGlobalMcpStatus(fakeHome);
    assert.equal(before.scriptInstalled, false);
    assert.equal(before.installedCount, 0, "Legacy non-router 'planforge' entry must NOT false-positive as Global MCP");
    assert.equal(before.legacyTotalCount, 3);

    const installed = installGlobalMcpForIdes({
      homeOverride: fakeHome,
      targetKeys: ["agy", "opencode", "windsurf"],
      pruneLegacy: true
    });

    assert.equal(fs.existsSync(installed.scriptPath), true);
    assert.equal(installed.updatedTargets.length, 2);
    assert.equal(installed.skippedTargets.length, 1);
    assert.equal(installed.skippedTargets[0].key, "windsurf");

    // Verify Antigravity preserved sibling `blender`, added `planforge`, pruned 2 legacy entries
    const agyAfter = JSON.parse(fs.readFileSync(agyCfg, "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    assert.ok(agyAfter.mcpServers.blender, "Must preserve sibling MCP server");
    assert.ok(agyAfter.mcpServers.planforge, "Must register global planforge server");
    assert.equal(agyAfter.mcpServers["planforge-tes-old-65dd020f"], undefined);
    assert.equal(agyAfter.mcpServers["planforge-demo-1234abcd"], undefined);

    // Verify OpenCode preserved `github`, added `planforge`, pruned legacy
    const ocAfter = JSON.parse(fs.readFileSync(openCodeCfg, "utf8")) as {
      mcp: { servers: Record<string, unknown> };
    };
    assert.ok(ocAfter.mcp.servers.github);
    assert.ok(ocAfter.mcp.servers.planforge);
    assert.equal(ocAfter.mcp.servers["planforge-lama-a1b2c3d4"], undefined);

    // Verify active project pointer update
    updateActiveProjectPointer("D:\\PROJECTS\\demo-global\\", fakeHome);
    const after = inspectGlobalMcpStatus(fakeHome);
    assert.equal(after.scriptInstalled, true);
    assert.equal(after.installedCount, 2);
    assert.equal(after.legacyTotalCount, 0);
    assert.equal(after.activeProjectDir, "D:/PROJECTS/demo-global");
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  }
});

test("paket D: mode-aware rules, snippets, kickoff, and resume prompts stay clean across global-mcp, cli-only, and project-mcp", () => {
  const globalRules = buildLeanMcpRulesMarkdown({
    projectDir: "D:\\PROJECTS\\my-app",
    agentKey: "agy",
    connectMode: "global-mcp",
    projectName: "My App"
  });
  assert.match(globalRules, /Connector MCP Global:\s*`planforge`/i);
  assert.match(globalRules, /projectDir: "D:\/PROJECTS\/my-app"/);
  assert.match(globalRules, /verify_status/);

  const cliRules = buildLeanMcpRulesMarkdown({
    projectDir: "D:\\PROJECTS\\my-app",
    agentKey: "agy",
    connectMode: "cli-only",
    projectName: "My App"
  });
  assert.match(cliRules, /Tanpa[\s-]MCP/i);
  assert.match(cliRules, /node worker\.mjs cli next/);
  assert.match(cliRules, /node worker\.mjs cli done/);

  const vsSnippet = buildGlobalMcpSnippet("C:/Users/me/.planforge/global-mcp.mjs", "vscode");
  assert.match(vsSnippet, /"servers"/);
  assert.match(vsSnippet, /"planforge"/);

  const ocSnippet = buildGlobalMcpSnippet("C:/Users/me/.planforge/global-mcp.mjs", "opencode");
  assert.match(ocSnippet, /https:\/\/opencode\.ai\/config\.json/);

  const kickoffGlobal = buildGlobalKickoffPrompt("D:\\PROJECTS\\my-app", "AGENTS.md");
  assert.match(kickoffGlobal, /projectDir: "D:\/PROJECTS\/my-app"/);

  const kickoffCli = buildZeroMcpCliKickoffPrompt("D:\\PROJECTS\\my-app", "AGENTS.md");
  assert.match(kickoffCli, /node worker\.mjs cli status/);

  const resumeCli = buildResumePromptV2({
    projectDir: "D:/PROJECTS/my-app",
    agentKey: "agy",
    connectMode: "cli-only",
    doneTasks: 3,
    totalTasks: 10,
    nextTaskId: "T-004"
  });
  assert.match(resumeCli, /node worker\.mjs cli next/);
});

test("paket D end-to-end: Global MCP router dynamically routes tools/call by projectDir to isolated project worker.mjs and cleans up on exit", async () => {
  const rootWorker = path.resolve(process.cwd(), "../../worker.mjs");
  assert.ok(fs.existsSync(rootWorker), "Root worker.mjs must exist");

  const projectDir = createIsolatedWorkerV2Project(rootWorker, "pf-global-mcp-proj-");
  const routerDir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-global-router-"));
  const routerScript = path.join(routerDir, "global-mcp.mjs");
  fs.writeFileSync(routerScript, buildGlobalMcpRouterScript(), "utf8");

  const proc = spawn(process.execPath, [routerScript], {
    cwd: routerDir, // Intentionally NOT inside projectDir to prove dynamic projectDir routing!
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true
  });

  const pending = new Map<number, (msg: Record<string, unknown>) => void>();
  let buf = "";
  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (chunk: string) => {
    buf += chunk;
    let idx: number;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const obj = JSON.parse(line) as Record<string, unknown>;
      const cb = pending.get(Number(obj.id));
      if (cb) {
        pending.delete(Number(obj.id));
        cb(obj);
      }
    }
  });

  let seq = 1;
  const rpc = (method: string, params?: Record<string, unknown>) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const id = seq++;
      const timer = setTimeout(() => reject(new Error(`Global MCP timeout on ${method}`)), 30000);
      pending.set(id, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });

  try {
    const initRes = (await rpc("initialize", { protocolVersion: "2024-11-05" })) as {
      result: { serverInfo: { name: string } };
    };
    assert.equal(initRes.result.serverInfo.name, "planforge-global-mcp");

    const listRes = (await rpc("tools/list")) as {
      result: { tools: Array<{ name: string; inputSchema: { properties: Record<string, unknown> } }> };
    };
    assert.equal(listRes.result.tools.length, 11);
    assert.ok(listRes.result.tools.some((t) => t.name === "retry_blocked"));
    assert.ok(listRes.result.tools.some((t) => t.name === "doctor"));
    for (const tool of listRes.result.tools) {
      assert.ok(tool.inputSchema.properties.projectDir, `Tool ${tool.name} must accept projectDir`);
    }

    // Route plan_status to our isolated projectDir
    const stRes = (await rpc("tools/call", {
      name: "plan_status",
      arguments: { projectDir }
    })) as { result: { content: Array<{ text: string }> } };
    assert.match(stRes.result.content[0].text, /folder proyek:/i);

    // Route next_task -> T-001
    const nextRes = (await rpc("tools/call", {
      name: "next_task",
      arguments: { projectDir }
    })) as { result: { content: Array<{ text: string }> } };
    assert.match(nextRes.result.content[0].text, /T-001/);

    // Write work artifact & call mark_done via Global MCP router
    fs.mkdirSync(path.join(projectDir, "src"), { recursive: true });
    fs.writeFileSync(path.join(projectDir, "src", "core.js"), "export const ok = true;\n", "utf8");

    const doneRes = (await rpc("tools/call", {
      name: "mark_done",
      arguments: {
        projectDir,
        id: "T-001",
        verification: "npm test -> TEST_OK (global mcp e2e)"
      }
    })) as { result: { content: Array<{ text: string }> } };
    let finalText = doneRes.result.content[0].text;
    const jobMatch = finalText.match(/jobId:\s*(vj_[a-f0-9]+)/i);
    if (jobMatch && /^STATUS:\s*running/i.test(finalText)) {
      const jobId = jobMatch[1];
      for (let attempt = 0; attempt < 40; attempt++) {
        await new Promise((r) => setTimeout(r, 500));
        const vsRes = (await rpc("tools/call", {
          name: "verify_status",
          arguments: { projectDir, jobId }
        })) as { result: { content: Array<{ text: string }> } };
        const txt = vsRes.result.content[0].text;
        if (!/^STATUS:\s*running/i.test(txt)) {
          finalText = txt;
          break;
        }
      }
    }
    assert.match(finalText, /ok, T-001 selesai/i);

    const committed = spawnSync("git", ["show", "--name-only", "--pretty=format:", "HEAD"], {
      cwd: projectDir,
      encoding: "utf8",
      windowsHide: true
    }).stdout;
    assert.match(committed, /src\/core\.js/);

    // Closing router stdin must tear down cleanly without hanging
    const exitCode = await new Promise<number | null>((resolve) => {
      const killer = setTimeout(() => {
        proc.kill();
        resolve(-1);
      }, 5000);
      proc.once("exit", (code) => {
        clearTimeout(killer);
        resolve(code);
      });
      proc.stdin.end();
    });
    assert.equal(exitCode, 0, "Global MCP router should exit cleanly when IDE closes stdin");
  } finally {
    try {
      proc.kill();
    } catch {
      // already exited
    }
    try {
      fs.rmSync(projectDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      fs.rmSync(routerDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // ignore Windows handle release delay
    }
  }
});

test("paket D end-to-end: Zero-MCP CLI mode drives full status -> audit -> next -> done -> git commit without any MCP server", () => {
  const rootWorker = path.resolve(process.cwd(), "../../worker.mjs");
  assert.ok(fs.existsSync(rootWorker), "Root worker.mjs must exist");

  const projectDir = createIsolatedWorkerV2Project(rootWorker, "pf-cli-only-proj-");
  try {
    const workerPath = path.join(projectDir, "worker.mjs");

    // Test --dir flag placed BEFORE subcommand as well
    const st = spawnSync(process.execPath, [workerPath, "cli", "--dir", projectDir, "status"], {
      cwd: os.tmpdir(),
      encoding: "utf8",
      windowsHide: true
    });
    assert.equal(st.status, 0, st.stderr);
    assert.match(st.stdout, /folder proyek:/i);

    const au = spawnSync(process.execPath, [workerPath, "cli", "audit"], {
      cwd: projectDir,
      encoding: "utf8",
      windowsHide: true
    });
    assert.equal(au.status, 0, au.stdout + au.stderr);
    assert.match(au.stdout, /0 error/i);

    const nx = spawnSync(process.execPath, [workerPath, "cli", "next"], {
      cwd: projectDir,
      encoding: "utf8",
      windowsHide: true
    });
    assert.equal(nx.status, 0, nx.stderr);
    assert.match(nx.stdout, /T-001/);

    fs.mkdirSync(path.join(projectDir, "src"), { recursive: true });
    fs.writeFileSync(path.join(projectDir, "src", "core.js"), "export const cliOk = 1;\n", "utf8");

    const dn = spawnSync(
      process.execPath,
      [workerPath, "cli", "done", "T-001", "--proof", "npm test -> TEST_OK (cli mode)"],
      {
        cwd: projectDir,
        encoding: "utf8",
        windowsHide: true
      }
    );
    assert.equal(dn.status, 0, dn.stdout + dn.stderr);
    assert.match(dn.stdout, /ok, T-001 selesai/i);

    const committed = spawnSync("git", ["show", "--name-only", "--pretty=format:", "HEAD"], {
      cwd: projectDir,
      encoding: "utf8",
      windowsHide: true
    }).stdout;
    assert.match(committed, /src\/core\.js/);
  } finally {
    try {
      fs.rmSync(projectDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // ignore Windows handle release delay
    }
  }
});
