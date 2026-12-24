// Reference output for the public rental interface. No evaluator imports.
import { createServer } from "node:http";

const ledger = new Map();
const broken = new Set();

const server = createServer(async (req, res) => {
  const reply = (code, body) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (req.method === "GET") {
    const order = ledger.get(req.url.split("/").at(-1));
    return reply(order ? 200 : 404, order);
  }
  let raw = "";
  for await (const part of req) raw += part;
  const data = JSON.parse(raw);
  const { id, unit, units, start, end } = data;
  switch (req.url) {
    case "/orders": {
      for (const key of units) {
        if (broken.has(key)) return reply(409);
        for (const row of ledger.values()) {
          if (row.units[key] === "out" && !(end < row.start || row.end < start)) return reply(409);
        }
      }
      // Insert delay here for the check-then-write mutant.
      ledger.set(id, { ...data, paid: false, units: Object.fromEntries(units.map(key => [key, "out"])) });
      break;
    }
    case "/return":
      ledger.get(id).units[unit] = data.damaged ? "damaged" : "returned";
      if (data.damaged) broken.add(unit);
      break;
    case "/repair":
      broken.delete(unit);
      break;
    case "/pay":
      ledger.get(id).paid = true;
      break;
    default:
      return reply(404);
  }
  reply(204);
});
server.listen(0, "127.0.0.1", () => console.log(server.address().port));
