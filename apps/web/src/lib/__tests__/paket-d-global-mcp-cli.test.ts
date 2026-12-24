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
  buildMcpSnippetV2,
  buildPlanforgeBundleFiles,
  buildProjectMcpConfigFile,
  buildResumePromptV2,
  buildZeroMcpCliKickoffPrompt,
  defaultGatesConfig,
  mergeProjectMcpConfigContent,
  upsertCodexTomlMcpServer
} from "../plan-engine/connect-bundle.ts";
import { exportFullPlanMarkdown } from "../plan-engine/studio-helpers.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import {
  buildGlobalMcpRouterScript,
  inspectGlobalMcpStatus,
  installGlobalMcpForIdes,
  updateActiveProjectPointer
} from "../plan-engine/global-mcp.ts";
import { buildWorkerV2SupervisorScript } from "../plan-engine/worker-v2.ts";
import { parseMcpCheckOutput } from "../plan-engine/worker-diagnostics.ts";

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
      result: {
        tools: Array<{
          name: string;
          inputSchema: { properties: Record<string, unknown> };
          annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean };
        }>;
      };
    };
    assert.equal(listRes.result.tools.length, 11);
    assert.ok(listRes.result.tools.some((t) => t.name === "retry_blocked"));
    assert.ok(listRes.result.tools.some((t) => t.name === "doctor"));
    for (const tool of listRes.result.tools) {
      assert.ok(tool.inputSchema.properties.projectDir, `Tool ${tool.name} must accept projectDir`);
      assert.ok(tool.annotations, `Tool ${tool.name} must expose MCP annotations`);
    }
    const auditTool = listRes.result.tools.find((t) => t.name === "audit_plan");
    const doneTool = listRes.result.tools.find((t) => t.name === "mark_done");
    assert.equal(auditTool?.annotations?.readOnlyHint, true);
    assert.equal(doneTool?.annotations?.readOnlyHint, false);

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
        files: ["src/core.js"],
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
      [workerPath, "cli", "done", "T-001", "--proof", "npm test -> TEST_OK (cli mode)", "--file", "src/core.js"],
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

    // Finish the milestone through the generated CLI and exercise rejection and retry on disk.
    const cli = (...args: string[]) => spawnSync(process.execPath, [workerPath, "cli", ...args], {
      cwd: projectDir, encoding: "utf8", windowsHide: true, timeout: 90000
    });
    const readState = () => JSON.parse(fs.readFileSync(path.join(projectDir, ".planforge", "state.json"), "utf8"));
    const next = cli("next");
    assert.equal(next.status, 0, next.stderr);
    assert.match(next.stdout, /T-002/);
    fs.writeFileSync(path.join(projectDir, "src", "extra.js"), "export const extra = 2;\n");
    const finish = cli("done", "T-002", "--proof", "npm test -> TEST_OK", "--file", "src/extra.js");
    assert.equal(finish.status, 0, finish.stdout + finish.stderr);
    const card = cli("next");
    assert.equal(card.status, 0, card.stderr);
    assert.match(card.stdout, /GILIRAN-1/);
    assert.match(card.stdout, /\[adversarial\]/);
    const before = readState();
    assert.equal(before.giliran.id, "GILIRAN-1");
    assert.equal(before.giliran.langkah.at(-1), "adversarial");
    const candidate = card.stdout.match(/candidate: [a-f0-9]{64}/)?.[0];
    assert.ok(candidate, card.stdout);
    const steps = [candidate, ...before.giliran.langkah.slice(0, -1).map((id: string) =>
      id + ": " + JSON.stringify({ status: "PASS", evidence: ["npm test: TEST_OK"] }))];
    const review = (status: string) => {
      const report = {
        status, risk: "standard", reviewer: "self", critical: 0, high: 0,
        missing: [], evidence: ["npm test: TEST_OK"], findings: [], residual_risks: []
      };
      return cli("done", "GILIRAN-1", "--proof", [...steps, "adversarial: " + JSON.stringify(report)].join("\n"));
    };
    const blocked = review("BLOCKED");
    assert.equal(blocked.status, 1, blocked.stdout + blocked.stderr);
    assert.match(blocked.stdout, /adversarial: BLOCKED/);
    const pending = readState();
    assert.equal(pending.giliran.id, before.giliran.id);
    assert.equal(pending.lastFullMark, before.lastFullMark);
    assert.equal(pending.sinceFull, before.sinceFull);
    const empty = cli("done", "GILIRAN-1", "--proof", before.giliran.langkah.map((id: string) => id + ": {}").join("\n"));
    assert.equal(empty.status, 1);
    const accepted = review("PASS");
    assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
    const after = readState();
    assert.equal(after.giliran, undefined);
    assert.equal(after.lastFullMark, "T-002");
    assert.equal(after.sinceFull, 0);
    assert.equal(after.history.filter((entry: { gate: string }) => entry.gate === "GILIRAN-1").length, 1);
  } finally {
    try {
      fs.rmSync(projectDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // ignore Windows handle release delay
    }
  }
});

test("codex TOML, portable project MCP configs (zero home path), and full Markdown export work at any stage", () => {
  // 1) Codex snippets emit TOML, never JSON mcpServers
  const codexGlobal = buildGlobalMcpSnippet("C:/Users/me/.planforge/global-mcp.mjs", "codex");
  assert.match(codexGlobal, /\[mcp_servers\.planforge\]/);
  assert.match(codexGlobal, /command = "node"/);
  assert.doesNotMatch(codexGlobal, /"mcpServers"/);

  const codexLocal = buildMcpSnippetV2("D:\\PROJECTS\\rental-kamera", "codex");
  assert.match(codexLocal, /\[mcp_servers\.planforge-rental-kamera-[a-f0-9]{8}\]/);
  assert.match(codexLocal, /codex mcp add/);

  // 2) Codex TOML upsert preserves unrelated settings & prunes legacy planforge entries
  const existingToml = [
    'model = "o4-mini"',
    "",
    "[mcp_servers.github]",
    'command = "npx"',
    'args = ["-y", "github-mcp"]',
    "",
    '[mcp_servers."planforge-old-1234abcd"]',
    'command = "node"',
    'args = ["old/worker.mjs", "mcp"]'
  ].join("\n");
  const upserted = upsertCodexTomlMcpServer(existingToml, "planforge", ["worker.mjs", "mcp"], { pruneLegacy: true });
  assert.equal(upserted.prunedCount, 1);
  assert.match(upserted.content, /model = "o4-mini"/);
  assert.match(upserted.content, /\[mcp_servers\.github\]/);
  assert.match(upserted.content, /\[mcp_servers\.planforge\]/);
  assert.doesNotMatch(upserted.content, /planforge-old-1234abcd/);

  // 3) Global MCP installer & inspector auto-manage ~/.codex/config.toml
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "pf-codex-home-"));
  try {
    const codexCfg = path.join(fakeHome, ".codex", "config.toml");
    fs.mkdirSync(path.dirname(codexCfg), { recursive: true });
    fs.writeFileSync(codexCfg, existingToml + "\n", "utf8");

    const before = inspectGlobalMcpStatus(fakeHome);
    const codexBefore = before.targets.find((t) => t.key === "codex");
    assert.ok(codexBefore);
    assert.equal(codexBefore.globalInstalled, false);
    assert.equal(codexBefore.legacyPlanforgeCount, 1);

    const installed = installGlobalMcpForIdes({ homeOverride: fakeHome, targetKeys: ["codex"], pruneLegacy: true });
    assert.equal(installed.updatedTargets.length, 1);
    assert.equal(installed.updatedTargets[0].prunedCount, 1);

    const after = inspectGlobalMcpStatus(fakeHome);
    const codexAfter = after.targets.find((t) => t.key === "codex");
    assert.equal(codexAfter?.globalInstalled, true);
    assert.equal(codexAfter?.legacyPlanforgeCount, 0);
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  }

  // 4) Portable project MCP configs embed relative `worker.mjs mcp` with ZERO machine/user paths
  for (const [agentKey, expectedPath] of [
    ["codex", ".codex/config.toml"],
    ["claude", ".mcp.json"],
    ["cursor", ".cursor/mcp.json"],
    ["vscode", ".vscode/mcp.json"],
    ["opencode", "opencode.json"]
  ] as const) {
    const spec = buildProjectMcpConfigFile({ agentKey, portable: true });
    assert.ok(spec, `Expected portable project config for ${agentKey}`);
    assert.equal(spec.path, expectedPath);
    assert.deepEqual(spec.args, ["worker.mjs", "mcp"]);
    assert.doesNotMatch(spec.content, /C:\/Users|\/home\/|global-mcp\.mjs/i);
  }

  // 5) Merging project JSON MCP config preserves sibling servers
  const mergedCursor = mergeProjectMcpConfigContent(
    JSON.stringify({ mcpServers: { context7: { command: "npx", args: ["context7"] } } }),
    { shape: "mcpServers", serverName: "planforge", args: ["worker.mjs", "mcp"], portable: true }
  );
  assert.ok(mergedCursor);
  const parsedCursor = JSON.parse(mergedCursor) as { mcpServers: Record<string, unknown> };
  assert.ok(parsedCursor.mcpServers.context7);
  assert.ok(parsedCursor.mcpServers.planforge);

  // 6) exportFullPlanMarkdown works on partial (PRD-only) and full bundles
  const demo = getDemoPlanV2("pos-fnb");
  const partialMd = exportFullPlanMarkdown(
    { brief: demo.brief, prd: demo.prd },
    { title: "WarungKasir", idea: "Aplikasi kasir QR" }
  );
  assert.match(partialMd, /Paket Planning PlanForge/);
  assert.match(partialMd, /Bagian 1 — Brief & Discovery/);
  assert.match(partialMd, /# PRD —/);
  assert.doesNotMatch(partialMd, /Daftar Task Eksekusi/);

  const fullMd = exportFullPlanMarkdown(demo, { title: "WarungKasir", idea: "Aplikasi kasir QR" });
  assert.match(fullMd, /Roadmap & Milestone/);
  assert.match(fullMd, /Daftar Task Eksekusi/);
});

test("CLI MCP diagnostics (mcp-check): 3-layer check, real handshake, conflict detection, read-only Codex trust, and controlled CLI fallback", async () => {
  const rootWorker = path.resolve(process.cwd(), "../../worker.mjs");
  assert.ok(fs.existsSync(rootWorker), "Root worker.mjs must exist");

  // 1) Controlled CLI fallback exists in BOTH global-mcp and project-mcp rules (without relaxing Git/gate rules)
  for (const mode of ["global-mcp", "project-mcp"] as const) {
    const rules = buildLeanMcpRulesMarkdown({
      projectDir: "D:\\PROJECTS\\testingv3",
      agentKey: "codex",
      connectMode: mode,
      projectName: "Testing V3"
    });
    assert.match(rules, /Fallback Terkendali ke CLI/i);
    assert.match(rules, /requires approval|approval policy is never/i);
    assert.match(rules, /node worker\.mjs cli mcp-check/);
    assert.match(rules, /node worker\.mjs cli status/);
    assert.match(rules, /node worker\.mjs cli next/);
    assert.match(rules, /Dilarang `git commit` manual/);
  }

  const projectDir = createIsolatedWorkerV2Project(rootWorker, "pf-mcp-check-proj-");
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "pf-mcp-check-home-"));
  try {
    const workerPath = path.join(projectDir, "worker.mjs");

    // 2) Healthy Global MCP for Codex (single source of truth, zero local conflict, trusted via Windows \\?\ path)
    // Also seed partial per-tool Codex approval matching real-world issue (`plan_status` approved, `audit_plan` etc. not)
    installGlobalMcpForIdes({ homeOverride: fakeHome, targetKeys: ["codex"], pruneLegacy: true });
    const globalCodexToml = path.join(fakeHome, ".codex", "config.toml");
    const trustedSuffix =
      `\n[projects.'\\\\?\\${projectDir.replace(/\//g, "\\")}']\ntrust_level = "trusted"\n` +
      `\n[mcp_servers.planforge.tools.plan_status]\napproval_mode = "approve"\n`;
    fs.appendFileSync(globalCodexToml, trustedSuffix, "utf8");

    const healthyRes = spawnSync(
      process.execPath,
      [workerPath, "cli", "mcp-check", "--json", "--agent", "codex", "--home", fakeHome],
      { cwd: projectDir, encoding: "utf8", windowsHide: true }
    );
    assert.equal(healthyRes.status, 0, healthyRes.stdout + healthyRes.stderr);
    const healthy = parseMcpCheckOutput(healthyRes.stdout);
    assert.ok(healthy, "Expected valid JSON McpCheckReport");
    assert.equal(healthy.nodePath, process.execPath);
    assert.equal(healthy.layers.configSaved.status, "ok");
    assert.equal(healthy.layers.configSaved.localCount, 0);
    assert.equal(healthy.layers.configSaved.globalCount, 1);
    assert.equal(healthy.conflicts.length, 0);
    assert.equal(healthy.codexTrust.trusted, true);
    assert.equal(healthy.codexToolApprovals?.checked, true);
    assert.equal(healthy.codexToolApprovals?.partial, true);
    assert.deepEqual(healthy.codexToolApprovals?.approvedTools, ["plan_status"]);
    assert.ok(healthy.codexToolApprovals?.missingTools.includes("audit_plan"));
    assert.ok(healthy.codexToolApprovals?.missingTools.includes("mark_done"));
    assert.equal(healthy.layers.serverHandshake.ok, true);
    assert.ok(healthy.probes.length >= 2, "Should probe both local worker.mjs and global-mcp.mjs");
    for (const p of healthy.probes) {
      assert.equal(p.handshakeOk, true, `Expected handshake OK for ${p.label}: ${p.error}`);
      assert.equal(p.toolCount, 11);
      assert.ok(p.tools.includes("plan_status"));
      assert.ok(p.tools.includes("audit_plan"));
      assert.ok(p.tools.includes("next_task"));
      assert.ok(p.tools.includes("mark_done"));
      assert.ok(p.tools.includes("verify_status"));
    }
    assert.equal(healthy.layers.agentHostVisibility.status, "unverifiable_outside_host");
    assert.ok(healthy.windowsNotes.some((n) => /ExecutionPolicy/i.test(n)));
    assert.ok(healthy.windowsNotes.some((n) => /CODEX_HOME/i.test(n)));
    assert.ok(healthy.windowsNotes.some((n) => /sebagian.*plan_status/i.test(n)));

    // Verify local worker.mjs tools/list also emits MCP annotations
    const workerProc = spawn(process.execPath, [workerPath, "mcp", "--dir", projectDir], {
      cwd: projectDir,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });
    try {
      const workerToolsReply = await new Promise<Record<string, unknown>>((resolve, reject) => {
        let buf = "";
        const timer = setTimeout(() => reject(new Error("Timeout waiting for worker tools/list")), 8000);
        workerProc.stdout.setEncoding("utf8");
        workerProc.stdout.on("data", (chunk: string) => {
          buf += chunk;
          const idx = buf.indexOf("\n");
          if (idx >= 0) {
            clearTimeout(timer);
            resolve(JSON.parse(buf.slice(0, idx).trim()) as Record<string, unknown>);
          }
        });
        workerProc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) + "\n");
      });
      const wTools = (workerToolsReply.result as { tools: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }> }).tools;
      assert.equal(wTools.length, 11);
      assert.equal(wTools.find((t) => t.name === "audit_plan")?.annotations?.readOnlyHint, true);
      assert.equal(wTools.find((t) => t.name === "doctor")?.annotations?.readOnlyHint, true);
      assert.equal(wTools.find((t) => t.name === "mark_done")?.annotations?.readOnlyHint, false);
    } finally {
      workerProc.kill();
    }

    // Human-readable output clearly separates [1/3], [2/3], [3/3]
    const humanRes = spawnSync(
      process.execPath,
      [workerPath, "cli", "mcp-check", "--agent", "codex", "--home", fakeHome],
      { cwd: projectDir, encoding: "utf8", windowsHide: true }
    );
    assert.equal(humanRes.status, 0, humanRes.stdout + humanRes.stderr);
    assert.match(humanRes.stdout, /\[1\/3\] Konfigurasi Tersimpan:/);
    assert.match(humanRes.stdout, /\[2\/3\] Server Berjalan & Handshake MCP:/);
    assert.match(humanRes.stdout, /\[3\/3\] Ketersediaan Tool di Sesi Agent:/);

    // 3) Conflict detection (local .codex/config.toml 'planforge' overrides global 'planforge') + read-only untrusted check
    const rawGlobalBefore = fs.readFileSync(globalCodexToml, "utf8").replace(trustedSuffix, "\n");
    fs.writeFileSync(globalCodexToml, rawGlobalBefore, "utf8");

    const localCodexToml = path.join(projectDir, ".codex", "config.toml");
    fs.mkdirSync(path.dirname(localCodexToml), { recursive: true });
    fs.writeFileSync(
      localCodexToml,
      [
        "[mcp_servers.planforge]",
        'command = "node"',
        `args = ["${workerPath.replace(/\\/g, "/")}", "mcp", "--dir", "${projectDir.replace(/\\/g, "/")}"]`
      ].join("\n") + "\n",
      "utf8"
    );

    const conflictRes = spawnSync(
      process.execPath,
      [workerPath, "cli", "mcp-check", "--json", "--agent", "codex", "--home", fakeHome],
      { cwd: projectDir, encoding: "utf8", windowsHide: true }
    );
    assert.equal(conflictRes.status, 0, conflictRes.stdout + conflictRes.stderr);
    const conflict = parseMcpCheckOutput(conflictRes.stdout);
    assert.ok(conflict);
    assert.equal(conflict.layers.configSaved.status, "conflict");
    assert.equal(conflict.conflicts.length, 1);
    assert.match(conflict.conflicts[0].message, /Konflik konfigurasi MCP 'planforge'/i);
    assert.equal(conflict.codexTrust.trusted, false);
    // Verify PlanForge NEVER silently mutated ~/.codex/config.toml trust_level
    assert.equal(fs.readFileSync(globalCodexToml, "utf8"), rawGlobalBefore);

    // 4) Broken/missing server path in config is cleanly reported in probes without crashing
    fs.writeFileSync(
      localCodexToml,
      [
        "[mcp_servers.planforge-broken]",
        'command = "node"',
        'args = ["C:/nonexistent-planforge-dir/missing-server.mjs"]'
      ].join("\n") + "\n",
      "utf8"
    );
    const brokenRes = spawnSync(
      process.execPath,
      [workerPath, "cli", "mcp-check", "--json", "--agent", "codex", "--home", fakeHome],
      { cwd: projectDir, encoding: "utf8", windowsHide: true }
    );
    const broken = parseMcpCheckOutput(brokenRes.stdout);
    assert.ok(broken);
    const brokenProbe = broken.probes.find((p) => p.scriptPath.includes("missing-server.mjs"));
    assert.ok(brokenProbe, "Should include probe entry for missing configured script");
    assert.equal(brokenProbe.scriptExists, false);
    assert.equal(brokenProbe.started, false);
    assert.equal(brokenProbe.handshakeOk, false);

    // 5) Global MCP router survives startup & JSON-RPC handshake even when HOME/USERPROFILE are stripped
    const globalRouterPath = path.join(fakeHome, ".planforge", "global-mcp.mjs");
    const scrubbedEnv: NodeJS.ProcessEnv = { ...process.env };
    delete scrubbedEnv.HOME;
    delete scrubbedEnv.USERPROFILE;
    delete scrubbedEnv.HOMEDRIVE;
    delete scrubbedEnv.HOMEPATH;

    const routerProc = spawn(process.execPath, [globalRouterPath], {
      cwd: projectDir,
      env: scrubbedEnv,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });
    try {
      const initReply = await new Promise<Record<string, unknown>>((resolve, reject) => {
        let buf = "";
        const timer = setTimeout(() => reject(new Error("Timeout waiting for global-mcp initialize")), 8000);
        routerProc.stdout.setEncoding("utf8");
        routerProc.stdout.on("data", (chunk: string) => {
          buf += chunk;
          const idx = buf.indexOf("\n");
          if (idx >= 0) {
            clearTimeout(timer);
            resolve(JSON.parse(buf.slice(0, idx).trim()) as Record<string, unknown>);
          }
        });
        routerProc.on("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`global-mcp exited early with code ${code}`));
        });
        routerProc.stdin.write(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: { protocolVersion: "2025-03-26" }
          }) + "\n"
        );
      });
      const resObj = initReply.result as { protocolVersion: string; serverInfo: { name: string } };
      assert.equal(resObj.protocolVersion, "2025-03-26");
      assert.equal(resObj.serverInfo.name, "planforge-global-mcp");
    } finally {
      routerProc.kill();
    }
  } finally {
    try {
      fs.rmSync(projectDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      fs.rmSync(fakeHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // ignore Windows handle release delay
    }
  }
});
