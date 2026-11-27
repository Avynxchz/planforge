import type { PrdDoc, TasksDoc } from "@/lib/plan-engine/schema";

export type PrdSectionId =
  | "prd-overview"
  | "prd-features"
  | "prd-requirements"
  | "prd-flows"
  | "prd-architecture"
  | "prd-schema"
  | "prd-api-folder"
  | "prd-risks";

export interface PrdTocEntry {
  id: PrdSectionId;
  num: string;
  label: string;
  shortDesc: string;
  count?: number;
}

export function prettyJson(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return trimmed;
  }
}

export function buildPrdToc(prd: PrdDoc): PrdTocEntry[] {
  return [
    { id: "prd-overview", num: "01", label: "Overview", shortDesc: "Ringkasan & persona" },
    {
      id: "prd-features",
      num: "02",
      label: "Core Features",
      shortDesc: "Katalog & roadmap fitur",
      count: prd.features.length
    },
    {
      id: "prd-requirements",
      num: "03",
      label: "Requirements",
      shortDesc: "Kebutuhan & NFR",
      count: prd.requirements.length
    },
    {
      id: "prd-flows",
      num: "04",
      label: "User Flow & Sequence",
      shortDesc: "Alur pengguna & diagram",
      count: prd.flows.length
    },
    {
      id: "prd-architecture",
      num: "05",
      label: "Architecture & Stack",
      shortDesc: "Arsitektur & teknologi",
      count: prd.tech_stack.length
    },
    {
      id: "prd-schema",
      num: "06",
      label: prd.storage_mode === "local_storage" ? "Local Storage" : "Database & ERD",
      shortDesc: prd.storage_mode === "local_storage" ? "Skema lokal" : "ERD, tabel & SQL",
      count: prd.data_schema.length + prd.local_storage_schema.length
    },
    {
      id: "prd-api-folder",
      num: "07",
      label: "API & Folder Tree",
      shortDesc: "Kontrak API & struktur",
      count: prd.api_contracts.length + prd.folder_tree.length
    },
    {
      id: "prd-risks",
      num: "08",
      label: "Risks & Metrics",
      shortDesc: "Matriks risiko & KPI",
      count: prd.risks.length + prd.metrics.length
    }
  ];
}

interface StackLogoSpec {
  keywords: RegExp;
  light: string;
  dark: string;
  brand: string;
}

const STACK_LOGOS: StackLogoSpec[] = [
  { keywords: /\bnext(\.js|js)?\b/i, light: "/images/stack/nextjs-light.webp", dark: "/images/stack/nextjs-dark.webp", brand: "Next.js" },
  { keywords: /\btanstack\b/i, light: "/images/stack/tanstack.webp", dark: "/images/stack/tanstack.webp", brand: "TanStack" },
  { keywords: /\bexpo\b|react\s*native/i, light: "/images/stack/expo-light.webp", dark: "/images/stack/expo-dark.webp", brand: "Expo" },
  { keywords: /\breact\b/i, light: "/images/stack/react.webp", dark: "/images/stack/react.webp", brand: "React" },
  { keywords: /\btailwind/i, light: "/images/stack/tailwind.webp", dark: "/images/stack/tailwind.webp", brand: "Tailwind CSS" },
  { keywords: /\btypescript\b|\bts\b/i, light: "/images/stack/typescript.webp", dark: "/images/stack/typescript.webp", brand: "TypeScript" },
  { keywords: /\bsupabase\b/i, light: "/images/stack/supabase.webp", dark: "/images/stack/supabase.webp", brand: "Supabase" },
  { keywords: /\bpostgres(ql)?\b|\bpg\b/i, light: "/images/stack/postgresql.webp", dark: "/images/stack/postgresql.webp", brand: "PostgreSQL" },
  { keywords: /\bturso\b|\blibsql\b/i, light: "/images/stack/turso-light.webp", dark: "/images/stack/turso-dark.webp", brand: "Turso / LibSQL" },
  { keywords: /\bsqlite\b/i, light: "/images/stack/sqlite.webp", dark: "/images/stack/sqlite.webp", brand: "SQLite" },
  { keywords: /\bdrizzle\b/i, light: "/images/stack/drizzle-light.webp", dark: "/images/stack/drizzle-dark.webp", brand: "Drizzle ORM" },
  { keywords: /\bprisma\b/i, light: "/images/stack/prisma-light.webp", dark: "/images/stack/prisma-dark.webp", brand: "Prisma" },
  { keywords: /\bmidtrans\b/i, light: "/images/stack/midtrans.webp", dark: "/images/stack/midtrans.webp", brand: "Midtrans" },
  { keywords: /\bxendit\b/i, light: "/images/stack/xendit.webp", dark: "/images/stack/xendit.webp", brand: "Xendit" },
  { keywords: /\bstripe\b/i, light: "/images/stack/stripe.webp", dark: "/images/stack/stripe.webp", brand: "Stripe" },
  { keywords: /\bvercel\b/i, light: "/images/stack/vercel-light.webp", dark: "/images/stack/vercel-dark.webp", brand: "Vercel" },
  { keywords: /\bdocker\b/i, light: "/images/stack/docker.webp", dark: "/images/stack/docker.webp", brand: "Docker" },
  { keywords: /\bcloudflare\b/i, light: "/images/stack/cloudflare.webp", dark: "/images/stack/cloudflare.webp", brand: "Cloudflare" },
  { keywords: /\bredis\b|\bupstash\b/i, light: "/images/stack/redis.webp", dark: "/images/stack/redis.webp", brand: "Redis" },
  { keywords: /\bthree(\.js|js)?\b|\bwebgl\b/i, light: "/images/stack/threejs-light.webp", dark: "/images/stack/threejs-dark.webp", brand: "Three.js" },
  { keywords: /\bvitest\b/i, light: "/images/stack/vitest.webp", dark: "/images/stack/vitest.webp", brand: "Vitest" },
  { keywords: /\bplaywright\b/i, light: "/images/stack/playwright.webp", dark: "/images/stack/playwright.webp", brand: "Playwright" },
  { keywords: /\bvite\b/i, light: "/images/stack/vite.webp", dark: "/images/stack/vite.webp", brand: "Vite" },
  { keywords: /\bhono\b/i, light: "/images/stack/hono.webp", dark: "/images/stack/hono.webp", brand: "Hono" },
  { keywords: /\bexpress\b/i, light: "/images/stack/express-light.webp", dark: "/images/stack/express-dark.webp", brand: "Express" },
  { keywords: /\bnode(\.js|js)?\b/i, light: "/images/stack/nodejs.webp", dark: "/images/stack/nodejs.webp", brand: "Node.js" },
  { keywords: /\bpython\b|\bfastapi\b|\bdjango\b/i, light: "/images/stack/python.webp", dark: "/images/stack/python.webp", brand: "Python" },
  { keywords: /\bfirebase\b/i, light: "/images/stack/firebase.webp", dark: "/images/stack/firebase.webp", brand: "Firebase" },
  { keywords: /\bmongo(db)?\b/i, light: "/images/stack/mongodb.webp", dark: "/images/stack/mongodb.webp", brand: "MongoDB" },
  { keywords: /\bsentry\b/i, light: "/images/stack/sentry-light.webp", dark: "/images/stack/sentry-dark.webp", brand: "Sentry" },
  { keywords: /\bresend\b/i, light: "/images/stack/resend-light.webp", dark: "/images/stack/resend-dark.webp", brand: "Resend" },
  { keywords: /\bzod\b/i, light: "/images/stack/zod.webp", dark: "/images/stack/zod.webp", brand: "Zod" },
  { keywords: /\bpwa\b|service\s*worker|indexeddb|localstorage/i, light: "/images/stack/pwa.webp", dark: "/images/stack/pwa.webp", brand: "Web / PWA" }
];

export function resolveStackLogo(
  decision: string,
  layer: string,
  isDay: boolean
): { src: string; brand: string } | null {
  const combined = `${decision} ${layer}`;
  for (const item of STACK_LOGOS) {
    if (item.keywords.test(combined)) {
      return { src: isDay ? item.light : item.dark, brand: item.brand };
    }
  }
  return null;
}

export interface FeatureTaskStats {
  total: number;
  done: number;
  inProgress: number;
  failed: number;
  statusLabel: "Selesai" | "Dikerjakan" | "Terkendala" | "Rencana";
}

export function computeFeatureTaskStats(
  featureName: string,
  tasksDoc?: TasksDoc | null
): FeatureTaskStats {
  const tasks = tasksDoc?.tasks || [];
  const norm = featureName.trim().toLowerCase();
  const matched = tasks.filter((t) => {
    const tf = (t.feature || "").trim().toLowerCase();
    return tf === norm || (norm.length >= 4 && (tf.includes(norm) || norm.includes(tf)));
  });
  const total = matched.length;
  const done = matched.filter((t) => t.status === "selesai").length;
  const inProgress = matched.filter((t) => t.status === "dikerjakan").length;
  const failed = matched.filter((t) => t.status === "gagal" || t.status === "terkendala").length;

  let statusLabel: FeatureTaskStats["statusLabel"] = "Rencana";
  if (failed > 0) statusLabel = "Terkendala";
  else if (total > 0 && done === total) statusLabel = "Selesai";
  else if (inProgress > 0 || done > 0) statusLabel = "Dikerjakan";

  return { total, done, inProgress, failed, statusLabel };
}

export function generateSqlFromSchema(prd: PrdDoc): string {
  if (!prd.data_schema.length) {
    return "-- Tidak ada tabel relasional pada skema PRD ini.";
  }
  const blocks: string[] = [
    `-- Generated SQL DDL from PlanForge PRD: ${prd.project_name}`,
    `-- Storage mode: ${prd.storage_mode}`,
    ""
  ];

  for (const ent of prd.data_schema) {
    const tbl = ent.entity.replace(/[^a-zA-Z0-9_]/g, "_");
    if (ent.description) blocks.push(`-- ${ent.description}`);
    blocks.push(`CREATE TABLE IF NOT EXISTS ${tbl} (`);
    const colLines = ent.fields.map((f) => {
      const col = f.name.replace(/[^a-zA-Z0-9_]/g, "_");
      const sqlType = f.type.toUpperCase();
      const cons = f.constraints ? ` ${f.constraints}` : "";
      const comment = f.note ? ` -- ${f.note}` : "";
      return `  ${col} ${sqlType}${cons}${comment}`;
    });
    const fkLines = ent.relations
      .filter((r) => r.via)
      .map((r) => {
        const target = r.target.replace(/[^a-zA-Z0-9_]/g, "_");
        return `  -- Relation (${r.type}) -> ${target} via ${r.via}`;
      });
    const joinedCols = colLines.map((line, i) => {
      const hasComma = i < colLines.length - 1;
      const commentIdx = line.indexOf(" -- ");
      if (!hasComma) return line;
      if (commentIdx >= 0) {
        return `${line.slice(0, commentIdx)},${line.slice(commentIdx)}`;
      }
      return `${line},`;
    });
    blocks.push(...joinedCols);
    if (fkLines.length) blocks.push(...fkLines);
    blocks.push(");");
    blocks.push("");
  }

  return blocks.join("\n").trim();
}

export function buildCurlCommand(api: PrdDoc["api_contracts"][number]): string {
  const lines = [`curl -X ${api.method} "http://localhost:3000${api.path}" \\`];
  lines.push('  -H "Content-Type: application/json" \\');
  if (api.auth === "user" || api.auth === "admin") {
    lines.push('  -H "Authorization: Bearer <TOKEN>" \\');
  } else if (api.auth === "api_key") {
    lines.push('  -H "X-API-Key: <API_KEY>" \\');
  }
  const body = prettyJson(api.request_body);
  if (body && api.method !== "GET") {
    const compact = body.replace(/\s+/g, " ").replace(/'/g, "'\\''");
    lines.push(`  -d '${compact}'`);
  } else {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = last.replace(/ \\$/, "");
  }
  return lines.join("\n");
}
