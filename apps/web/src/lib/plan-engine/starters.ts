import type { DomainPackId, StarterBlueprintId, StorageMode } from "./schema.ts";

export interface StarterBlueprint {
  id: Exclude<StarterBlueprintId, "">;
  name: string;
  badge: string;
  recommendedDomains: DomainPackId[];
  storageMode: StorageMode;
  summary: string;
  stackTags: string[];
  existingFiles: string[];
  forbiddenSubstitutions: RegExp[];
  lockPromptLines: string[];
  installPrompt: string;
}

export const STARTER_BLUEPRINTS: Record<Exclude<StarterBlueprintId, "">, StarterBlueprint> = {
  "nextjs-fullstack": {
    id: "nextjs-fullstack",
    name: "Starter Next.js Full-Stack",
    badge: "Gratis · Terpasang di PlanForge",
    recommendedDomains: ["web-fullstack", "pos-fnb"],
    storageMode: "database",
    summary: "Next.js 15 App Router, React 19, PostgreSQL, sesi auth cookie, Docker Compose, dan test bawaan.",
    stackTags: ["Next.js 15", "React 19", "PostgreSQL", "Auth Cookie", "Docker"],
    existingFiles: ["package.json", "app/layout.js", "app/page.js", "lib/db.js", "lib/cookie.js", "db/schema.sql", "docker-compose.yml"],
    forbiddenSubstitutions: [/\b(sqlite|mysql|mariadb|mongodb|fastapi|django|flask|laravel|vue|svelte|angular|expo)\b/i],
    lockPromptLines: [
      "STARTER TERKUNCI: Starter Next.js Full-Stack (Next.js 15 App Router, React 19, PostgreSQL, auth cookie, Docker).",
      "Stack ini bersifat TETAP; jangan mengganti framework/database ke SQLite, MongoDB, Vite, atau stack lain.",
      "Fondasi auth, koneksi PostgreSQL (`lib/db.js`), dan Docker sudah tersedia di starter — task pertama langsung membangun DELTA fitur & migrasi tabel proyek (jangan buat task 'setup Next.js dari nol' atau 'buat Docker')."
    ],
    installPrompt:
      "Siapkan fondasi starter Next.js Full-Stack dari folder starter/ yang diekspor PlanForge, jalankan npm install, cek docker-compose.yml untuk PostgreSQL, lalu jalankan plan_status melalui MCP PlanForge sebelum mengerjakan T-001."
  },
  "monorepo-fnb": {
    id: "monorepo-fnb",
    name: "Starter Monorepo (2 Frontend + API)",
    badge: "Arsitektur FnB / Multi-App",
    recommendedDomains: ["pos-fnb", "web-fullstack"],
    storageMode: "hybrid",
    summary: "Monorepo pnpm/npm workspace dengan 2 aplikasi frontend terpisah (Customer/QR + Admin/Kasir), 1 API Node.js modular, Drizzle ORM, dan PostgreSQL.",
    stackTags: ["Monorepo", "2 Frontend", "Node.js API", "Drizzle ORM", "PostgreSQL"],
    existingFiles: ["package.json", "apps/customer/", "apps/admin/", "apps/api/", "packages/shared/"],
    forbiddenSubstitutions: [/\b(laravel|django|flask|rails|mongodb)\b/i],
    lockPromptLines: [
      "STARTER TERKUNCI: Starter Monorepo (apps/customer untuk pengguna publik ringan, apps/admin untuk kasir/staff, apps/api Node.js modular + Drizzle ORM + PostgreSQL, packages/shared untuk tipe & validasi bersama).",
      "Stack ini bersifat TETAP; pisahkan rute/komponen customer dan admin ke masing-masing app di dalam monorepo.",
      "Folder proyek dimulai KOSONG (tidak ada file starter fisik di disk): WAJIB jadikan T-001 sebagai task scaffold penuh dari nol (package.json, workspace config, .gitignore) dan DILARANG menulis 'berbasis starter yang sudah ada'."
    ],
    installPrompt:
      "Inisialisasi struktur monorepo (apps/customer, apps/admin, apps/api, packages/shared) sesuai Folder Blueprint di .planforge/plan.json, pasang dependensi workspace, lalu verifikasi lewat plan_status."
  },
  "mobile-expo": {
    id: "mobile-expo",
    name: "Starter Mobile Expo + API",
    badge: "iOS & Android",
    recommendedDomains: ["mobile-app"],
    storageMode: "hybrid",
    summary: "Expo (React Native) + Expo Router + Express/Hono TypeScript API + Drizzle ORM + SQLite/PostgreSQL + Better Auth.",
    stackTags: ["Expo RN", "TypeScript", "Express/Hono", "Drizzle ORM", "Better Auth"],
    existingFiles: ["apps/mobile/package.json", "apps/api/package.json", "apps/api/src/db/schema.ts"],
    forbiddenSubstitutions: [/\b(flutter|kotlin|swiftui|laravel|django)\b/i],
    lockPromptLines: [
      "STARTER TERKUNCI: Starter Mobile Expo (Expo React Native + Expo Router di apps/mobile, Express/Hono + Drizzle ORM + Better Auth di apps/api).",
      "Stack ini bersifat TETAP; seluruh ID relasi memakai TEXT/UUID yang konsisten dengan Better Auth.",
      "Folder proyek dimulai KOSONG (tidak ada file starter fisik di disk): WAJIB jadikan T-001 sebagai task scaffold penuh dari nol (package.json, konfigurasi Expo & API, .gitignore) dan DILARANG menulis 'berbasis starter yang sudah ada'."
    ],
    installPrompt:
      "Inisialisasi workspace apps/mobile (Expo TypeScript) dan apps/api (Express/Drizzle) sesuai Folder Blueprint PlanForge, lalu cek plan_status sebelum mulai T-001."
  },
  "tanstack-start": {
    id: "tanstack-start",
    name: "Starter TanStack Start Full-Stack",
    badge: "Type-Safe Full-Stack",
    recommendedDomains: ["web-fullstack", "ai-cli-api"],
    storageMode: "database",
    summary: "TanStack Start + React 19 + TanStack Router/Query + Tailwind CSS + Drizzle ORM + PostgreSQL.",
    stackTags: ["TanStack Start", "React 19", "Drizzle ORM", "PostgreSQL", "Tailwind"],
    existingFiles: ["package.json", "src/routes/", "src/db/schema.ts"],
    forbiddenSubstitutions: [/\b(next\.js|nuxt|laravel|django|mongodb)\b/i],
    lockPromptLines: [
      "STARTER TERKUNCI: Starter TanStack Start (TanStack Router, Server Functions, Drizzle ORM, PostgreSQL, Tailwind CSS).",
      "Stack ini bersifat TETAP; manfaatkan server functions / API routes TanStack Start secara konsisten.",
      "Folder proyek dimulai KOSONG (tidak ada file starter fisik di disk): WAJIB jadikan T-001 sebagai task scaffold penuh dari nol (package.json, tsconfig.json, .gitignore, konfigurasi build) dan DILARANG menulis 'berbasis starter yang sudah ada'."
    ],
    installPrompt:
      "Inisialisasi proyek TanStack Start + Drizzle + Tailwind sesuai Folder Blueprint PlanForge, lalu jalankan plan_status sebelum mengerjakan T-001."
  },
  "static-3d-web": {
    id: "static-3d-web",
    name: "Starter Static Web / 3D Canvas",
    badge: "Zero-Backend · Cepat",
    recommendedDomains: ["game-3d", "landing-static"],
    storageMode: "local_storage",
    summary: "Vite + TypeScript + Three.js/Canvas + Tailwind CSS + LocalStorage/IndexedDB tanpa server backend.",
    stackTags: ["Vite", "TypeScript", "Three.js / Canvas", "LocalStorage", "Zero-Backend"],
    existingFiles: ["package.json", "index.html", "src/main.ts", "src/styles.css"],
    forbiddenSubstitutions: [/\b(postgresql|postgres|mysql|prisma|drizzle|express|fastapi|django|laravel|better\s?auth)\b/i],
    lockPromptLines: [
      "STARTER TERKUNCI: Starter Static Web / 3D Canvas (Vite + TypeScript + Three.js/Canvas + LocalStorage). TANPA backend dan TANPA database server.",
      "WAJIB set storage_mode='local_storage', kosongkan data_schema dan api_contracts, dan simpan seluruh state di local_storage_schema.",
      "Folder proyek dimulai KOSONG (tidak ada file starter fisik di disk): WAJIB jadikan T-001 sebagai task scaffold penuh dari nol (package.json dengan skrip dev/build/test, vite.config.ts, tsconfig.json, index.html, .gitignore) dan DILARANG menulis 'berbasis starter yang sudah ada'."
    ],
    installPrompt:
      "Inisialisasi proyek Vite + TypeScript (static client-only, tanpa backend) sesuai Folder Blueprint PlanForge, lalu cek plan_status sebelum mengerjakan T-001."
  }
};

export function getStarterBlueprint(id?: string | null): StarterBlueprint | null {
  if (!id) return null;
  return (STARTER_BLUEPRINTS as Record<string, StarterBlueprint>)[id] || null;
}

export function listStarterBlueprints(): StarterBlueprint[] {
  return Object.values(STARTER_BLUEPRINTS);
}
