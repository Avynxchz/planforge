import { PrdDocSchema, type PrdDoc } from "./schema.ts";

export const PRD_SECTIONS = [
  { id: "product", label: "Tujuan produk", fields: ["project_name", "one_liner", "summary", "first_win", "problem", "personas", "goals", "non_goals"] },
  { id: "features", label: "Fitur MVP", fields: ["features"] },
  { id: "requirements", label: "Persyaratan", fields: ["requirements", "non_functional"] },
  { id: "flows", label: "Alur dan risiko", fields: ["flows", "risks", "metrics"] },
  { id: "design", label: "Arsitektur", fields: ["architecture_summary", "storage_mode", "tech_stack", "folder_tree", "starter_note"] },
  { id: "contracts", label: "Kontrak data dan API", fields: ["data_schema", "local_storage_schema", "api_contracts"] }
] as const satisfies readonly { id: string; label: string; fields: readonly (keyof PrdDoc)[] }[];

export function readPrdSection(index: number, raw: unknown): Partial<PrdDoc> {
  const section = PRD_SECTIONS[index];
  if (!section || !raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Bagian PRD tidak valid.");
  }
  const record = raw as Record<string, unknown>;
  if (!section.fields.some(key => Object.hasOwn(record, key))) {
    const other = PRD_SECTIONS.find(candidate => candidate.fields.every(key => Object.hasOwn(record, key)));
    if (other) {
      throw new Error(`JSON ini untuk bagian ${PRD_SECTIONS.indexOf(other) + 1} (${other.label}). Bagian aktif adalah ${index + 1} (${section.label}). Tempel JSON untuk ${section.label} terlebih dahulu.`);
    }
  }
  const fields = section.fields.map(key => {
    if (!Object.hasOwn(record, key)) throw new Error("Field PRD belum diisi: " + key);
    const value = PrdDocSchema.shape[key].parse(record[key]);
    if ((key === "features" || key === "requirements" || key === "flows") && Array.isArray(value) && !value.length) {
      throw new Error("Bagian PRD kosong: " + key);
    }
    return [key, value];
  });
  return Object.fromEntries(fields);
}

export function readPrdPrefix(parts: unknown[]): Partial<PrdDoc> {
  return Object.assign({}, ...parts.map((part, index) => readPrdSection(index, part)));
}
