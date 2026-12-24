import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

// A fresh process and copy per criterion. Only run inspected, trusted snapshots
// in an isolated environment. Node permissions do not sandbox network access.
function command(cwd, entry) {
  return [
    process.execPath, ["--permission", "--allow-fs-read=" + cwd, "--allow-fs-write=" + cwd, entry],
    { cwd, windowsHide: true, timeout: 5000, env: { SystemRoot: process.env.SystemRoot } }
  ];
}

function scan(cwd, input) {
  const [node, args, options] = command(cwd, "scan.mjs");
  const run = spawnSync(node, args, { ...options, input, encoding: "utf8", killSignal: "SIGKILL" });
  assert.ifError(run.error);
  assert.equal(run.signal, null);
  return run;
}

function output(cwd, values) {
  const run = scan(cwd, JSON.stringify(values));
  assert.equal(run.status, 0);
  return JSON.parse(run.stdout);
}

const cli = {
  counts(cwd) {
    const rows = output(cwd, ["b", "001", "B", "1", "b", "__proto__", "B", "b", "001"]);
    assert.deepEqual(rows.sort(), [["001", 2], ["1", 1], ["B", 2], ["__proto__", 1], ["b", 3]]);
    assert.deepEqual(output(cwd, ["x-y"]), [["x-y", 1]]);
  },
  ordering(cwd) {
    const rows = output(cwd, ["z", "2", "10", "a", "X", "_", "-"]);
    assert.deepEqual(rows.map(row => row[0]), ["-", "10", "2", "X", "_", "a", "z"]);
  },
  empty(cwd) {
    assert.deepEqual(output(cwd, []), []);
  },
  rejection(cwd) {
    // A missing entry point or a program that always exits with an error is no evidence.
    output(cwd, ["ok"]);
    for (const input of ['["valid",3]', '["A",""]', '["!"]', '["x y"]', '["\u00e9"]', '[["A"]]', '["a",', '{}', 'null', '"B"']) {
      const result = scan(cwd, input);
      assert.notEqual(result.status, 0);
      assert.equal(result.stdout, "");
      assert.ok(result.stderr.trim());
    }
  }
};

async function serve(cwd, probe) {
  const [node, args, options] = command(cwd, "server.mjs");
  const child = spawn(node, args, { ...options, timeout: 20000, killSignal: "SIGKILL", stdio: ["ignore", "pipe", "ignore"] });
  const closed = once(child, "close");
  try {
    let line = "";
    for await (const chunk of child.stdout.iterator({ destroyOnReturn: false })) {
      line += chunk;
      assert.ok(line.length < 65536);
      if (line.includes("\n")) break;
    }
    child.stdout.resume();
    const port = Number(line.split("\n")[0]);
    assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
    await probe((path, data, barrier) => send(port, path, data, barrier));
  } finally {
    child.kill("SIGKILL");
    await closed;
  }
}

// Stage both complete bodies except their last byte on separate connections.
// Release together. This samples races, it cannot force every server schedule.
function send(port, path, data, barrier) {
  return new Promise((resolve, reject) => {
    const body = data && Buffer.from(JSON.stringify(data));
    const req = request({
      hostname: "127.0.0.1", port, path, agent: false, method: body ? "POST" : "GET",
      signal: AbortSignal.timeout(3000),
      headers: body ? { "content-type": "application/json", "content-length": body.length } : {}
    }, res => {
      let text = "";
      res.setEncoding("utf8").on("data", chunk => {
        text += chunk;
        if (text.length > 65536) res.destroy(Error("Large response"));
      }).on("error", reject).on("end", () => resolve({ status: res.statusCode, text }));
    });
    req.on("error", reject);
    if (!barrier) return req.end(body);
    req.write(body.subarray(0, -1), () => barrier(() => req.end(body.subarray(-1))));
  });
}

function order(id, units, from = 11, to = 15, admin = "Ria") {
  return { id, units, start: "2032-07-" + from, end: "2032-07-" + to, admin, whatsapp: "+62812340" + from };
}

function ok(response) {
  return response.status >= 200 && response.status < 300;
}

async function read(call, booking, states = {}, paid) {
  const res = await call("/orders/" + booking.id);
  assert.equal(res.status, 200);
  const row = JSON.parse(res.text);
  for (const key of ["id", "start", "end"]) assert.equal(row[key], booking[key]);
  if (paid !== undefined) {
    assert.equal(row.paid, paid);
    for (const key of ["admin", "whatsapp"]) assert.equal(row[key], booking[key]);
  }
  assert.deepEqual(row.units, Object.fromEntries(booking.units.map(key => [key, states[key] ?? "out"])));
}

async function absent(call, booking) {
  assert.equal((await call("/orders/" + booking.id)).status, 404);
}

async function book(call, booking, allowed = true) {
  const result = await call("/orders", booking);
  if (allowed) {
    assert.ok(ok(result));
    await read(call, booking);
  } else {
    assert.equal(result.status, 409);
    await absent(call, booking);
  }
}

const rental = {
  async overlap(call) {
    await book(call, order("single", ["solo"]));
    await book(call, order("clash", ["solo"], 13, 17, "Deni"), false);
    for (const [i, [from, to]] of [[11, 15], [15, 18], [12, 13], [10, 19], [13, 17]].entries()) {
      const key = "cam-" + i;
      const baskets = i === 4 ? [[key, "kit-a"], [key, "kit-b"]] : [[key], [key]];
      const pair = [order("a" + i, baskets[0]), order("b" + i, baskets[1], from, to, "Deni")];
      const pending = [];
      function ready(sendLast) {
        pending.push(sendLast);
        if (pending.length === 2) pending.forEach(send => send());
      }
      const responses = await Promise.all(pair.map(b => call("/orders", b, ready)));
      assert.equal(responses.filter(ok).length, 1);
      const winner = responses.findIndex(ok);
      assert.equal(responses[1 - winner].status, 409);
      await read(call, pair[winner]);
      await absent(call, pair[1 - winner]);
      await book(call, order("again" + i, [key], from, to), false);
      if (i === 4) await book(call, order("released", [baskets[1 - winner][1]]));
      await read(call, pair[winner]);
    }
  },
  async disjoint(call) {
    const orders = [order("mid", ["x"]), order("next", ["x"], 16, 19, "Deni"), order("early", ["x"], 10, 10)];
    for (const b of orders) await book(call, b);
    for (const b of orders) await read(call, b);
  },
  async partial(call) {
    const b = order("group", ["left", "right"]);
    await book(call, b);
    assert.ok(ok(await call("/return", { id: b.id, unit: "right", damaged: false })));
    await read(call, b, { right: "returned" });
    await book(call, order("both", ["right", "left"]), false);
    await book(call, order("reverse", ["left", "right"]), false);
    await book(call, order("free", ["right"]));
    await book(call, order("held", ["left"]), false);
    await read(call, b, { right: "returned" });
    assert.ok(ok(await call("/return", { id: b.id, unit: "left", damaged: false })));
    await read(call, b, { left: "returned", right: "returned" });
    await book(call, order("later", ["left"]));
  },
  async damage(call) {
    const b = order("first", ["body", "lens"]);
    await book(call, b);
    for (const unit of b.units) {
      assert.ok(ok(await call("/return", { id: b.id, unit, damaged: true })));
    }
    const history = { body: "damaged", lens: "damaged" };
    await read(call, b, history);
    await book(call, order("now", ["body"]), false);
    await book(call, order("future", ["body"], 22, 25), false);
    await book(call, order("other", ["tripod"]));
    assert.ok(ok(await call("/repair", { unit: "body" })));
    await book(call, order("still", ["lens"], 20, 26), false);
    await book(call, order("again", ["body"], 22, 25));
    await book(call, order("same", ["body"]));
    await read(call, b, history);
  },
  async manual(call) {
    const a = order("wa", ["flash"]);
    const b = order("other", ["other"], 20, 21, "Deni");
    await book(call, a);
    await book(call, b);
    await read(call, a, {}, false);
    assert.ok(ok(await call("/pay", { id: a.id })));
    await read(call, a, {}, true);
    await read(call, b, {}, false);
    assert.ok(ok(await call("/return", { id: a.id, unit: "flash", damaged: false })));
    await read(call, a, { flash: "returned" }, true);
  }
};

export const criteria = { rental: Object.keys(rental), cli: Object.keys(cli) };

export async function judge(fixture, files) {
  const scores = {};
  for (const [name, probe] of Object.entries({ rental, cli }[fixture])) {
    const cwd = mkdtempSync(join(tmpdir(), "pf-score-"));
    try {
      for (const [file, data] of files) {
        const dest = join(cwd, file);
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, data);
      }
      try {
        if (fixture === "rental") await serve(cwd, probe);
        else probe(cwd);
        scores[name] = true;
      } catch {
        scores[name] = false;
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true, maxRetries: 5 });
    }
  }
  return scores;
}
