import { readFileSync } from "node:fs";

try {
  const codes = JSON.parse(readFileSync(0, "utf8"));
  if (!Array.isArray(codes)) throw Error();
  const counts = new Map();
  for (const code of codes) {
    if (typeof code !== "string" || !/^[a-zA-Z0-9_-]+$/.test(code)) throw Error();
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  console.log(JSON.stringify([...counts.keys()].sort().map(key => [key, counts.get(key)])));
} catch {
  console.error("Invalid scan");
  process.exitCode = 1;
}
