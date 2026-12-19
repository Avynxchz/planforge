import { parsePrdDoc } from "./normalize.ts";
import { PrdDocSchema, type PrdDoc } from "./schema.ts";

export const PRD_SECTIONS = [
  { id: "product", label: "Tujuan produk", fields: ["project_name", "one_liner", "summary", "first_win", "problem", "personas", "goals", "non_goals"] },
  { id: "features", label: "Fitur MVP", fields: ["features"] },
  { id: "requirements", label: "Persyaratan", fields: ["requirements", "non_functional"] },
  { id: "flows", label: "Alur dan risiko", fields: ["flows", "risks", "metrics"] },
  { id: "design", label: "Arsitektur", fields: ["architecture_summary", "storage_mode", "tech_stack", "folder_tree", "starter_note"] },
  { id: "contracts", label: "Kontrak data dan API", fields: ["data_schema", "local_storage_schema", "api_contracts"] }
] as const satisfies readonly { id: string; label: string; fields: readonly (keyof PrdDoc)[] }[];

const ARRAY_PRD_FIELDS = new Set<keyof PrdDoc>([
  "personas",
  "goals",
  "non_goals",
  "features",
  "requirements",
  "non_functional",
  "flows",
  "risks",
  "metrics",
  "tech_stack",
  "folder_tree",
  "data_schema",
  "local_storage_schema",
  "api_contracts"
]);

function detectWrongSection(index: number, record: Record<string, unknown>): number {
  const fullMatch = PRD_SECTIONS.findIndex(
    (candidate, candidateIdx) =>
      candidateIdx !== index && candidate.fields.every((key) => Object.hasOwn(record, key))
  );
  if (fullMatch >= 0) return fullMatch;

  let bestIdx = -1;
  let bestHits = 0;
  for (let i = 0; i < PRD_SECTIONS.length; i++) {
    if (i === index) continue;
    const hits = PRD_SECTIONS[i].fields.filter((key) => Object.hasOwn(record, key)).length;
    if (hits > bestHits) {
      bestHits = hits;
      bestIdx = i;
    }
  }
  return bestHits > 0 ? bestIdx : -1;
}

export function readPrdSection(index: number, raw: unknown): Partial<PrdDoc> {
  const section = PRD_SECTIONS[index];
  if (!section || !raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Bagian PRD tidak valid.");
  }
  const record = raw as Record<string, unknown>;
  if (!section.fields.some((key) => Object.hasOwn(record, key))) {
    const otherIdx = detectWrongSection(index, record);
    if (otherIdx >= 0) {
      const other = PRD_SECTIONS[otherIdx];
      throw new Error(
        `JSON ini untuk bagian ${otherIdx + 1} (${other.label}). Bagian aktif adalah ${index + 1} (${section.label}). Tempel JSON untuk ${section.label} terlebih dahulu.`
      );
    }
  }

  const normalizedFallback = parsePrdDoc(record);
  const fields = section.fields.map((key) => {
    const hasKey = Object.hasOwn(record, key);
    if (!hasKey) {
      if (section.id === "design" && key === "starter_note") {
        return [key, "tidak ada"] as const;
      }
      if (section.id === "contracts" && section.fields.some((candidate) => Object.hasOwn(record, candidate))) {
        return [key, []] as const;
      }
      throw new Error("Field PRD belum diisi: " + key);
    }
    const rawValue = record[key];
    const strict = PrdDocSchema.shape[key].safeParse(rawValue);
    let value: unknown;
    if (strict.success) {
      value = strict.data;
    } else {
      if (ARRAY_PRD_FIELDS.has(key) && !Array.isArray(rawValue)) {
        throw new Error(`Field PRD ${key} harus berupa daftar (array).`);
      }
      value = normalizedFallback[key];
    }
    if ((key === "features" || key === "requirements" || key === "flows") && Array.isArray(value) && !value.length) {
      throw new Error("Bagian PRD kosong: " + key);
    }
    return [key, value] as const;
  });
  return Object.fromEntries(fields);
}

export function readPrdPrefix(parts: unknown[]): Partial<PrdDoc> {
  return Object.assign({}, ...parts.map((part, index) => readPrdSection(index, part)));
}

// Legacy or damaged checkpoints can have an unusable suffix. Only validated fields own progress.
export function validPrdParts(parts: unknown[]) {
  const valid = [];
  for (let i = 0; i < Math.min(parts.length, PRD_SECTIONS.length); i++) {
    try {
      valid.push(readPrdSection(i, parts[i]));
    } catch {
      break;
    }
  }
  return valid;
}

export function extendsPrdPrefix(saved: unknown[], next: unknown[]): boolean {
  return saved.length <= next.length && saved.every((section, index) =>
    JSON.stringify(section) === JSON.stringify(next[index])
  );
}
