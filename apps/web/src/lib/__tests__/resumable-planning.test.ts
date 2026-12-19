import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { eq } from "drizzle-orm";
import { classifyGenerationError, parseAffordableTokens } from "../ai/providers.ts";
import { getDb, getDbClient, schema } from "../db/index.ts";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import { parsePrdDoc } from "../plan-engine/normalize.ts";
import { PRD_SECTIONS, readPrdSection, readPrdPrefix } from "../plan-engine/prd-sections.ts";
import { buildPrdSectionPrompt } from "../plan-engine/prompts.ts";
import { PlanningRouter, type BackupConnection, type PlanningConnection } from "../plan-engine/connection-pool.ts";
import {
  IncompleteJsonError,
  ProviderQuotaError,
  runAiJsonStage,
  UpstreamHttpError
} from "../plan-engine/ai-runner.ts";
import {
  buildPrdCheckpointContext,
  clearPrdCheckpoint,
  generatePrdSections,
  loadPrdCheckpoint,
  savePrdCheckpoint
} from "../../components/workspace/prd-checkpoint.ts";
import type { ActivePlanRecord } from "../../components/types.ts";

const primary: PlanningConnection = { provider: "custom", apiKey: "primary-test", baseUrl: "http://localhost:1000/v1", model: "demo-model" };
const second: BackupConnection = { ...primary, provider: "groq", baseUrl: "https://example.invalid", id: "b", primaryModel: primary.model, model: "approved-alias", apiKey: "backup-test" };
const noop = () => {};

test("each PRD section requests exactly its validated keys and respects the section output budget", () => {
  const cfg = { idea: "Rental kamera dengan dua admin", language: "Bahasa Indonesia" };
  const docs = getDemoPlanV2("pos-fnb");
  const sample = docs.prd!;
  const parts = [];
  for (const [index, section] of PRD_SECTIONS.entries()) {
    const [system, user] = buildPrdSectionPrompt(cfg, docs, index, readPrdPrefix(parts), 1800);
    const shape = JSON.parse(user.content.split("\n").at(-1)!);
    assert.deepEqual(Object.keys(shape), section.fields);
    assert.ok(system.content.includes(section.fields.join(", ")));
    assert.match(system.content, /1800 tokens/);
    if (section.id === "features") {
      assert.doesNotMatch(system.content + user.content, /Wajib isi data_schema|Wajib isi api_contracts|data schemas, DB-level constraints/i);
    }
    if (section.id === "contracts") {
      assert.match(user.content, /Wajib isi data_schema/);
      assert.ok(user.content.includes(sample.features[0].name));
    }
    parts.push(readPrdSection(index, sample));
  }
});

test("only approved model routes rotate and quota errors fail over once; local throttling never switches keys", async () => {
  const router = new PlanningRouter();
  const calls: string[] = [];
  const send = async (connection: PlanningConnection) => {
    calls.push(connection.model);
    return connection === second ? Response.json({ok: true}) : Response.json({upstreamStatus: 402}, {status: 402});
  };
  const backups = [{ ...second, primaryModel: "unrelated" }, second];
  assert.equal((await router.request(primary, backups, "fallback", send, noop)).status, 200);
  await router.request(primary, backups, "fallback", send, noop);
  assert.deepEqual(calls, [primary.model, second.model, second.model]);
  const fresh = new PlanningRouter();
  const sequence: string[] = [];
  for (let i = 0; i < 3; i++) {
    await fresh.request(primary, backups, "round-robin", async c => {
      sequence.push(c.apiKey);
      return Response.json({});
    }, noop);
  }
  assert.deepEqual(sequence, [primary.apiKey, second.apiKey, primary.apiKey]);
  let attempts = 0;
  const throttled = await fresh.request(primary, backups, "fallback", async () => {
    attempts++;
    return Response.json({error:"local"}, {status:429});
  }, noop);
  assert.equal(throttled.status, 429);
  assert.equal(attempts, 1);
});

function installMemoryStorage(name: "sessionStorage" | "localStorage") {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  const entries = new Map<string, string>();
  const storage: Storage = {
    get length() { return entries.size; },
    key: (index) => Array.from(entries.keys())[index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
    clear: () => entries.clear()
  };
  Object.defineProperty(globalThis, name, { configurable: true, value: storage });
  return () => {
    if (previous) Object.defineProperty(globalThis, name, previous);
    else Reflect.deleteProperty(globalThis, name);
  };
}

test("checkpoint resumes only missing sections after invalid JSON and invalidates on changed decisions", async () => {
  const restoreSession = installMemoryStorage("sessionStorage");
  const restoreLocal = installMemoryStorage("localStorage");
  try {
    const docs = getDemoPlanV2("pos-fnb");
    const plan = { id: "owned-session", brief: docs.brief, idea: "test" } as ActivePlanRecord;
    const sample = docs.prd!;
    const visited: number[] = [];
    let fail = true;
    const send = async (parts: unknown[]) => {
      visited.push(parts.length);
      if (fail && parts.length === 2) return Response.json({raw:"",error:"output limit"}, {status:422});
      if (parts.length === PRD_SECTIONS.length) return Response.json(readPrdPrefix(parts));
      return Response.json({part: readPrdSection(parts.length, sample)});
    };
    assert.equal((await generatePrdSections(plan,send,noop)).status,422);
    assert.equal(loadPrdCheckpoint(plan).raw, "");
    assert.equal(loadPrdCheckpoint(plan).parts.length, 2);
    assert.equal(loadPrdCheckpoint({...plan,idea:"changed"}).parts.length,0);
    fail = false;
    const merged = await (await generatePrdSections(plan,send,noop)).json();
    assert.deepEqual(visited,[0,1,2,2,3,4,5,6]);
    assert.deepEqual(merged.api_contracts,sample.api_contracts);
    assert.deepEqual(merged.features,sample.features);
    assert.throws(() => readPrdSection(1,{}));
    assert.throws(() => readPrdSection(0, { features: sample.features }),
      /bagian 2 \(Fitur MVP\).*1 \(Tujuan produk\)/);
    assert.deepEqual(readPrdSection(0, sample), readPrdSection(0, merged));
  } finally {
    restoreSession();
    restoreLocal();
  }
});

test("OpenAI-compatible gateway preserves the output cap, raw response and quota status", async () => {
  let status = 200;
  let stream = false;
  let count = 0;
  const payloads: Record<string,unknown>[] = [];
  const server = createServer(async (req,res) => {
    const body: Buffer[] = [];
    for await (const b of req) body.push(b);
    payloads.push(JSON.parse(Buffer.concat(body).toString()));
    count++;
    if (stream) {
      res.writeHead(200, {"content-type":"text/event-stream"});
      res.end('data: {"choices":[{"finish_reason":"length","delta":{}}]}\n\ndata: [DONE]\n\n');
      return;
    }
    res.writeHead(status, {"content-type":"application/json","retry-after":"30"});
    res.end(JSON.stringify(status === 200 ? {choices:[{message:{content:'{"broken"'}}]} : {error:{message:"quota"}}));
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const opts = {...primary, baseUrl: "http://127.0.0.1:"+addr.port+"/v1", recoverInvalidJson:true, jsonMode:true, maxTokens:1800};
    const request = () => runAiJsonStage([{role:"user",content:"test"}],opts);
    await assert.rejects(request, (e: unknown) => e instanceof IncompleteJsonError && e.raw === '{"broken"');
    stream = true;
    await assert.rejects(request, (e: unknown) =>
      e instanceof IncompleteJsonError && e.raw === "" && /1800 token.*sebelum mengirim hasil/.test(e.message));
    stream = false;
    for (status of [402,429]) {
      await assert.rejects(request,(e:unknown) => e instanceof ProviderQuotaError && e.status === status && e.retryAfter === "30");
    }
    assert.equal(count,4);
    assert.ok(payloads.every(p=>p.max_tokens === 1800));
  } finally { server.close(); }
});

test("mock provider distinguishes 401 auth, 402 affordable tokens, 429 rate limit, Groq json_validate_failed, confirmed reasoning vs silent length, malformed JSON, and combo modelUsed", async () => {
  type Scenario =
    | "auth_401"
    | "openrouter_402"
    | "rate_429"
    | "groq_json_retry_ok"
    | "groq_json_fail"
    | "empty_length_reasoning"
    | "empty_length_no_reasoning"
    | "truncated_json"
    | "malformed_colon"
    | "wrong_section_combo";

  let scenario: Scenario = "auth_401";
  let groqAttempt = 0;
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>;

    if (scenario === "auth_401") {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Incorrect API key provided" } }));
      return;
    }
    if (scenario === "openrouter_402") {
      res.writeHead(402, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          error: {
            message:
              "This request requires more credits, or fewer max_tokens. You requested up to 12288 tokens, but can only afford 1984."
          }
        })
      );
      return;
    }
    if (scenario === "rate_429") {
      res.writeHead(429, { "content-type": "application/json", "retry-after": "15" });
      res.end(JSON.stringify({ error: { message: "Rate limit reached for TPM" } }));
      return;
    }
    if (scenario === "groq_json_retry_ok") {
      groqAttempt++;
      if (body.response_format) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              message: "Failed to generate JSON. Please adjust your prompt.",
              code: "json_validate_failed",
              failed_generation: '{"features":['
            }
          })
        );
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: "llama-3.3-70b-versatile",
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  features: [
                    { id: "F-001", name: "Katalog Kamera", summary: "Daftar unit", goal: "Cek stok", done_when: ["Tampil"], priority: "High", phase: "Fase 1", sub_features: [] }
                  ]
                })
              }
            }
          ]
        })
      );
      return;
    }
    if (scenario === "groq_json_fail") {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          error: {
            message: "Failed to generate JSON.",
            code: "json_validate_failed",
            failed_generation: '{"features":[{"name":"Sewa"'
          }
        })
      );
      return;
    }
    if (scenario === "empty_length_reasoning") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        'data: {"model":"nvidia/nemotron-3-nano-reasoning","choices":[{"delta":{"reasoning_content":"Thinking through camera rental..."}}]}\n\n' +
        'data: {"model":"nvidia/nemotron-3-nano-reasoning","choices":[{"delta":{},"finish_reason":"length"}],"usage":{"prompt_tokens":900,"completion_tokens":4096,"completion_tokens_details":{"reasoning_tokens":4096}}}\n\n' +
        'data: [DONE]\n\n'
      );
      return;
    }
    if (scenario === "empty_length_no_reasoning") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        'data: {"model":"cf/@cf/meta/llama-3.3-70b","choices":[{"delta":{},"finish_reason":"length"}]}\n\n' +
        'data: [DONE]\n\n'
      );
      return;
    }
    if (scenario === "truncated_json") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        'data: {"model":"member-b-model","choices":[{"delta":{"content":"{\\"features\\":[{\\"id\\":\\"F-001\\",\\"name\\":\\"Booking"}}]}\n\n' +
        'data: {"model":"member-b-model","choices":[{"delta":{},"finish_reason":"length"}]}\n\n' +
        'data: [DONE]\n\n'
      );
      return;
    }
    if (scenario === "malformed_colon") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: "member-c-model",
          choices: [{ finish_reason: "stop", message: { content: '{"features" [{"id":"F-001"}]}' } }]
        })
      );
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        model: "member-d-model",
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                data_schema: [{ entity: "cameras", description: "Unit", fields: [{ name: "id", type: "UUID" }], relations: [] }]
              })
            }
          }
        ]
      })
    );
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const baseOpts = {
      provider: "custom",
      baseUrl: `http://127.0.0.1:${addr.port}/v1`,
      apiKey: "test-placeholder",
      model: "PLANFORGER",
      reasoningEffort: "low" as const,
      recoverInvalidJson: true,
      jsonMode: true,
      maxTokens: 4096
    };
    const msg = [{ role: "user" as const, content: "Bagian 2" }];

    // 1) 401 Auth
    scenario = "auth_401";
    await assert.rejects(
      () => runAiJsonStage(msg, baseOpts),
      (err: unknown) => {
        if (!(err instanceof UpstreamHttpError)) return false;
        const g = classifyGenerationError({ status: err.status, message: err.message });
        return err.status === 401 && g.kind === "auth" && g.recoverySteps.length >= 2;
      }
    );

    // 2) 402 OpenRouter affordable token budget
    scenario = "openrouter_402";
    assert.equal(parseAffordableTokens("You requested up to 12288 tokens, but can only afford 1984."), 1984);
    await assert.rejects(
      () => runAiJsonStage(msg, { ...baseOpts, maxTokens: 12288 }),
      (err: unknown) => {
        if (!(err instanceof ProviderQuotaError)) return false;
        const g = classifyGenerationError({
          status: err.status,
          message: err.message,
          detail: err.detail,
          affordableTokens: err.affordableTokens
        });
        return err.status === 402 && err.affordableTokens === 1984 && g.kind === "balance" && g.affordableTokens === 1984;
      }
    );

    // 3) 429 Rate Limit
    scenario = "rate_429";
    await assert.rejects(
      () => runAiJsonStage(msg, baseOpts),
      (err: unknown) => {
        if (!(err instanceof ProviderQuotaError)) return false;
        const g = classifyGenerationError({ status: err.status, message: err.message, retryAfterSec: 15 });
        return err.status === 429 && err.retryAfter === "15" && g.kind === "rate_limit";
      }
    );

    // 4) Groq json_validate_failed retries cleanly without response_format AND normalizes Priority="High"
    scenario = "groq_json_retry_ok";
    groqAttempt = 0;
    const groqRes = await runAiJsonStage(msg, baseOpts, (raw) => readPrdSection(1, raw));
    assert.equal(groqAttempt, 2);
    assert.equal(groqRes.responseModel, "llama-3.3-70b-versatile");
    assert.equal(groqRes.parsed.features?.[0]?.priority, "high");

    // 5) Groq json_validate_failed both attempts -> opens recovery with failed_generation
    scenario = "groq_json_fail";
    await assert.rejects(
      () => runAiJsonStage(msg, baseOpts, (raw) => readPrdSection(1, raw)),
      (err: unknown) => err instanceof IncompleteJsonError && err.raw === '{"features":[{"name":"Sewa"' && err.failureKind === "invalid_json"
    );

    // 6) Empty + finish_reason=length WITH confirmed reasoning -> reports actual combo member & reasoning tokens
    scenario = "empty_length_reasoning";
    await assert.rejects(
      () => runAiJsonStage(msg, baseOpts),
      (err: unknown) =>
        err instanceof IncompleteJsonError &&
        err.raw === "" &&
        err.failureKind === "empty_output_limit" &&
        err.responseModel === "nvidia/nemotron-3-nano-reasoning" &&
        err.reasoningTokens === 4096 &&
        /4096 token.*sebelum mengirim hasil/.test(err.message) &&
        /reasoning/i.test(err.message)
    );

    // 7) Empty + finish_reason=length WITHOUT reasoning -> does NOT claim reasoning happened
    scenario = "empty_length_no_reasoning";
    await assert.rejects(
      () => runAiJsonStage(msg, baseOpts),
      (err: unknown) =>
        err instanceof IncompleteJsonError &&
        err.raw === "" &&
        err.responseModel === "cf/@cf/meta/llama-3.3-70b" &&
        err.reasoningLength === 0 &&
        /tanpa teks maupun reasoning/.test(err.message)
    );

    // 8) Truncated JSON preserves partial output + responseModel
    scenario = "truncated_json";
    await assert.rejects(
      () => runAiJsonStage(msg, baseOpts),
      (err: unknown) =>
        err instanceof IncompleteJsonError &&
        err.raw.includes('"Booking') &&
        err.failureKind === "output_limit" &&
        err.responseModel === "member-b-model"
    );

    // 9) Malformed JSON (missing colon) preserves raw output + responseModel
    scenario = "malformed_colon";
    await assert.rejects(
      () => runAiJsonStage(msg, baseOpts, (raw) => readPrdSection(1, raw)),
      (err: unknown) =>
        err instanceof IncompleteJsonError &&
        err.failureKind === "invalid_json" &&
        err.responseModel === "member-c-model" &&
        err.raw === '{"features" [{"id":"F-001"}]}'
    );

    // 10) Partial wrong-section JSON (section 6 data_schema returned during section 2 Fitur MVP)
    scenario = "wrong_section_combo";
    await assert.rejects(
      () => runAiJsonStage(msg, baseOpts, (raw) => readPrdSection(1, raw)),
      (err: unknown) =>
        err instanceof IncompleteJsonError &&
        err.failureKind === "wrong_section" &&
        err.responseModel === "member-d-model" &&
        /bagian 6 \(Kontrak data dan API\).*2 \(Fitur MVP\)/.test(err.message)
    );
  } finally {
    server.close();
  }
});

test("PRD checkpoint survives retry, tab refresh, DB reopen, title truncation, key-order changes, model switch, reaches 6/6 with zero duplicate calls, and resets only on Discovery/Brief change", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-prd-"));
  const previousUrl = process.env.PLANFORGE_DB_URL;
  const dbCache = globalThis as Record<string, unknown>;
  const previousDb = dbCache.__planforgeDb;
  delete dbCache.__planforgeDb;
  process.env.PLANFORGE_DB_URL = "file:" + path.join(dir, "checkpoint.db").replaceAll("\\", "/");
  const closeDb = async () => {
    if (dbCache.__planforgeDb) (await getDbClient()).close();
    delete dbCache.__planforgeDb;
  };
  t.after(async () => {
    try {
      await closeDb();
    } finally {
      if (previousDb) dbCache.__planforgeDb = previousDb;
      if (previousUrl === undefined) delete process.env.PLANFORGE_DB_URL;
      else process.env.PLANFORGE_DB_URL = previousUrl;
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
    }
  });
  let db = await getDb();
  const restoreSession = installMemoryStorage("sessionStorage");
  const restoreLocal = installMemoryStorage("localStorage");

  const planId = `pln_resumable_test_${Date.now()}`;
  const demo = getDemoPlanV2("web-fullstack");
  const samplePrd = demo.prd!;
  const now = new Date();

  try {
    // 1) Verify Section 2 prompt excludes verbose DB defaults_chosen from 13KB brief
    const heavyBrief = {
      ...demo.brief!,
      defaults_chosen: [
        {
          question: "Database & locking",
          decision: "Use PostgreSQL exclusion constraints + table bookings",
          reason: "A".repeat(4000)
        }
      ]
    };
    const [, featUserMsg] = buildPrdSectionPrompt(
      { idea: "Rental kamera dua admin", language: "Bahasa Indonesia" },
      { brief: heavyBrief },
      1,
      readPrdSection(0, samplePrd),
      4096
    );
    assert.ok(!featUserMsg.content.includes("AAAA"), "Section 2 prompt should omit bulky defaults_chosen DB rationale");
    assert.match(featUserMsg.content, /Do NOT output database tables/);

    // 2) Verify forgiving section normalization (contracts omits local_storage_schema & uses object request_body)
    const normalizedContracts = readPrdSection(5, {
      data_schema: samplePrd.data_schema,
      api_contracts: [
        {
          method: "post",
          path: "/api/bookings",
          auth: "Admin",
          summary: "Buat booking",
          request_body: { camera_id: "cam-1" },
          response_sample: { ok: true },
          feature_ref: samplePrd.features[0].name
        }
      ]
    });
    assert.deepEqual(normalizedContracts.local_storage_schema, []);
    assert.equal(normalizedContracts.api_contracts?.[0]?.method, "POST");
    assert.equal(normalizedContracts.api_contracts?.[0]?.auth, "admin");
    assert.equal(normalizedContracts.api_contracts?.[0]?.request_body, '{"camera_id":"cam-1"}');

    // 3) Persist initial plan in SQLite DB
    await db.insert(schema.plans).values({
      id: planId,
      guestId: "guest_test_resumable",
      title: "Rental Kamera Kecil Dengan Nama Sangat Panjang Yang Terpotong Di Database",
      idea: "Web rental kamera dengan dua admin",
      domainPack: "web-fullstack",
      starterId: "",
      language: "Bahasa Indonesia",
      targetAgent: "Antigravity",
      audience: "Pemilik rental",
      constraints: "Dua admin",
      briefJson: JSON.stringify(demo.brief),
      status: "in_progress",
      createdAt: now,
      updatedAt: now
    });

    const plan: ActivePlanRecord = {
      id: planId,
      title: "Rental Kamera Kecil Dengan Nama Sangat Panjang Yang Terpotong Di Database   ",
      idea: "Web rental kamera dengan dua admin",
      domainPack: "web-fullstack",
      starterId: "",
      language: "Bahasa Indonesia",
      targetAgent: "Antigravity",
      audience: "Pemilik rental",
      constraints: "Dua admin",
      status: "in_progress",
      brief: demo.brief!,
      prd: null,
      prdDraft: null,
      roadmap: null,
      tasks: null,
      health: null
    };

    // 4) Run sections 0 & 1 -> succeed, fail at section 2 (422)
    const paidCalls: number[] = [];
    let failAt2 = true;
    const send = async (parts: unknown[], context: string) => {
      if (parts.length < PRD_SECTIONS.length) paidCalls.push(parts.length);
      if (failAt2 && parts.length === 2) {
        return Response.json({ ok: false, raw: '{"requirements":[', error: "terpotong" }, { status: 422 });
      }
      if (parts.length === PRD_SECTIONS.length) {
        const fullPrd = parsePrdDoc(readPrdPrefix(parts));
        await db
          .update(schema.plans)
          .set({ prdJson: JSON.stringify(fullPrd), prdDraftJson: null, updatedAt: new Date() })
          .where(eq(schema.plans.id, planId));
        return Response.json({ ok: true, bundle: { prd: fullPrd } });
      }
      const part = readPrdSection(parts.length, samplePrd);
      await db
        .update(schema.plans)
        .set({
          prdDraftJson: JSON.stringify({ context, parts: [...parts, part] }),
          updatedAt: new Date()
        })
        .where(eq(schema.plans.id, planId));
      return Response.json({ ok: true, part });
    };

    const firstAttempt = await generatePrdSections(plan, send, noop);
    assert.equal(firstAttempt.status, 422);
    assert.deepEqual(paidCalls, [0, 1, 2]);
    assert.equal(loadPrdCheckpoint(plan).parts.length, 2);

    // 5) Simulate tab close / refresh (wipe sessionStorage ONLY) -> localStorage still has 2/6!
    sessionStorage.clear();
    assert.equal(loadPrdCheckpoint(plan).parts.length, 2);

    // 6) Simulate brand-new browser + DB reopen with trimmed title, different targetAgent, and reordered brief keys
    sessionStorage.clear();
    localStorage.clear();
    await closeDb();
    db = await getDb();
    const [reopenedRow] = await db.select().from(schema.plans).where(eq(schema.plans.id, planId)).limit(1);
    assert.ok(reopenedRow?.prdDraftJson);
    const parsedBrief = JSON.parse(reopenedRow.briefJson!);
    const reorderedBrief = Object.fromEntries(Object.entries(parsedBrief).reverse());
    const reopenedPlan: ActivePlanRecord = {
      ...plan,
      title: reopenedRow.title.slice(0, 40),
      targetAgent: "Antigravity IDE",
      brief: reorderedBrief as ActivePlanRecord["brief"],
      prdDraft: JSON.parse(reopenedRow.prdDraftJson)
    };
    const restored = loadPrdCheckpoint(reopenedPlan);
    assert.equal(restored.parts.length, 2, "DB reopen with different title/targetAgent/key-order must keep 2/6");
    const third = readPrdSection(2, samplePrd);
    const divergent = [{ ...readPrdSection(0, samplePrd), summary: "Other tab" }, restored.parts[1]];
    for (const parts of [divergent, [...divergent, third]]) {
      savePrdCheckpoint(plan, { context: restored.context, parts });
      assert.deepEqual(loadPrdCheckpoint(reopenedPlan).parts, restored.parts);
      assert.deepEqual(loadPrdCheckpoint(plan).parts, restored.parts, "reload repairs both browser copies");
    }
    const longer = { context: restored.context, parts: [...restored.parts, third] };
    savePrdCheckpoint(plan, longer);
    assert.deepEqual(loadPrdCheckpoint(reopenedPlan).parts, longer.parts);
    assert.deepEqual(loadPrdCheckpoint({ ...plan, prdDraft: { ...restored, parts: [...restored.parts, {}] } }).parts, longer.parts);
    savePrdCheckpoint(plan, restored);

    // 7) Discovery answer change MUST invalidate checkpoint and mark invalidatedByContextChange
    const changedDiscoveryPlan: ActivePlanRecord = {
      ...reopenedPlan,
      brief: {
        ...demo.brief!,
        user_answers: [{ question_id: "Q-001", answer: "Jawaban baru yang berbeda" }]
      }
    };
    const invalidated = loadPrdCheckpoint(changedDiscoveryPlan);
    assert.equal(invalidated.parts.length, 0);
    assert.equal(invalidated.invalidatedByContextChange, true);

    // 8) Resume on unchanged reopenedPlan (e.g. after switching model) -> completes 2..5 + merge with ZERO repeat calls to 0..1
    failAt2 = false;
    const finalRes = await generatePrdSections(reopenedPlan, send, noop);
    assert.equal(finalRes.status, 200);
    const finalJson = await finalRes.json();
    assert.equal(finalJson.ok, true);
    assert.deepEqual(paidCalls, [0, 1, 2, 2, 3, 4, 5], "Retry must NOT re-call already completed sections 0 and 1");
    clearPrdCheckpoint(reopenedPlan);

    // 9) Verify saved 6/6 PRD persists in DB and reopens cleanly
    const [doneRow] = await db.select().from(schema.plans).where(eq(schema.plans.id, planId)).limit(1);
    assert.ok(doneRow?.prdJson);
    assert.equal(doneRow.prdDraftJson, null);
    const savedPrd = JSON.parse(doneRow.prdJson);
    assert.equal(savedPrd.features.length, samplePrd.features.length);
    assert.equal(savedPrd.api_contracts.length, samplePrd.api_contracts.length);

    // 10) Legacy f33d8ee sessionStorage checkpoint migrates cleanly without resetting to 0/6
    const legacyCtx = JSON.stringify([
      plan.idea, plan.audience, plan.constraints, plan.brief, plan.language,
      plan.targetAgent, plan.starterId, plan.domainPack, plan.title
    ]);
    sessionStorage.setItem("pf:prd-parts:v1:" + plan.id, JSON.stringify({
      context: legacyCtx,
      parts: [readPrdSection(0, samplePrd)]
    }));
    const migrated = loadPrdCheckpoint({ ...plan, prdDraft: null });
    assert.equal(migrated.parts.length, 1);
    assert.equal(migrated.context, buildPrdCheckpointContext(plan));
    savePrdCheckpoint(plan, migrated);
    clearPrdCheckpoint(plan);
  } finally {
    restoreSession();
    restoreLocal();
  }
});
