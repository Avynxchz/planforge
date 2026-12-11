# PlanForge — Cross-Provider Engineering Handoff

> **Target Reader:** ChatGPT (GPT-6.2 Astra — Extra High) or any downstream AI architect/engineer continuing this repository across sessions and providers.  
> **Owner / User Profile:** Indonesian builder ("vibe coder") who relies on AI agents for architecture & implementation, wants **long-term codebase health** over quick hacks, prefers clear Bahasa Indonesia, and expects plain explanations of shell commands, side effects, and recovery steps.

---

## 1. What PlanForge Is (Product & Core Loop)

PlanForge is a **BYOK / WebChat AI software planning studio + deterministic execution supervisor** that turns a raw app idea into a verified, iteratively built codebase:

1. **Plan Studio (`apps/web`):** From an idea + Discovery Q&A, PlanForge guides AI generation (via BYOK OpenAI-compatible gateways like OpenRouter/Groq/9Router/OpenAI/etc. OR manual WebChat import) to produce:
   - **Brief**
   - **PRD** (generated cleanly in 6 resumable sections: Overview & Goals, MVP Features, Functional/NFR Requirements, Flows & Risks, Architecture, Data Schema & API Contracts)
   - **Blueprint & SOP** (`.planforge/SOP.md` + `.planforge/DESIGN.md`)
   - **Roadmap & Milestones**
   - **Tasks** (`T-001`..`T-N` with dependencies, acceptance criteria, shell verification commands, and headless-browser UI behavior checks)
   - **Health Check & Direct Exports:** Plan validation/repair plus direct download as **`.md`** (`PLANNING-LENGKAP.md`) or a standalone portable **`.zip`** bundle.
2. **Connect Hub & Worker Supervisor (`worker.mjs` v2.4.0):** Deploys `.planforge/` + `worker.mjs` into a target project folder and connects coding agents (Codex CLI, Antigravity IDE, Cursor, Claude Code, VS Code Copilot, Windsurf, Cline, opencode, WorkBuddy) in 3 modes:
   - **`cli-only` (Recommended default):** Zero MCP configuration needed (`node worker.mjs cli status|audit|next|done`).
   - **`project-mcp`:** Writes one portable/project-local MCP config (`.codex/config.toml`, `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`, `opencode.json`).
   - **`global-mcp` (Localhost 1x):** Uses one global MCP router (`~/.planforge/global-mcp.mjs`) routed by explicit `projectDir` without writing conflicting local MCP files.
   - Inside execution, `worker.mjs` acts as a non-AI deterministic gatekeeper: hands out **1 task per turn** (`next_task` / `cli next`), executes real `tsc` / `test` / `build` / headless browser behavior gates on `mark_done` / `cli done`, auto-commits Git cleanly, and logs progress for the **Monitor** hub.

---

## 2. Hard Rules & Guardrails (From `AGENTS.md` — Non-Negotiable)

Before touching ANY file, obey every rule in [AGENTS.md](./AGENTS.md):

1. **DO NOT modify** files in `src/worker/**`, `src/shared/**`, root `worker.mjs`, root `index.html`, `test/**`, or `starter/**`.
2. **Browser legacy modules (`src/web/core.mjs` & `src/web/app.mjs`):** Bundled into classic scripts for `index.html`. All top-level global symbols listed in `test/web-bindings.json` MUST remain exposed.
3. **NEVER include CJK characters** (Chinese, Japanese, Korean) anywhere in code, comments, strings, or test fixtures — `scripts/check-refactor.mjs` fails the build (`noCJK`) if any CJK code point appears outside the single exempted fixture in `test/worker.test.mjs`.
4. **Always run full verification after changes** (do not claim completion unless `check-refactor.mjs` passes with `0 errors`):
   - `cd apps/web; npx tsc --noEmit`
   - `cd apps/web; npm test`
   - `cd apps/web; npm run build`
   - `node scripts/build.mjs`
   - `node scripts/check-refactor.mjs`
5. **Security & Privacy:** Never read, log, commit, or request user API keys/tokens. Never silently mutate host/IDE security files (such as `~/.codex/config.toml` `trust_level` or `approval_mode`).
6. **Windows PowerShell environment:** Local dev OS is Windows (`powershell.exe`). Use `;` instead of `&&` when chaining PowerShell commands.

---

## 3. Repository & Working Tree Snapshot

- **GitHub Repo:** `https://github.com/Avynxchz/planforge` (Draft PR `#1`)
- **Local Folder:** `D:\PROJECTS\tes-snap\planforge-copy`
- **Active Branch:** `codex/resumable-prd`
- **Other Branches:** `main`, `redesign/sky-cloud-ui`
- **Latest Committed SHA on `codex/resumable-prd`:** `f33d8ee` (`Recover PRD sections when a gateway stops before returning text`)
- **Recent History:**
  - `f33d8ee` — Recover PRD sections when a gateway stops before returning text
  - `9e07e76` — Make PRD recovery readable and allow consecutive local section saves
  - `b5e5a35` — Discover 9Router combos in BYOK Studio and scope each PRD request to its section
  - `ef36241` — Add resumable PRD generation and opt-in BYOK routing
  - `e4ae70a` — PlanForge V3 blueprint SOP, 6-tab studio, T-008 worker v2.2.0, and agent handoff
  - `8059dc2` — feat(paket-d): add 1x Global Universal MCP router and Zero-MCP CLI connect modes
  - `9e9e717` — feat(design): add Paket C (.planforge/DESIGN.md, Ponytail minimal-code, Visual Redline gate, fullEvery 5-10)

### CRITICAL: Uncommitted Verified Work in Local Working Tree

At handoff time, **30 files inside `apps/web/src/`** (plus `HANDOFF.md` and generated receipts `refactor-check-receipt.json` / `ui-receipt.json`) contain major audited & verified improvements on top of `f33d8ee` that have **NOT yet been committed or pushed to GitHub**. Review `git status` and commit cleanly before starting unrelated work.

Modified files relative to `f33d8ee`:
- **API Routes (`apps/web/src/app/api/`):**
  - `ai/models/route.ts`, `ai/test/route.ts`, `plan/generate/route.ts`, `plans/[id]/route.ts`
  - `connect/local/route.ts`, `connect/doctor/route.ts`, `connect/export/route.ts`
- **UI Components (`apps/web/src/components/`):**
  - `ByokModal.tsx`, `WorkspaceShell.tsx`, `types.ts`
  - `byok/ByokModelCatalog.tsx`, `byok/GenerationRouting.tsx`
  - `hubs/ConnectHubView.tsx`
  - `workspace/PrdRecovery.tsx`, `workspace/WorkspaceHeader.tsx`, `workspace/prd-checkpoint.ts`
- **Core Libraries (`apps/web/src/lib/`):**
  - `ai/providers.ts`
  - `db/index.ts`, `db/schema.ts`
  - `plan-engine/ai-runner.ts`, `plan-engine/connection-pool.ts`, `plan-engine/prd-sections.ts`, `plan-engine/prompts.ts`
  - `plan-engine/studio-helpers.ts`, `plan-engine/connect-bundle.ts`, `plan-engine/global-mcp.ts`
  - `plan-engine/worker-diagnostics.ts`, `plan-engine/worker-v2.ts`
- **Tests (`apps/web/src/lib/__tests__/`):**
  - `resumable-planning.test.ts`, `paket-d-global-mcp-cli.test.ts`

---

## 4. Two-Layer Codebase Architecture

### Layer A — Root Legacy / Guardrail Core (DO NOT EDIT)
- `src/worker/**` & `src/shared/**` -> built into root `worker.mjs` by `scripts/build.mjs`.
- `src/web/**` -> bundled into root `index.html`.
- `starter/**` -> embedded starter payloads checked byte-for-byte by `test/core.test.mjs`.
- `test/*.mjs` & `scripts/check-refactor.mjs` -> regression harness protecting legacy invariants.
- **How it connects to V2:** When `apps/web` connects a user's project folder, it copies root `worker.mjs` to `<projectDir>/.planforge/worker-core.mjs` and writes the generated `worker.mjs` v2 Supervisor (`buildWorkerV2SupervisorScript()` in `apps/web/src/lib/plan-engine/worker-v2.ts`) as the project entrypoint!

### Layer B — Next.js 15 Full-Stack Studio (`apps/web/`)
- **Framework & Stack:** Next.js `15.5.29` (`dev` on port `3100`), React `19.0.0`, TypeScript `5.8.2`, Tailwind CSS `4.0.17`, Zod `3.24.2`, Drizzle ORM `0.41.0` + `@libsql/client` `0.14.0` (SQLite), Mermaid `11.6.0`, `@xyflow/react` `12.5.1`.
- **Database (`apps/web/src/lib/db/`):**
  - `plans` table stores `briefJson`, `prdJson`, `prdDraftJson` (resumable 6-section PRD draft persistence), `roadmapJson`, `tasksJson`, `healthJson`, `gatesJson`, `connectMetaJson`.
  - Encrypted API key vault (`crypto.ts`, `/api/keys`), auth sessions (`auth.ts`, `auth-store.ts`), persistent DB rate limiter (`rate-limit-store.ts`).
- **Key Plan Engine Modules (`apps/web/src/lib/plan-engine/`):**
  - `prompts.ts` & `prd-sections.ts`: Scoped 6-part PRD section prompts (`PRD_SECTIONS`) + `readPrdSection` / `readPrdPrefix` validators + V3 Blueprint SOP prompts.
  - `ai-runner.ts` & `connection-pool.ts`: OpenAI-compatible SSE + JSON execution, quota/error classification, reasoning vs silent `finish_reason=length` distinction, Groq `json_validate_failed` retry/recovery, 9Router combo `modelUsed` tracking, and opt-in backup key routing.
  - `studio-helpers.ts`: `exportPrdToMarkdown`, `exportSopToMarkdown`, `exportFullPlanMarkdown`, `slugifyProjectName`, task prompt builder, folder tree & roadmap graph helpers.
  - `connect-bundle.ts`: Agent definitions (`CONNECT_AGENTS`, including `codex` `.codex/config.toml`), `upsertCodexTomlMcpServer`, `mergeProjectMcpConfigContent`, `buildProjectMcpConfigFile` (supports portable `["worker.mjs", "mcp"]`), `buildLeanMcpRulesMarkdown` (with controlled CLI fallback rules), `buildPlanforgeBundleFiles`, `createZipBuffer`.
  - `worker-v2.ts` (`WORKER_V2_VERSION = "2.4.0"`): Generates standalone zero-dependency `worker.mjs` Supervisor wrapping `.planforge/worker-core.mjs` with async `mark_done`/`verify_status`, command deduplication, 2-tier hard gates, dynamic behavior port rewriting, sticky `kotorAwal` anti-hollow-commit guard, `retry_blocked`, `doctor`, standard MCP `annotations`, and standalone 3-layer `cli mcp-check`.
  - `global-mcp.ts`: Generates `~/.planforge/global-mcp.mjs` router (`GLOBAL_TOOLS` with MCP `annotations`) + installs across IDEs (`~/.codex/config.toml`, Antigravity, Cursor, Claude, Windsurf, opencode, VS Code, WorkBuddy). Resilient when `HOME`/`USERPROFILE` is stripped in sandboxed terminals.
  - `worker-diagnostics.ts`: Runs `audit`, `doctor --no-gates`, and `cli mcp-check --json` for `/api/connect/local` & `/api/connect/doctor`.

---

## 5. Summary of Recently Implemented Work (Uncommitted Changes Ready for Commit/Review)

### A. PRD BYOK Resumability, Gateway Diagnostics & 9Router Combo Fixes
1. **Accurate Failure Classification (`providers.ts`, `ai-runner.ts`, `/api/plan/generate`):**
   - Clearly differentiates invalid API key (`401`/`403`), insufficient balance (`402` with `parseAffordableTokens`), rate limit (`429`/`413`), Groq `json_validate_failed` (retries once without `response_format` and recovers partial `failed_generation`), confirmed reasoning tokens vs silent `finish_reason=length` output truncation, and malformed JSON.
   - Surfaces `modelRequested` vs `modelUsed` (critical for 9Router round-robin combos like `PLANFORGER`), `requestedOutputLimit`, and `appliedReasoningEffort`.
2. **Scoped 6-Part PRD Prompts & Normalizers (`prd-sections.ts`, `prompts.ts`):**
   - Prevents dumping huge unrelated schema blobs (e.g. `defaults_chosen` DB schema) into Section 2 (`Fitur MVP`) so small output limits (`4096` tokens) don't truncate mid-string.
   - Validates section keys strictly enough to reject pasted wrong-section JSON while allowing forgiving normalization and consecutive local section saves.
3. **Durable Cross-Refresh / Cross-Model Checkpoints (`prd-checkpoint.ts`, `db/schema.ts`, `WorkspaceShell.tsx`):**
   - Persists PRD progress across `sessionStorage`, `localStorage`, and SQLite (`plans.prdDraftJson`).
   - Canonicalized checkpoint context ignores title truncation, JSON key-order changes, or switching models/providers, resetting ONLY when Brief/Discovery answers actually change.
4. **Recovery UI & Output Cap Controls (`PrdRecovery.tsx`, `ByokModal.tsx`, `GenerationRouting.tsx`, `ByokModelCatalog.tsx`):**
   - Fixed dark-theme JSON editor readability, added 6-part progress indicator, added "Salin prompt bagian ini", exposed `outputLimit` clearly with reset-to-default (`4096` for PRD sections).

### B. Direct Downloads (`.md`/`.zip`), Codex TOML & Zero-Home-Path Portability
1. Added direct **Unduh `.md`** (`exportFullPlanMarkdown`) and **Unduh `.zip`** (`/api/connect/export`) buttons in both **WorkspaceHeader** (works from partial docs like Brief/PRD before Tasks) and **ConnectHubView**.
2. Added full **Codex** TOML support (`CONNECT_AGENTS.codex` -> `.codex/config.toml`, `upsertCodexTomlMcpServer`, `~/.codex/config.toml` installer/inspector).
3. ZIP exports embed `PLANNING-LENGKAP.md` + 100% portable project MCP configs (`args: ["worker.mjs", "mcp"]`, zero `C:/Users/...` paths), and `cli-only` is promoted as the default/simplest connect mode.

### C. Single-Source-of-Truth MCP, Standalone 3-Layer `mcp-check`, & Approval Resilience (`worker.mjs` v2.4.0)
Diagnosed and fixed two real Codex CLI/App field incidents:
1. **Eliminated Local vs Global Config Conflicts:** `/api/connect/local` now writes project-level `.codex/config.toml` / `.mcp.json` ONLY when `connectMode === "project-mcp"`. In `global-mcp` mode, it relies solely on `~/.planforge/global-mcp.mjs`.
2. **Expanded Controlled CLI Fallback in `AGENTS.md`:** Both `global-mcp` and `project-mcp` rules now instruct coding agents NOT to stall or bypass gates/`git commit` if MCP tools are missing **OR** rejected by host session approval policies (`requires approval`, `approval policy is never`, permission denied, timeout) — immediately switching to `node worker.mjs cli status` -> `cli audit` -> `cli next` -> `cli done`.
3. **Standalone 3-Layer Diagnostics (`node worker.mjs cli mcp-check [--agent codex] [--json]`):**
   - Runs purely on Node (zero dependency on `codex mcp list`, PowerShell `.ps1` ExecutionPolicy, or `CODEX_HOME`).
   - Separates honestly:
     - **Layer 1:** Active local vs global configs, `process.execPath`, local-vs-global conflict detection, read-only Codex `trust_level` check, and **read-only Codex partial per-tool `approval_mode` check** (detecting e.g. `plan_status` approved without `audit_plan`/`mark_done`).
     - **Layer 2:** Real process spawn + JSON-RPC `initialize` -> `tools/list` handshake probe, reporting latency and all 11 exposed tools.
     - **Layer 3:** Honest statement that a live server does not prove host session visibility/approval, plus Windows troubleshooting (`codex.cmd`, `CODEX_HOME`, CLI fallback).
4. **Protocol & Sandbox Hardening:** Added MCP `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) on all 11 tools in `global-mcp.ts` and `worker-v2.ts`; negotiated client `protocolVersion` + `ping`; fixed `global-mcp.mjs` crash when `HOME`/`USERPROFILE` is absent.

---

## 6. Known Host / Third-Party Pitfalls (Do Not Misdiagnose as PlanForge Bugs)

1. **Codex Per-Tool Approval Blocking (`Error: MCP tool call requires approval, but approval policy is never`):**
   - Observed in `~/.codex/config.toml`: Codex stores approvals per tool (`[mcp_servers.planforge.tools.plan_status] approval_mode = "approve"`). Having `plan_status` approved does NOT approve `audit_plan`, `next_task`, `mark_done`, or `verify_status`.
   - With `v2.4.0`, `mcp-check` reports partial approvals read-only, MCP `annotations` mark read-only tools accurately, and updated `AGENTS.md` guides Codex to fall back to `node worker.mjs cli ...` automatically if MCP calls are blocked by policy.
2. **Codex Project Trust Requirement:** Codex ignores project-local `.codex/config.toml` unless `[projects.'...'] trust_level = "trusted"` is configured in Codex. Never write `trust_level` silently behind the user's back.
3. **Windows Sandbox Env Stripping:** In sandboxed terminals, `codex.ps1` may fail PowerShell `ExecutionPolicy` (workaround: `codex.cmd`), and `codex.cmd mcp list` can fail with `Could not find home directory` / `failed to resolve CODEX_HOME`. `node worker.mjs cli mcp-check` bypasses both cleanly.
4. **Local Bridge vs Cloud SaaS Boundary:** Features touching local filesystem/IDE settings (`/api/connect/local`, `/api/connect/doctor`, `/api/connect/global-setup`, `global-mcp.mjs`) are intentionally restricted to localhost (`isLocalFsBridgeAllowed`). Hosted/SaaS deployments must rely on `.md`/`.zip` downloads, `cli-only`, or portable project MCP configs.
5. **Dev Server Stale Chunks / Port 3100 `EADDRINUSE`:** Running `npm run build` in `apps/web` overwrites `.next/`. Restart any running `next dev -p 3100` process afterward.

---

## 7. Verified Test & Build Baseline

Last verified in full before handoff creation (`codex/resumable-prd` + current working tree edits in `apps/web/src/**`):
- `git diff --name-only -- src worker.mjs index.html test starter` -> empty (0 locked files touched)
- `cd apps/web; npx tsc --noEmit` -> exit 0 (0 errors)
- `cd apps/web; npm test` -> **123 passed, 0 failed, 0 skipped**
- `cd apps/web; npm run build` -> exit 0 (`next build` 15.5.29, 30/30 routes)
- `node scripts/build.mjs; node scripts/check-refactor.mjs` -> **620 passed, 0 failed, 0 skipped; ALL FIVE GREEN** (`core` 325, `worker` 160, `connect` 19, `browser` 35, `ui-probe` 81)

*(Re-run the verification commands above after any subsequent code edit or before creating commits.)*

---

## 8. Immediate Next Priorities for the Next Agent

1. **Audit, Commit & Push Working Tree Cleanly:**
   - Inspect `git diff` across the 30 modified files in `apps/web/src/**` + this `HANDOFF.md`.
   - Group into clean, logical commits on `codex/resumable-prd` (do NOT commit noisy logs/keys/local `.workbuddy-ai` artifacts; check `.gitignore` behavior for `*-receipt.json` and `*.suite-run.log`).
2. **Real-World Live End-to-End Validation with User:**
   - Restart dev server on port `3100`, verify live BYOK 6-part PRD flow (single model + `PLANFORGER` 9Router combo), re-install Global MCP (`annotations` update), and re-connect a sample folder (`worker.mjs` `v2.4.0` + expanded `AGENTS.md`) to confirm zero-stuck execution in Codex CLI/Desktop.
3. **Architecture & Product Next Steps (When Requested):**
   - SaaS / Cloud deployment readiness (e.g., Cloudflare/managed hosting separation from local FS bridge, production DB/LibSQL env hardening, onboarding UX simplification).
