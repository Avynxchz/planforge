import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { getDemoPlanV2 } from "../plan-engine/demo.ts";
import { PRD_SECTIONS, readPrdSection, readPrdPrefix } from "../plan-engine/prd-sections.ts";
import { buildPrdSectionPrompt } from "../plan-engine/prompts.ts";
import { PlanningRouter, type BackupConnection, type PlanningConnection } from "../plan-engine/connection-pool.ts";
import { IncompleteJsonError, ProviderQuotaError, runAiJsonStage } from "../plan-engine/ai-runner.ts";
import { generatePrdSections, loadPrdCheckpoint } from "../../components/workspace/prd-checkpoint.ts";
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

test("checkpoint resumes only missing sections after invalid JSON and invalidates on changed decisions", async () => {
  const store = new Map<string,string>();
  Object.defineProperty(globalThis, "sessionStorage", {configurable:true, value: {
    getItem: (k: string) => store.get(k) ?? null, setItem:(k: string,v: string) => store.set(k,v)
  }});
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
  } finally { Reflect.deleteProperty(globalThis,"sessionStorage"); }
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
