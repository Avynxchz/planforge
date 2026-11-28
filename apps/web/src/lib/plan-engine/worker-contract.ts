import type {
  PlanBundle,
  PrdDoc,
  TaskBehavior,
  TaskBehaviorCheck,
  TaskItem
} from "./schema.ts";

/**
 * Canonical browser & audit contract mirrored from src/shared/behavior-spec.mjs
 * and src/worker/environment/audit.mjs so PlanForge v2 plans pass worker.mjs audit_plan
 * with zero errors out of the box.
 */
export const CHECK_BROWSER = [
  "text",
  "count",
  "visible",
  "attr",
  "canvasNotBlank",
  "click",
  "wait",
  "request",
  "url",
  "noConsoleError",
  "noHorizontalOverflow"
] as const;

export type BehaviorCheckType = (typeof CHECK_BROWSER)[number];

export const PERLU_SELECTOR = new Set<string>([
  "text",
  "count",
  "visible",
  "attr",
  "canvasNotBlank",
  "click"
]);

export const ASSERT_CHECK_TYPES = new Set<string>([
  "text",
  "count",
  "visible",
  "attr",
  "canvasNotBlank",
  "request",
  "url",
  "noConsoleError",
  "noHorizontalOverflow"
]);

export const CHECK_TYPE_ALIASES: Record<string, BehaviorCheckType> = {
  attribute: "attr",
  textContains: "text",
  textcontains: "text",
  noHorizontalScroll: "noHorizontalOverflow",
  nohorizontalscroll: "noHorizontalOverflow",
  horizontalOverflow: "noHorizontalOverflow",
  consoleError: "noConsoleError",
  noErrorConsole: "noConsoleError",
  noerrorconsole: "noConsoleError"
};

export const UI_FILE_RE = /(\.html?|\.css|\.vue|\.svelte|\.jsx|\.tsx)\b|(^|\/)(templates|static|public|assets)\//i;
export const UI_WORD_RE = /\b(browser|halaman|layar|viewport|responsif|mobile|tombol|klik|click|grafik|chart|canvas|frontend|dom)\b/i;
export const SCAFFOLD_TITLE_RE = /scaffold|kerangka|skeleton|setup|inisial|struktur dasar|bootstrap|bangun dasar/i;
export const MANIFEST_FILE_RE =
  /(^|\/)(package\.json|pyproject\.toml|Cargo\.toml|go\.mod|pom\.xml|build\.gradle|vite\.config\.[cm]?[jt]s|next\.config\.[cm]?[jt]s|astro\.config\.[cm]?[jt]s|tsconfig\.json)$/i;
export const ASSUMES_EXISTING_STARTER_RE =
  /(berbasis\s+starter\s+yang\s+sudah\s+ada|di\s+atas\s+starter\s+yang\s+sudah\s+ada|starter\s+(?:sudah|telah)\s+(?:tersedia|ada)|existing\s+starter\s+project)/i;
export const NEEDS_BUILD_RE = /\bnpm run\b|\byarn\b|\bpnpm\b|\bvite\b|next build|\btsc\b/i;

const STANDARD_NPM_SCRIPTS = new Set(["dev", "build", "test", "preview", "start", "typecheck", "lint"]);
const NPM_RUN_SCRIPT_RE =
  /(^|&&|\|\||;|\n|\|)(\s*npm(?:\.cmd)?\s+(?:(?:--silent|--quiet|-[sq])\s+)*(?:run|run-script)\s+(?:(?:--silent|--quiet|--if-present|-[sq])\s+)*)([\w:][\w:.-]*)/g;

const AWAL_PERINTAH_RE = /^\s*(shell|bash|perintah|command|cmd)\s*:?\s*/i;
const BUKAN_PERINTAH_RE = /^(buka|lihat|cek|pastikan|verifikasi|bandingkan|amati|klik|scroll|coba|screenshot|manual|uji\s+manual|test\s+manual)/i;

/**
 * Exact TypeScript mirror of src/shared/behavior-spec.mjs `taskUi(t)`.
 */
export function isUiTask(t: Partial<TaskItem> | null | undefined): boolean {
  if (!t) return false;
  const rawList = Array.isArray(t.files_or_areas) ? t.files_or_areas : [];
  const files = rawList.map((file) => String(file || "").replace(/\\/g, "/")).filter(Boolean);
  const targets = files.join(" ");
  const backendTarget = (file: string) =>
    /(^|\/)(routes|controllers|models|lib|api)(\/|$)/i.test(file) || /(^|\/)(server|web)\.js$/i.test(file);
  const uiTarget = (file: string) => UI_FILE_RE.test(file) || /(^|\/)(public|views)\//i.test(file);
  if (files.length && files.every(backendTarget) && !files.some(uiTarget)) return false;
  if (UI_FILE_RE.test(targets) || /(^|\/)(web|frontend|client|components|pages|views|ui)(\/|$)/i.test(targets)) {
    return true;
  }
  if (
    /(^|\/)(?:src\/)?(?:utils|data|cli|api|server|backend|worker|shared|database|db)(?:\/|(?:\.[^/]+)?$)|(^|\/)(?:bin|scripts)\//i.test(
      targets
    )
  ) {
    return false;
  }
  const text = [t.title, t.description, ...(Array.isArray(t.acceptance_criteria) ? t.acceptance_criteria : [])].join(" ");
  return UI_WORD_RE.test(text);
}

/**
 * Returns true ONLY when a task genuinely bootstraps project foundations on an empty folder
 * (not a UI/feature task that merely mentions "kerangka" in prose or assumes an existing starter).
 */
export function isScaffoldTask(t: Partial<TaskItem> | null | undefined): boolean {
  if (!t) return false;
  const title = String(t.title || "");
  const desc = String(t.description || "");
  const prompt = String(t.agent_prompt || "");
  const fullText = `${title} ${desc} ${prompt}`;
  if (ASSUMES_EXISTING_STARTER_RE.test(fullText)) return false;

  const files = Array.isArray(t.files_or_areas)
    ? t.files_or_areas.map((f) => String(f || "").replace(/\\/g, "/"))
    : [];
  const touchesManifest = files.some((f) => MANIFEST_FILE_RE.test(f));

  if (t.layer === "scaffold") {
    return touchesManifest || SCAFFOLD_TITLE_RE.test(`${title} ${desc}`);
  }
  return SCAFFOLD_TITLE_RE.test(title) && touchesManifest;
}

export function validateTaskBehavior(t: Partial<TaskItem> | null | undefined): string[] {
  if (!t) return [];
  const b = t.behavior;
  if (!b || typeof b !== "object" || Array.isArray(b)) {
    if (!(isUiTask(t) && t.ui !== false)) return [];
    const area = String((t.files_or_areas || []).join(", ") || t.title || "");
    const shortArea = area.length > 60 ? `${area.slice(0, 60)}...` : area;
    return [
      `task UI tanpa behavior — task ini menyentuh UI (${shortArea}) tetapi belum memiliki field behavior (url + checks) untuk diverifikasi browser oleh worker.`
    ];
  }

  const bad: string[] = [];
  const isNonNegNum = (v: unknown) => v == null || (Number.isFinite(Number(v)) && Number(v) >= 0);
  const isValidRegex = (v: unknown) => {
    if (v == null) return true;
    try {
      new RegExp(String(v));
      return true;
    } catch {
      return false;
    }
  };

  const url = String(b.url || "").trim();
  const checks = Array.isArray(b.checks) ? b.checks : [];
  if (!/^https?:\/\/\S+/.test(url)) {
    bad.push("behavior.url harus alamat http(s) yang bisa dibuka browser");
  }
  if (!checks.length) {
    bad.push("behavior.checks kosong — minimal harus ada 1 assertion terukur");
  }
  if (
    checks.length &&
    checks.every((c) => c && CHECK_BROWSER.includes(c.type as BehaviorCheckType)) &&
    !checks.some((c) => c && ASSERT_CHECK_TYPES.has(c.type))
  ) {
    bad.push("behavior.checks hanya berisi aksi/tunggu tanpa assertion bukti");
  }

  checks.forEach((c, idx) => {
    const label = `behavior.checks[${idx}]`;
    if (!c || typeof c !== "object") {
      bad.push(`${label} bukan objek`);
      return;
    }
    if (!CHECK_BROWSER.includes(c.type as BehaviorCheckType)) {
      bad.push(`${label}.type "${String(c.type).slice(0, 30)}" tidak dikenal`);
      return;
    }
    if (PERLU_SELECTOR.has(c.type) && !String(c.selector || "").trim()) {
      bad.push(`${label} (${c.type}) butuh selector`);
    }
    if (c.type === "text" && !(c.contains || c.matches || c.equals)) {
      bad.push(`${label} (text) butuh contains/matches/equals`);
    }
    if (c.type === "text" && !isValidRegex(c.matches)) {
      bad.push(`${label} (text) matches bukan regex sah`);
    }
    if (c.type === "count" && c.equals == null && c.min == null && c.max == null) {
      bad.push(`${label} (count) butuh equals/min/max`);
    }
    if (c.type === "count" && (!isNonNegNum(c.equals) || !isNonNegNum(c.min) || !isNonNegNum(c.max))) {
      bad.push(`${label} (count) equals/min/max harus angka >= 0`);
    }
    if (c.type === "attr" && !String(c.name || "").trim()) {
      bad.push(`${label} (attr) butuh name`);
    }
    if (c.type === "attr" && c.equals == null && !c.contains) {
      bad.push(`${label} (attr) butuh equals/contains`);
    }
    if (c.type === "canvasNotBlank" && !isNonNegNum(c.minPixels)) {
      bad.push(`${label} (canvasNotBlank) minPixels harus angka >= 0`);
    }
    if (c.type === "request" && !(c.urlContains || c.urlMatches)) {
      bad.push(`${label} (request) butuh urlContains/urlMatches`);
    }
    if (c.type === "request" && !isValidRegex(c.urlMatches)) {
      bad.push(`${label} (request) urlMatches bukan regex sah`);
    }
    if (c.type === "url" && !(c.contains || c.matches || c.equals)) {
      bad.push(`${label} (url) butuh contains/matches/equals`);
    }
    if (c.type === "url" && !isValidRegex(c.matches)) {
      bad.push(`${label} (url) matches bukan regex sah`);
    }
  });

  if (
    b.viewport &&
    (!isNonNegNum(b.viewport.width) || !isNonNegNum(b.viewport.height) || !(Number(b.viewport.width) > 0))
  ) {
    bad.push("behavior.viewport harus berisi width & height angka positif");
  }
  return bad;
}

export interface InferredRuntime {
  kind: "next" | "vite" | "astro" | "web";
  port: number;
  baseUrl: string;
  devCmd: string;
  scaffoldFiles: string[];
  stackLabel: string;
}

export function inferProjectRuntime(prd?: PrdDoc | null): InferredRuntime {
  const stackText = [
    ...(prd?.tech_stack || []).map((s) => `${s.layer} ${s.decision}`),
    prd?.architecture_summary || "",
    prd?.starter_note || "",
    ...(prd?.folder_tree || []).map((f) => f.path)
  ]
    .join(" ")
    .toLowerCase();

  if (/\bnext\.?js\b|next\.config|src\/app\/page\.tsx|app\/page\.tsx/.test(stackText)) {
    return {
      kind: "next",
      port: 3000,
      baseUrl: "http://127.0.0.1:3000",
      devCmd: "npm run dev -- --hostname 127.0.0.1 --port 3000",
      scaffoldFiles: ["package.json", ".gitignore", "tsconfig.json", "next.config.ts"],
      stackLabel: "Next.js + TypeScript"
    };
  }
  if (/\bastro\b|astro\.config/.test(stackText)) {
    return {
      kind: "astro",
      port: 4321,
      baseUrl: "http://127.0.0.1:4321",
      devCmd: "npm run dev -- --host 127.0.0.1 --port 4321",
      scaffoldFiles: ["package.json", ".gitignore", "tsconfig.json", "astro.config.mjs"],
      stackLabel: "Astro + TypeScript"
    };
  }
  if (/\bvite\b|vite\.config|three\.js|react\b|svelte|vue/.test(stackText)) {
    return {
      kind: "vite",
      port: 5173,
      baseUrl: "http://127.0.0.1:5173",
      devCmd: "npm run dev -- --host 127.0.0.1 --port 5173",
      scaffoldFiles: ["package.json", ".gitignore", "tsconfig.json", "vite.config.ts", "index.html"],
      stackLabel: "Vite + TypeScript"
    };
  }
  return {
    kind: "web",
    port: 3000,
    baseUrl: "http://127.0.0.1:3000",
    devCmd: "npm run dev",
    scaffoldFiles: ["package.json", ".gitignore", "tsconfig.json"],
    stackLabel: "Web Project"
  };
}

function inferRouteFromTask(task: TaskItem): string {
  const files = (task.files_or_areas || []).map((f) => String(f || "").replace(/\\/g, "/"));
  for (const f of files) {
    // Next.js App Router: src/app/menu/page.tsx -> /menu
    const nextApp = /(?:^|\/)app\/(.+)\/page\.[tj]sx?$/i.exec(f);
    if (nextApp && nextApp[1] && !nextApp[1].includes("[")) {
      const cleaned = nextApp[1]
        .split("/")
        .filter((seg) => !seg.startsWith("("))
        .join("/");
      if (cleaned) return `/${cleaned}`;
    }
    // Pages Router / Vite pages: src/pages/projects.tsx -> /projects (index -> /)
    const pagesMatch = /(?:^|\/)pages\/([^/]+)\.[tj]sx?$/i.exec(f);
    if (pagesMatch && pagesMatch[1] && !pagesMatch[1].startsWith("_") && !pagesMatch[1].includes("[")) {
      const slug = pagesMatch[1].toLowerCase();
      if (slug === "index" || slug === "home") return "/";
      return `/${slug}`;
    }
  }
  const text = `${task.title} ${task.description} ${(task.acceptance_criteria || []).join(" ")}`;
  const explicitRoute = /\b(?:route|rute|url|path|halaman)\s*(?:adalah|is|:|=)?\s*(\/[a-z0-9][a-z0-9/_-]*)/i.exec(text);
  if (explicitRoute && explicitRoute[1] && !explicitRoute[1].startsWith("/api/")) {
    return explicitRoute[1];
  }
  return "/";
}

function trimUrlPunctuation(url: string): string {
  return String(url || "").trim().replace(/[,.;:!?)'"\]]+$/, "");
}

function sanitizeSingleCheck(raw: unknown): TaskBehaviorCheck | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = { ...(raw as Record<string, unknown>) };
  const rawType = String(rec.type || "").trim();
  const mappedType = CHECK_BROWSER.includes(rawType as BehaviorCheckType)
    ? (rawType as BehaviorCheckType)
    : CHECK_TYPE_ALIASES[rawType] || CHECK_TYPE_ALIASES[rawType.toLowerCase()];
  if (!mappedType) return null;

  const out: TaskBehaviorCheck = { type: mappedType };
  if (typeof rec.selector === "string" && rec.selector.trim()) out.selector = rec.selector.trim();

  if (mappedType === "text") {
    const contains = rec.contains ?? rec.text ?? rec.expected;
    if (typeof contains === "string" && contains.trim()) out.contains = contains.trim();
    if (typeof rec.equals === "string" && rec.equals.trim()) {
      const largeSel = /^(?:body|html|main|#app|#root|\.container)$/i;
      if (out.selector && largeSel.test(out.selector)) out.contains = rec.equals.trim();
      else out.equals = rec.equals.trim();
    }
    if (typeof rec.matches === "string" && rec.matches.trim()) out.matches = rec.matches.trim();
    if (!out.selector) out.selector = "body";
    if (!out.contains && !out.equals && !out.matches) return null;
  } else if (mappedType === "count") {
    if (!out.selector) return null;
    if (rec.equals != null && Number.isFinite(Number(rec.equals)) && Number(rec.equals) >= 0) out.equals = Number(rec.equals);
    if (rec.min != null && Number.isFinite(Number(rec.min)) && Number(rec.min) >= 0) out.min = Number(rec.min);
    if (rec.max != null && Number.isFinite(Number(rec.max)) && Number(rec.max) >= 0) out.max = Number(rec.max);
    if (out.equals == null && out.min == null && out.max == null) out.min = 1;
  } else if (mappedType === "visible" || mappedType === "click") {
    if (!out.selector) out.selector = "body";
  } else if (mappedType === "attr") {
    const attrName = String(rec.name || rec.property || "").trim();
    if (!out.selector || !attrName) return null;
    out.name = attrName;
    if (typeof rec.equals === "string") out.equals = rec.equals;
    else if (typeof rec.contains === "string" && rec.contains) out.contains = rec.contains;
    else if (typeof rec.expected === "string" && rec.expected) out.contains = rec.expected;
    else return null;
  } else if (mappedType === "canvasNotBlank") {
    if (!out.selector) out.selector = "canvas";
    if (rec.minPixels != null && Number.isFinite(Number(rec.minPixels)) && Number(rec.minPixels) >= 0) {
      out.minPixels = Number(rec.minPixels);
    } else {
      out.minPixels = 100;
    }
  } else if (mappedType === "request") {
    if (typeof rec.urlContains === "string" && rec.urlContains.trim()) out.urlContains = rec.urlContains.trim();
    if (typeof rec.urlMatches === "string" && rec.urlMatches.trim()) out.urlMatches = rec.urlMatches.trim();
    if (rec.status != null && Number.isFinite(Number(rec.status))) out.status = Number(rec.status);
    if (!out.urlContains && !out.urlMatches) return null;
  } else if (mappedType === "url") {
    if (typeof rec.contains === "string" && rec.contains.trim()) out.contains = rec.contains.trim();
    if (typeof rec.equals === "string" && rec.equals.trim()) out.equals = rec.equals.trim();
    if (typeof rec.matches === "string" && rec.matches.trim()) out.matches = rec.matches.trim();
    if (!out.contains && !out.equals && !out.matches) return null;
  } else if (mappedType === "wait") {
    if (rec.ms != null && Number.isFinite(Number(rec.ms)) && Number(rec.ms) >= 0) {
      out.ms = Math.min(10000, Number(rec.ms));
    }
  }

  return out;
}

export function normalizeRawBehavior(raw: unknown): TaskBehavior | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const url = trimUrlPunctuation(String(rec.url || ""));
  const checks = Array.isArray(rec.checks)
    ? rec.checks.map(sanitizeSingleCheck).filter((c): c is TaskBehaviorCheck => Boolean(c))
    : [];

  let viewport: TaskBehavior["viewport"];
  if (rec.viewport && typeof rec.viewport === "object" && !Array.isArray(rec.viewport)) {
    const vp = rec.viewport as Record<string, unknown>;
    const w = Number(vp.width);
    const h = Number(vp.height);
    if (Number.isFinite(w) && w > 0) {
      viewport = { width: Math.round(w), height: Number.isFinite(h) && h > 0 ? Math.round(h) : 800 };
    }
  }

  let server: TaskBehavior["server"];
  if (rec.server && typeof rec.server === "object" && !Array.isArray(rec.server)) {
    const sv = rec.server as Record<string, unknown>;
    const cmd = String(sv.cmd || "").trim();
    if (cmd) {
      server = {
        cmd,
        ready: sv.ready ? trimUrlPunctuation(String(sv.ready)) : url || undefined,
        timeoutSec:
          sv.timeoutSec != null && Number.isFinite(Number(sv.timeoutSec)) && Number(sv.timeoutSec) > 0
            ? Math.min(180, Math.round(Number(sv.timeoutSec)))
            : 60
      };
    }
  }

  const out: TaskBehavior = { url, checks };
  if (viewport) out.viewport = viewport;
  if (server) out.server = server;
  if (rec.settleMs != null && Number.isFinite(Number(rec.settleMs)) && Number(rec.settleMs) >= 0) {
    out.settleMs = Math.min(5000, Math.round(Number(rec.settleMs)));
  }
  if (rec.timeoutSec != null && Number.isFinite(Number(rec.timeoutSec)) && Number(rec.timeoutSec) >= 10) {
    out.timeoutSec = Math.min(600, Math.round(Number(rec.timeoutSec)));
  }
  return out;
}

/**
 * Ensures every UI task has a valid worker-compatible `behavior` object (with local `server.cmd`,
 * `url`, `viewport`, and real assertions).
 */
export function synthesizeBehaviorForUiTask(task: TaskItem, prd?: PrdDoc | null): TaskBehavior {
  const runtime = inferProjectRuntime(prd);
  const existing = task.behavior ? normalizeRawBehavior(task.behavior) : undefined;
  const route = inferRouteFromTask(task);
  const url =
    existing?.url && /^https?:\/\/\S+/.test(existing.url)
      ? existing.url
      : `${runtime.baseUrl}${route === "/" ? "/" : route}`;

  const taskText = `${task.title} ${task.description} ${(task.acceptance_criteria || []).join(" ")}`.toLowerCase();
  const isCanvasTask = /\b(canvas|webgl|three\.js|threejs|3d|grafik|chart)\b/i.test(taskText);
  const isMobileTask = /\b(mobile|360px|390px|hp|smartphone|android)\b/i.test(taskText);

  const validExistingChecks = (existing?.checks || []).filter((c) => ASSERT_CHECK_TYPES.has(c.type));
  let checks: TaskBehaviorCheck[];
  if (existing && validExistingChecks.length > 0 && validateTaskBehavior({ ...task, behavior: { ...existing, url } }).length === 0) {
    checks = existing.checks;
  } else {
    const primaryCheck: TaskBehaviorCheck = isCanvasTask
      ? { type: "canvasNotBlank", selector: "canvas", minPixels: 100 }
      : { type: "visible", selector: "body" };
    checks = [primaryCheck, { type: "noConsoleError" }, { type: "noHorizontalOverflow" }];
  }

  const needsLocalServer = /localhost:|127\.0\.0\.1:/.test(url);
  const server = existing?.server?.cmd
    ? existing.server
    : needsLocalServer
      ? { cmd: runtime.devCmd, ready: url, timeoutSec: 60 }
      : undefined;

  const viewport = existing?.viewport || (isMobileTask ? { width: 390, height: 844 } : { width: 1280, height: 800 });

  return {
    url,
    viewport,
    ...(server ? { server } : {}),
    checks,
    ...(existing?.settleMs != null ? { settleMs: existing.settleMs } : {}),
    ...(existing?.timeoutSec != null ? { timeoutSec: existing.timeoutSec } : {})
  };
}

function splitShellSegments(v: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: string | null = null;
  for (let i = 0; i < v.length; i++) {
    const ch = v[i];
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      cur += ch;
      continue;
    }
    if ((ch === "&" && v[i + 1] === "&") || (ch === "|" && v[i + 1] === "|")) {
      out.push(cur);
      cur = "";
      i++;
      continue;
    }
    if (ch === ";" || ch === "\n" || ch === "|") {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

export function extractVerificationCwdPrefix(verification: string): string {
  const raw = String(verification || "").trim();
  for (const line of raw.split(/[\r\n]+/)) {
    const cd = /^\s*(?:cd|pushd)\s+(?:\/d\s+)?["']?([^"&|]+?)["']?\s*(?:&&|&|$)/i.exec(line);
    if (cd) return cd[1].trim().replace(/[/\\]+$/, "") || ".";
  }
  return ".";
}

/**
 * Mirrors worker.mjs auditPlan verification shell checks (sentence check, always-pass tail, Windows single-quote leak).
 */
export function detectVerificationIssues(verification: string): string[] {
  const raw = String(verification || "").trim();
  if (!raw) return ["verification kosong"];
  const v = raw.replace(AWAL_PERINTAH_RE, "");
  const segs = splitShellSegments(v);
  const first = segs[0] || "";
  const issues: string[] = [];

  if (!first) {
    issues.push("verification kosong");
    return issues;
  }

  const tok0 = (first.match(/^["'`]?([^\s"'`|&]+)/) || ["", ""])[1];
  const pathish = /[/\\]/.test(tok0) || /^[A-Za-z]:/.test(tok0) || /\.exe$/i.test(tok0);
  if (BUKAN_PERINTAH_RE.test(first) || /^[^a-zA-Z~._/-]/.test(tok0) || (!pathish && /^[A-Z]/.test(tok0))) {
    issues.push(`verification bukan perintah shell nyata: "${first.slice(0, 60)}"`);
  }

  for (const line of v.split(/[\r\n]+/)) {
    const tail = line.split(";").pop()?.trim() || "";
    const orTail = tail.split(" || ").pop()?.trim() || "";
    const alwaysOk = (s: string) => /^(?:echo|printf|true|:)(?:\s|$)/.test(s) || /^exit\s+0$/i.test(s);
    const culprit = alwaysOk(tail) ? tail : alwaysOk(orTail) && orTail !== tail ? orTail : "";
    if (culprit) {
      issues.push(
        `verification ditutup "${culprit.slice(0, 40)}" yang selalu exit 0 sehingga menyembunyikan kegagalan — hapus atau rangkai dengan &&`
      );
    }
  }

  const withoutDouble = v.replace(/"[^"]*"/g, '""');
  const singleLeak = [...withoutDouble.matchAll(/'([^']*)'/g)].find((m) => /[|&<>]/.test(m[1]));
  if (singleLeak) {
    issues.push(
      `kutip satu tidak melindungi operator shell di cmd.exe Windows (${singleLeak[0].slice(0, 40)}) — gunakan kutip dua`
    );
  }

  return issues;
}

/**
 * Strips always-succeeding suffixes (`|| true`, `|| echo ...`, `; echo ...`) so generated verification
 * commands cannot fail audit_plan for vacuous success.
 */
export function sanitizeVerificationTail(verification: string): string {
  const raw = String(verification || "").trim().replace(AWAL_PERINTAH_RE, "");
  if (!raw) return raw;
  return raw
    .replace(/\s*\|\|\s*(?:true|exit\s+0|:|echo\b[^\r\n]*)$/i, "")
    .replace(/\s*;\s*(?:true|exit\s+0|:|echo\b[^\r\n]*)$/i, "")
    .trim();
}

function isNpmScriptDeclaredInGraph(
  task: TaskItem | undefined,
  scriptName: string,
  byId: Map<string, TaskItem>,
  seen = new Set<string>()
): boolean {
  if (!task || seen.has(task.id)) return false;
  seen.add(task.id);
  const text = [task.description, task.agent_hint, ...(task.acceptance_criteria || [])].join(" ");
  const touchesPkg = (task.files_or_areas || []).some((f) => /^\.?\/?package\.json$/i.test(String(f).replace(/\\/g, "/")));
  const tokens: string[] = text.match(/[\w@./:-]+/g) ?? [];
  if (touchesPkg && tokens.includes(scriptName)) return true;
  return (task.depends_on || []).some((id) => isNpmScriptDeclaredInGraph(byId.get(id), scriptName, byId, seen));
}

function extractNpmRunScriptsFromCommand(command: string): string[] {
  const shell = String(command || "").replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, " ");
  const found: string[] = [];
  for (const m of shell.matchAll(NPM_RUN_SCRIPT_RE)) {
    if (m[3]) found.push(m[3]);
  }
  return found;
}

/**
 * Exact mirror of src/shared/npm-contract.mjs `missingNpmScripts(tasks, pkg)`.
 * When `existingScripts` is provided (from disk package.json), validates strictly against those keys.
 * Otherwise validates against baseline standard scripts so exotic imaginary scripts (e.g. test:e2e, test:lighthouse)
 * are caught early in Smart Health v2.
 */
export function findUndeclaredNpmScripts(
  tasks: TaskItem[],
  existingScripts?: string[] | Record<string, string> | null
): Array<{ taskId: string; scriptName: string; available: string[] }> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const hasExplicitPkg = existingScripts != null;
  const available = Array.isArray(existingScripts)
    ? existingScripts.filter(Boolean)
    : existingScripts && typeof existingScripts === "object"
      ? Object.keys(existingScripts)
      : [...STANDARD_NPM_SCRIPTS];
  const allowedSet = new Set(available);
  const out: Array<{ taskId: string; scriptName: string; available: string[] }> = [];

  for (const t of tasks) {
    const cmds = [t.verification, t.behavior?.server?.cmd].filter((c): c is string => Boolean(c));
    const reportedForTask = new Set<string>();
    for (const cmd of cmds) {
      for (const scriptName of extractNpmRunScriptsFromCommand(cmd)) {
        if (reportedForTask.has(scriptName)) continue;
        if (allowedSet.has(scriptName)) continue;
        if (isNpmScriptDeclaredInGraph(t, scriptName, byId)) continue;
        // When package.json does not exist yet, allow standard script names and flag exotic imaginary ones
        if (!hasExplicitPkg && STANDARD_NPM_SCRIPTS.has(scriptName)) continue;
        reportedForTask.add(scriptName);
        out.push({ taskId: t.id, scriptName, available });
      }
    }
  }
  return out;
}

function pickFallbackNpmScript(missingScript: string, available: string[]): string | null {
  if (!available.length) return null;
  const has = (name: string) => available.includes(name);
  if (/^(dev|serve|start)/i.test(missingScript)) {
    if (has("dev")) return "dev";
    if (has("start")) return "start";
    if (has("preview")) return "preview";
  }
  if (/(test|spec|e2e|unit|integration|lighthouse|a11y|audit|verify)/i.test(missingScript)) {
    if (has("test")) return "test";
    if (has("build")) return "build";
  }
  if (/(typecheck|tsc|lint|format|check|build|compile)/i.test(missingScript)) {
    if (has("typecheck") && /typecheck|tsc/i.test(missingScript)) return "typecheck";
    if (has("lint") && /lint/i.test(missingScript)) return "lint";
    if (has("build")) return "build";
    if (has("test")) return "test";
  }
  if (has("build")) return "build";
  if (has("test")) return "test";
  return available[0] || null;
}

function dedupeAndChainCommands(cmd: string): string {
  const parts = cmd
    .split(/\s*&&\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const unique: string[] = [];
  for (const p of parts) {
    if (!unique.includes(p)) unique.push(p);
  }
  return unique.join(" && ");
}

/**
 * Rewrites undeclared/imaginary `npm run <script>` invocations inside a command string
 * to real available scripts so worker.mjs `audit_plan` never rejects hallucinated scripts.
 */
export function reconcileCommandNpmScripts(
  command: string,
  task: TaskItem,
  byId: Map<string, TaskItem>,
  availableScripts: string[]
): { command: string; replacements: Array<{ from: string; to: string }> } {
  const allowedSet = new Set(availableScripts);
  const replacements: Array<{ from: string; to: string }> = [];

  // Rewrite only outside quotes by splitting string into quoted vs unquoted chunks
  const parts = String(command || "").split(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g);
  const rewritten = parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part; // inside quotes: keep verbatim
      return part.replace(NPM_RUN_SCRIPT_RE, (full, sep: string, prefix: string, scriptName: string) => {
        if (allowedSet.has(scriptName) || isNpmScriptDeclaredInGraph(task, scriptName, byId)) {
          return full;
        }
        const target = pickFallbackNpmScript(scriptName, availableScripts);
        if (!target || target === scriptName) return full;
        replacements.push({ from: scriptName, to: target });
        return `${sep}${prefix}${target}`;
      });
    })
    .join("");

  const cleaned = replacements.length ? dedupeAndChainCommands(rewritten) : command;
  return { command: cleaned, replacements };
}

/**
 * Detects heavy SSR frameworks (Next.js / Nuxt / SvelteKit / Remix) whose `dev` server
 * compiles routes on-demand (~25-35s per route), so GILIRAN gates need smaller batches
 * (`fullEvery: 1`) and non-duplicate task verifications to stay well under 3-minute IDE MCP RPC timeouts.
 */
export function isHeavySsrProject(prd?: PrdDoc | null, tasks?: TaskItem[] | null): boolean {
  const stack = (prd?.tech_stack || []).map((s) => `${s.layer} ${s.decision}`).join(" ");
  const tree = (prd?.folder_tree || []).map((f) => f.path).join(" ");
  const files = (tasks || [])
    .slice(0, 6)
    .flatMap((t) => [...(t.files_or_areas || []), t.behavior?.server?.cmd || ""])
    .join(" ");
  return /\b(next\.?js|next\.config|nuxt|sveltekit|remix)\b/i.test(`${stack} ${tree} ${files}`);
}

/**
 * Prepares a PlanBundle to be 100% compliant with `worker.mjs audit_plan`:
 * 1) Ensures `T-001` is a valid scaffold task when connecting to a fresh/empty project.
 * 2) Ensures every UI task (`isUiTask(t) && t.ui !== false`) has a valid `behavior` (`url`, `server`, `viewport`, `checks`).
 * 3) Removes vacuous verification tails (`|| true`, `; echo ok`).
 * 4) Reconciles hallucinated/missing `npm run <script>` names against real `package.json` scripts (or standard baseline scripts).
 */
export function ensureWorkerReadyPlan(
  bundle: PlanBundle,
  opts?: {
    starterId?: string;
    hasExistingProject?: boolean;
    packageScripts?: string[] | Record<string, string> | null;
  }
): { bundle: PlanBundle; autoFixes: string[] } {
  const next: PlanBundle = structuredClone(bundle);
  const autoFixes: string[] = [];
  const tasks = next.tasks?.tasks;
  if (!tasks || !tasks.length) return { bundle: next, autoFixes };

  const runtime = inferProjectRuntime(next.prd);
  const hasProject = Boolean(opts?.hasExistingProject);

  // 1. Prepend a clean T-001 Scaffold task whenever folder has no base project files yet and T-001 is not scaffold.
  // Note: worker.mjs auditPlan checks actual base files on disk (package.json, index.html, src/, etc.),
  // NOT starterId metadata — so even when a starter blueprint is selected in the planner, an empty folder still needs T-001 scaffold!
  const first = tasks[0];
  if (!hasProject && first && !isScaffoldTask(first)) {
    const idMap = new Map<string, string>();
    tasks.forEach((t, idx) => {
      idMap.set(t.id.toUpperCase(), `T-${String(idx + 2).padStart(3, "0")}`);
    });

    const cleanStarterAssumption = (text: string): string =>
      text
        .replace(ASSUMES_EXISTING_STARTER_RE, "di atas scaffold proyek dari T-001")
        .trim();

    const shifted: TaskItem[] = tasks.map((t, idx) => {
      const newId = `T-${String(idx + 2).padStart(3, "0")}`;
      const mappedDeps = (t.depends_on || []).map((d) => idMap.get(d.toUpperCase()) || d);
      if (idx === 0 && !mappedDeps.includes("T-001")) {
        mappedDeps.unshift("T-001");
      }
      return {
        ...t,
        id: newId,
        description: cleanStarterAssumption(t.description || ""),
        agent_prompt: cleanStarterAssumption(t.agent_prompt || ""),
        depends_on: [...new Set(mappedDeps)]
      };
    });

    const stackSummary = (next.prd?.tech_stack || [])
      .map((s) => `${s.layer}: ${s.decision}`)
      .slice(0, 4)
      .join(", ");
    const firstFeature = next.prd?.features?.[0]?.name || first.feature || "Fondasi Proyek";
    const firstMilestone = next.roadmap?.milestones?.[0]?.id || first.milestone_ref || "M-001";
    const firstReq =
      next.prd?.requirements?.find((r) => r.scope === "mvp")?.id ||
      first.requirement_refs?.[0] ||
      "R-001";

    const scaffoldTask: TaskItem = {
      id: "T-001",
      title: `Inisialisasi scaffold proyek ${runtime.stackLabel} dan konfigurasi build`,
      feature: firstFeature,
      milestone_ref: firstMilestone,
      requirement_refs: [firstReq],
      status: "belum mulai",
      priority: "utama",
      layer: "scaffold",
      description: `Folder proyek masih kosong (belum ada starter di disk). Siapkan struktur dasar proyek dari nol (${stackSummary || runtime.stackLabel}): package.json dengan skrip dev, build, dan test, .gitignore, konfigurasi TypeScript/bundler, serta entry point minimal lalu jalankan npm install agar build awal hijau.`,
      files_or_areas: [...runtime.scaffoldFiles],
      acceptance_criteria: [
        "File package.json tersedia lengkap dengan skrip dev, build, dan test serta dependensi inti sudah terpasang lewat npm install.",
        "File .gitignore mengabaikan node_modules/, dist/, dan folder build sementara.",
        "Perintah npm run build berhasil dengan exit code 0."
      ],
      verification: "npm run build",
      agent_prompt: `Folder proyek ini MASIH KOSONG (tidak ada starter di disk — WAJIB bangun dari nol, jangan memanggil mark_blocked karena folder kosong). Inisialisasi kerangka dasar proyek (${stackSummary || runtime.stackLabel}): buat package.json (lengkapi skrip dev, build, dan test), .gitignore, konfigurasi TypeScript/bundler, dan entry point minimal tanpa menulis fitur bisnis terlebih dahulu. Jalankan npm install lalu pastikan npm run build lulus.`,
      depends_on: [],
      size: "S",
      agent_hint: "Dilarang menyetel ignoreBuildErrors: true. Jaga scaffold tetap minimal dan bersih sesuai tech_stack PRD agar T-002 dan seterusnya langsung fokus membangun fitur."
    };

    next.tasks = { tasks: [scaffoldTask, ...shifted] };
    autoFixes.push("Menambahkan T-001 scaffold dasar proyek (package.json, .gitignore, konfigurasi build)");
  }

  // 2. Sanitize verification tails & ensure every UI task has valid worker `behavior`
  let behaviorFixedCount = 0;
  for (const t of next.tasks!.tasks) {
    if (t.verification) {
      const cleanedVer = sanitizeVerificationTail(t.verification);
      if (cleanedVer && cleanedVer !== t.verification) {
        t.verification = cleanedVer;
        autoFixes.push(`${t.id}: menghapus akhiran verification yang selalu exit 0`);
      }
    }

    if (t.behavior) {
      t.behavior = normalizeRawBehavior(t.behavior);
    }

    if (isUiTask(t) && t.ui !== false) {
      const problems = validateTaskBehavior(t);
      const missingLocalServer =
        t.behavior &&
        /localhost:|127\.0\.0\.1:/.test(t.behavior.url || "") &&
        !(t.behavior.server && t.behavior.server.cmd);

      if (problems.length > 0 || missingLocalServer) {
        t.behavior = synthesizeBehaviorForUiTask(t, next.prd);
        behaviorFixedCount++;
      }
    }
  }

  if (behaviorFixedCount > 0) {
    autoFixes.push(`Melengkapi spesifikasi browser behavior (url, server, checks) untuk ${behaviorFixedCount} task UI`);
  }

  // 3. Reconcile missing/hallucinated `npm run <script>` against disk package.json scripts (or standard scripts)
  const finalTasks = next.tasks!.tasks;
  const byId = new Map(finalTasks.map((t) => [t.id, t]));
  const availableScripts = Array.isArray(opts?.packageScripts)
    ? opts!.packageScripts.filter(Boolean)
    : opts?.packageScripts && typeof opts.packageScripts === "object"
      ? Object.keys(opts.packageScripts)
      : [...STANDARD_NPM_SCRIPTS];

  if (availableScripts.length > 0) {
    for (const t of finalTasks) {
      if (t.verification) {
        const res = reconcileCommandNpmScripts(t.verification, t, byId, availableScripts);
        if (res.replacements.length > 0) {
          t.verification = res.command;
          const desc = res.replacements.map((r) => `${r.from} -> ${r.to}`).join(", ");
          autoFixes.push(`${t.id}: menyesuaikan skrip npm tidak ditemukan (${desc})`);
        }
      }
      if (t.behavior?.server?.cmd) {
        const res = reconcileCommandNpmScripts(t.behavior.server.cmd, t, byId, availableScripts);
        if (res.replacements.length > 0) {
          t.behavior.server.cmd = res.command;
          const desc = res.replacements.map((r) => `${r.from} -> ${r.to}`).join(", ");
          autoFixes.push(`${t.id}: menyesuaikan skrip server behavior (${desc})`);
        }
      }
    }
  }

  // 4. Anti-3m-MCP-timeout optimization: avoid duplicating `npm run build` on non-scaffold UI tasks
  // that already trigger Hard Gate `build` + browser behavior server during GILIRAN.
  const canUseNpmTest = availableScripts.includes("test");
  let dedupBuildCount = 0;
  if (canUseNpmTest) {
    finalTasks.forEach((t, idx) => {
      if (idx === 0 || isScaffoldTask(t)) return;
      const ver = String(t.verification || "").trim();
      if (/^npm\s+run\s+build$/i.test(ver) && t.behavior) {
        t.verification = "npm test";
        dedupBuildCount++;
      }
    });
  }
  if (dedupBuildCount > 0) {
    autoFixes.push(
      `Mengoptimalkan ${dedupBuildCount} task UI dari verifikasi dobel 'npm run build' ke 'npm test' agar GILIRAN bebas timeout MCP 3 menit`
    );
  }

  return { bundle: next, autoFixes };
}
