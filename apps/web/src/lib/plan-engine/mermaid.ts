import type { PrdDoc } from "./schema.ts";

function safeMermaidText(raw: string, maxLen = 64): string {
  const clean = String(raw || "")
    .replace(/["`<>[\]{};#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}...` : clean || "Step";
}

function safeEntityId(raw: string): string {
  const clean = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, "_")
    .replace(/^(\d)/, "T_$1")
    .replace(/_+/g, "_");
  return clean || "Entity";
}

/**
 * Deterministically produces a syntax-valid Mermaid Sequence Diagram from prd.flows.
 */
export function buildSequenceMermaid(prd?: PrdDoc | null): string {
  const flows = prd?.flows || [];
  if (!flows.length) return "";
  const hasBackend = prd?.storage_mode === "database" || prd?.storage_mode === "hybrid";
  const lines: string[] = ["sequenceDiagram"];
  const actors = new Set<string>();

  for (const flow of flows.slice(0, 3)) {
    const actorId = safeEntityId(flow.actor || "User");
    if (!actors.has(actorId)) {
      actors.add(actorId);
      lines.push(`  actor ${actorId} as ${safeMermaidText(flow.actor || "User", 28)}`);
    }
  }
  lines.push("  participant UI as Aplikasi UI");
  if (hasBackend) {
    lines.push("  participant API as Backend API");
    lines.push("  participant DB as Database");
  } else {
    lines.push("  participant Store as Local State");
  }

  for (const flow of flows.slice(0, 3)) {
    const actorId = safeEntityId(flow.actor || "User");
    lines.push(`  Note over ${actorId},UI: ${safeMermaidText(flow.name, 54)}`);
    const steps = (flow.steps || []).slice(0, 5);
    steps.forEach((step, idx) => {
      const label = safeMermaidText(step, 58);
      if (idx === 0) {
        lines.push(`  ${actorId}->>UI: ${label}`);
      } else if (hasBackend && /\b(simpan|kirim|api|validasi|database|db|server|bayar|order|auth|login|buat)\b/i.test(step)) {
        lines.push(`  UI->>API: ${label}`);
        lines.push("  API->>DB: Persist / Query");
        lines.push("  DB-->>API: OK");
        lines.push("  API-->>UI: Response");
      } else if (!hasBackend && /\b(simpan|muat|storage|skor|state|pengaturan)\b/i.test(step)) {
        lines.push(`  UI->>Store: ${label}`);
        lines.push("  Store-->>UI: State diperbarui");
      } else {
        lines.push(`  UI->>${actorId}: ${label}`);
      }
    });
  }

  return lines.join("\n");
}

/**
 * Deterministically produces a syntax-valid Mermaid ER Diagram from prd.data_schema.
 */
export function buildErdMermaid(prd?: PrdDoc | null): string {
  const entities = prd?.data_schema || [];
  if (!entities.length) return "";

  const lines: string[] = ["erDiagram"];
  const known = new Set(entities.map((e) => safeEntityId(e.entity)));

  for (const entity of entities) {
    const name = safeEntityId(entity.entity);
    lines.push(`  ${name} {`);
    const fields = (entity.fields || []).slice(0, 12);
    if (!fields.length) {
      lines.push("    string id PK");
    } else {
      for (const field of fields) {
        const fType = safeEntityId(field.type || "string").toLowerCase();
        const fName = safeEntityId(field.name || "field");
        const keyFlag = /\bPK\b/i.test(field.constraints || "")
          ? " PK"
          : /\bFK\b/i.test(field.constraints || "")
            ? " FK"
            : "";
        lines.push(`    ${fType} ${fName}${keyFlag}`);
      }
    }
    lines.push("  }");
  }

  const emittedRel = new Set<string>();
  for (const entity of entities) {
    const src = safeEntityId(entity.entity);
    for (const rel of entity.relations || []) {
      const dst = safeEntityId(rel.target);
      if (!known.has(dst) || src === dst) continue;
      const key = `${src}->${dst}:${rel.via}`;
      if (emittedRel.has(key)) continue;
      emittedRel.add(key);
      const op = rel.type === "1:1" ? "||--||" : rel.type === "N:M" ? "}o--o{" : "||--o{";
      const label = safeMermaidText(rel.via || "relates", 28);
      lines.push(`  ${src} ${op} ${dst} : "${label}"`);
    }
  }

  return lines.join("\n");
}
