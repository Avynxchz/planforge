import type { DomainPackId, DomainSelection, StorageMode } from "./schema.ts";

export interface DomainPack {
  id: DomainPackId;
  label: string;
  shortLabel: string;
  tagline: string;
  defaultStorageMode: StorageMode;
  defaultStackSummary: string;
  keywords: RegExp[];
  prdGuidance: string[];
  taskGuidance: string[];
}

export const DOMAIN_PACKS: Record<DomainPackId, DomainPack> = {
  "web-fullstack": {
    id: "web-fullstack",
    label: "Web Full-Stack & SaaS",
    shortLabel: "Full-Stack Web",
    tagline: "SaaS, dashboard, booking, e-commerce, marketplace, portal multi-role.",
    defaultStorageMode: "database",
    defaultStackSummary: "Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, Drizzle ORM, PostgreSQL/SQLite, Auth",
    keywords: [
      /\b(saas|dashboard|booking|reservasi|rental|sewa|lapangan|padel|hotel|e-?commerce|toko online|marketplace|crm|lms|portal|admin panel|subscription|langganan|invoice|web\s?app)\b/i
    ],
    prdGuidance: [
      "Wajib isi data_schema lengkap dengan kolom, tipe data (UUID/TEXT/INTEGER/NUMERIC/TIMESTAMP/JSONB), PK/FK, dan relasi antar tabel. Jangan hanya menulis nama tabel tanpa kolom.",
      "Wajib isi api_contracts untuk setiap operasi CRUD & alur inti (method, path, level auth public/user/admin, contoh request & response).",
      "Untuk fitur penjadwalan/booking atau stok, pastikan tabel jadwal/slot/mutasi stok ada eksplisit dan hindari double-booking dengan unique constraint atau transaksi atomik.",
      "Pastikan folder_tree memisahkan halaman App Router, komponen UI, skema DB, dan route handler API secara jelas."
    ],
    taskGuidance: [
      "Gunakan urutan Contract-First Vertical Slice: kunci skema data, constraint anti-bentrok, dan kontrak tipe/API dulu, lalu bangun irisan fitur end-to-end lengkap dengan 5 kondisi UI (Loading, Empty, Populated, Error, Offline/Guard) dan pengujian otomatis.",
      "Pisahkan role/permission (mis. Customer vs Admin) secara tegas pada route API dan tampilan UI."
    ]
  },
  "pos-fnb": {
    id: "pos-fnb",
    label: "POS, FnB & Offline-First",
    shortLabel: "POS / FnB",
    tagline: "Kasir warung, restoran QR menu, stok harian, rekap penjualan, offline-first.",
    defaultStorageMode: "hybrid",
    defaultStackSummary: "Next.js / PWA Offline-First (IndexedDB/LocalStorage + Sync) atau Monorepo 2 Frontend (QR Menu + Kasir) + Node.js API + PostgreSQL",
    keywords: [
      /\b(pos|kasir|warung|fnb|f&b|restoran|cafe|kafe|kedai|qr\s?menu|pesan\s?meja|dapur|kitchen|struk|receipt|inventori|inventory|stok\s?barang|rekap\s?harian|offline[-\s]?first)\b/i
    ],
    prdGuidance: [
      "Untuk baris transaksi/order_items, WAJIB simpan kolom snapshot (mis. product_name_snapshot, unit_price_snapshot) agar riwayat penjualan tetap utuh meskipun harga atau nama menu berubah di masa depan.",
      "Jika sistem punya 2 jenis pengguna kontras (mis. Pelanggan QR Menu mobile vs Kasir/Dapur), pertimbangkan pemisahan antarmuka agar halaman pelanggan tetap ringan (< 1.5 detik di 4G).",
      "Jika user meminta offline-first atau tanpa backend, set storage_mode='local_storage' (isi local_storage_schema dengan payload JSON konkret dan kosongkan api_contracts); jika pakai backend + cache lokal, set storage_mode='hybrid' dan sertakan idempotency key saat kirim pesanan.",
      "Sertakan detail alur cetak/ekspor rekap harian dan pencegahan double-submit tombol Bayar/Pesan."
    ],
    taskGuidance: [
      "Prioritaskan kecepatan input kasir (tap-to-add, tombol besar mobile-friendly, kalkulasi subtotal instan).",
      "Sertakan verifikasi untuk idempotency pesanan dan perhitungan subtotal/kembalian yang akurat tanpa floating-point bug."
    ]
  },
  "mobile-app": {
    id: "mobile-app",
    label: "Mobile App (Expo / RN / Flutter)",
    shortLabel: "Mobile App",
    tagline: "Aplikasi iOS/Android: absensi GPS/kamera, kurir, habit tracker, sosial.",
    defaultStorageMode: "hybrid",
    defaultStackSummary: "Expo (React Native) + TypeScript + Expo Router + Express/Hono API + Drizzle ORM + SQLite/PostgreSQL",
    keywords: [
      /\b(mobile\s?app|android|ios|react\s?native|expo|flutter|absen|absensi|presensi|gps|geofenc|selfie|kamera\s+hp|kamera\s+selfie|expo[-\s]?camera|akses\s+kamera\s+ponsel|push\s?notif|apk|play\s?store)\b/i
    ],
    prdGuidance: [
      "Wajib jelaskan izin perangkat (kamera, lokasi GPS, notifikasi, penyimpanan lokal) serta fallback UX ketika izin ditolak atau sinyal lemah.",
      "Isi data_schema dengan tipe ID yang konsisten antara Auth dan tabel relasi (mis. semuanya TEXT/UUID jika memakai Better Auth/JWT). Jangan lupa tabel pendukung seperti work_schedules/shifts untuk sistem absensi.",
      "Isi local_storage_schema untuk antrean offline (offline queue) / cache sesi di perangkat, dan api_contracts untuk endpoint sinkronisasi backend."
    ],
    taskGuidance: [
      "Gunakan urutan Contract-First Vertical Slice: kunci skema DB, offline queue lokal, dan kontrak API dulu -> bangun modul native permission/sensor (mockable di unit test) + layar navigasi 5-kondisi -> integrasi sinkronisasi & build EAS/test.",
      "Jangan menuliskan perintah verifikasi browser desktop untuk fitur native kamera/GPS; gunakan unit/API test atau test komponen yang bisa dijalankan di terminal."
    ]
  },
  "game-3d": {
    id: "game-3d",
    label: "3D Web, Interactive Canvas & Game",
    shortLabel: "3D / Game",
    tagline: "Game browser Three.js/WebGL, simulasi 3D, visualisasi interaktif, canvas.",
    defaultStorageMode: "local_storage",
    defaultStackSummary: "Vite + TypeScript + Three.js (atau HTML5 Canvas / WebGL) + LocalStorage/IndexedDB (tanpa backend kecuali multiplayer)",
    keywords: [
      /\b(game|permainan|3d|three\.?js|webgl|canvas|shader|antariksa|roket|pesawat|rpg|puzzle|arcade|simulasi\s?3d|fps|platformer|pixel\s?art|phaser)\b/i
    ],
    prdGuidance: [
      "Kecuali user secara eksplisit meminta multiplayer/leaderboard server, set storage_mode='local_storage', KOSONGKAN data_schema dan api_contracts, lalu isi local_storage_schema dengan struktur JSON konkret (mis. gameState, playerSettings, highScores).",
      "Fokus arsitektur pada Game Loop (requestAnimationFrame + delta time), Scene/Camera/Lighting, Input Controls (keyboard/touch), HUD overlay, Audio, dan target performa (60 FPS, draw calls terkendali, waktu muat awal < 5 detik).",
      "JANGAN membuat fitur login, admin panel, atau backend database yang tidak diminta user."
    ],
    taskGuidance: [
      "Urutkan task: setup viewport & scene 3D/canvas dasar -> kontrol player & kamera -> entitas dunia/rintangan + collision -> HUD & feedback audio -> penyimpanan localStorage & optimasi performa/mobile controls.",
      "DILARANG membuat task 'skema database' atau 'endpoint API' apabila storage_mode='local_storage' atau 'stateless'."
    ]
  },
  "ai-cli-api": {
    id: "ai-cli-api",
    label: "AI Agent, Automation, CLI & API",
    shortLabel: "AI / CLI / API",
    tagline: "CLI tool, bot automation, webhook worker, REST/GraphQL service, AI pipeline.",
    defaultStorageMode: "database",
    defaultStackSummary: "Node.js 22+ / TypeScript (atau Python 3.12 + FastAPI) + Zod/Pydantic + SQLite/PostgreSQL + Vitest/Pytest",
    keywords: [
      /\b(cli|command\s?line|terminal|bot|telegram|whatsapp\s?bot|discord\s?bot|scraper|automation|otomatisasi|webhook|cron|api\s?service|microservice|mcp|agent|rag|llm\s?pipeline|sdk)\b/i
    ],
    prdGuidance: [
      "Wajib jabarkan kontrak I/O secara presisi: argumen CLI / flags / exit codes, atau api_contracts (endpoint, auth, rate limit, error code standar, retry/idempotency).",
      "Jelaskan alur pemrosesan pipeline (input -> validasi -> eksekusi -> penyimpanan/output -> error handling & logging).",
      "Jika tool murni CLI tanpa database, set storage_mode='stateless' atau 'local_storage' (file config lokal)."
    ],
    taskGuidance: [
      "Prioritaskan kontrak skema & core engine deterministik dulu dengan unit test solid, baru lapisan transport (CLI args / HTTP route / bot webhook), lalu error handling & dokumentasi penggunaan.",
      "Setiap task wajib punya perintah test otomatis yang memverifikasi input valid sekaligus edge case error."
    ]
  },
  "landing-static": {
    id: "landing-static",
    label: "Landing Page, Portfolio & Web Statis",
    shortLabel: "Landing / Static",
    tagline: "Company profile, portfolio interaktif, product launch page, blog statis.",
    defaultStorageMode: "stateless",
    defaultStackSummary: "Next.js Static / Astro / Vite + Tailwind CSS + Framer Motion (tanpa database kecuali form kontak/CMS)",
    keywords: [
      /\b(landing\s?page|portfolio|portofolio|company\s?profile|profil\s?perusahaan|profil\s?bisnis|undangan\s?digital|microsite|showcase|blog\s?statis|website\s?statis)\b/i
    ],
    prdGuidance: [
      "Set storage_mode='stateless' kecuali user secara eksplisit meminta CMS admin atau form yang tersimpan ke database. Kosongkan data_schema dan api_contracts bila statis.",
      "Fokus pada struktur section halaman (Hero, Value Prop, Social Proof, Pricing/Showcase, CTA), tipografi, responsivitas mobile-desktop, SEO metadata/OpenGraph, dan target Core Web Vitals (LCP < 2.5s, CLS < 0.1)."
    ],
    taskGuidance: [
      "Urutkan task: design tokens & layout shell -> section Hero & navigasi -> section konten utama & interaksi -> form/CTA & SEO metadata -> audit responsif & performa build."
    ]
  }
};

export function detectDomainPack(idea: string, constraints = "", explicit?: DomainSelection): DomainPackId {
  if (explicit && explicit !== "auto" && Object.prototype.hasOwnProperty.call(DOMAIN_PACKS, explicit)) {
    return explicit;
  }
  const text = `${idea || ""} ${constraints || ""}`.toLowerCase();
  const order: DomainPackId[] = [
    "game-3d",
    "pos-fnb",
    "mobile-app",
    "ai-cli-api",
    "landing-static",
    "web-fullstack"
  ];
  let best: DomainPackId = "web-fullstack";
  let bestScore = 0;

  for (const id of order) {
    const pack = DOMAIN_PACKS[id];
    let score = 0;
    for (const pattern of pack.keywords) {
      const globalRe = new RegExp(pattern.source, "gi");
      const matches = text.match(globalRe);
      if (matches) score += matches.length;
    }
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

export function getDomainPack(id: DomainPackId): DomainPack {
  return DOMAIN_PACKS[id] || DOMAIN_PACKS["web-fullstack"];
}
