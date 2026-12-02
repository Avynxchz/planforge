import { detectDomainPack, getDomainPack } from "./domains.ts";
import type { DomainPackId, PlanBundle } from "./schema.ts";

export interface DesignReferenceCategory {
  category: string;
  sites: Array<{ name: string; url: string; focus: string }>;
}

/**
 * Curated design inspiration directory distilled from user-provided design libraries.
 * All URLs are direct clean domains (no social redirect wrappers) and explicitly optional:
 * agents skip any blocked/login-gated site and rely on the self-contained rules in DESIGN.md.
 */
export const CURATED_DESIGN_REFERENCES: readonly DesignReferenceCategory[] = [
  {
    category: "Web, Landing & SaaS",
    sites: [
      { name: "Curated Design", url: "https://curated.design", focus: "editorial web layouts" },
      { name: "Landing Love", url: "https://landing.love", focus: "high-craft landing pages" },
      { name: "SaaSpo", url: "https://saaspo.com", focus: "SaaS product websites" },
      { name: "Land-book", url: "https://land-book.com", focus: "clean web hierarchy" },
      { name: "Landdding", url: "https://landdding.com", focus: "modern landing sections" },
      { name: "Recent Design", url: "https://recent.design", focus: "fresh web design trends" }
    ]
  },
  {
    category: "Hero, Navbar, CTA & Components",
    sites: [
      { name: "Navbar Gallery", url: "https://navbar.gallery", focus: "navigation bar patterns" },
      { name: "Header Design", url: "https://header.design", focus: "hero layout & typography" },
      { name: "CTA Gallery", url: "https://cta.gallery", focus: "focused conversion sections" },
      { name: "Component Gallery", url: "https://component.gallery", focus: "design system anatomy" },
      { name: "Uberdesigner", url: "https://uberdesigner.ai", focus: "tactile dark/light product UI" },
      { name: "HorizonX", url: "https://horizonx.so", focus: "modern interactive web craft" },
      { name: "Bencho", url: "https://bencho.dev", focus: "React micro-interactions" },
      { name: "Cue Design", url: "https://cuedesign.space", focus: "awwwards-tier sections" },
      { name: "Arc UI", url: "https://uiarc.dev", focus: "clean modern UI components" },
      { name: "Grainient", url: "https://grainient.supply", focus: "subtle surface textures" }
    ]
  },
  {
    category: "Motion, Typography, Brand & Icons",
    sites: [
      { name: "App Motion", url: "https://appmotion.design", focus: "purposeful UI transitions" },
      { name: "Font In Logo", url: "https://fontinlogo.com", focus: "brand typography pairings" },
      { name: "Rebrand Gallery", url: "https://rebrand.gallery", focus: "visual identity systems" },
      { name: "Hugeicons", url: "https://hugeicons.com", focus: "consistent stroke icon geometry" }
    ]
  }
];

/**
 * Ponytail Minimal-Code & Token-Efficiency Ruleset (inspired by DietrichGebert/ponytail).
 * Makes the coding agent think like the laziest senior engineer: write only what is strictly
 * necessary, reuse before inventing, prefer native platform capabilities, and forbid unused deps.
 */
export const PONYTAIL_MINIMAL_CODE_RULES: readonly string[] = [
  "1. YAGNI dulu: tanya apakah kode/abstraksi/file baru ini benar-benar diperlukan oleh acceptance criteria task saat ini. Jika tidak, JANGAN tulis.",
  "2. Reuse codebase: cek utilitas, tipe, dan komponen yang sudah ada di repo sebelum membuat helper baru.",
  "3. Native platform & stdlib dulu: manfaatkan HTML/CSS/Browser API standar (`<dialog>`, `<details>`, CSS Grid/Flex, Canvas 2D, Intl, URL, Web Crypto) sebelum menarik library pihak ketiga.",
  "4. Zero unused dependencies: DILARANG menambah paket ke `package.json` (seperti `three`, `framer-motion`, state/icon lib) jika tidak benar-benar di-`import` dan dipakai di `src/`. Hapus paket menganggur sebelum commit.",
  "5. Diff minimal & tajam: tulis kode sesingkat dan sejelas mungkin tanpa komentar basa-basi, wrapper satu-baris, atau boilerplate spekulatif — tetap jaga validasi, error handling, dan keamanan."
];

/**
 * Compact Anti-Slop & Visual Craft Guardrails (distilled without conflict from
 * VoltAgent/awesome-design-md, anthropics/frontend-design, vercel/web-design-guidelines,
 * heydamir/unslop, miqdadbadjuber/anti-slop, leonxlnx/taste-skill, nutlope/hallmark,
 * impeccable.style, and uizze.com).
 */
export const ANTI_SLOP_CRAFT_RULES: readonly string[] = [
  "Hero CTA Hierarchy: maksimal 2 tombol aksi utama di Hero (1 primer solid + 1 sekunder outline/ghost). Dilarang menumpuk 3-4 tombol CTA redundan.",
  "Zero Orphan Wrap: kelompok filter pill, tab bar, dan nav item WAJIB muat rapi dalam 1 baris di desktop (1280px-1440px) — dilarang ada 1 tombol jatuh sendirian ke baris kedua.",
  "High-Contrast Assets & Surfaces: logo mitra, ikon SVG, dan badge WAJIB kontras >= 4.5:1 terhadap kartu (dilarang kotak SVG gelap menyatu dengan background kartu seperti skeleton loading).",
  "Anti-Slop Visual Hygiene: dilarang gradien neon ungu-biru generik, kartu transparan neon dengan teks berwarna pucat, bullet emoji berulang, dan angka/testimoni palsu (beri label eksplisit `Data contoh` jika memakai placeholder).",
  "Dual-Theme & Responsive Parity: jika ada toggle mode Terang/Gelap, keduanya WAJIB memiliki kontras tajam dan diuji screenshot nyata pada 320px/390px, 768px, dan 1440px tanpa horizontal overflow.",
  "60 FPS GPU-Only Motion: animasikan HANYA `transform` dan `opacity`; hormati `prefers-reduced-motion`; hindari `backdrop-filter: blur()` berat di atas area scroll besar."
];

interface DomainDesignProfile {
  aesthetic: string;
  typography: string;
  palette: string;
  layoutRhythm: string;
}

const DOMAIN_DESIGN_PROFILES: Record<DomainPackId, DomainDesignProfile> = {
  "landing-static": {
    aesthetic: "Editorial high-contrast showcase — tajam, lapang, fokus konversi tanpa hiasan murahan.",
    typography: "Display geometric sans tegas (tracking ketat -0.03em) + body sans bersih + mono untuk metrik/tag.",
    palette: "Permukaan solid berhierarki (canvas -> surface -> elevated) + 1 warna aksen primer yang disiplin.",
    layoutRhythm: "Max-width 1200px, whitespace lega antar seksi, Hero maks 2 CTA, bar filter 1 baris utuh di desktop."
  },
  "web-fullstack": {
    aesthetic: "Precision product workspace (gaya Linear / Vercel / Stripe) — border 1px hairline, padat informasi tapi tenang.",
    typography: "Sans modern berkejelasan tinggi + tabular-nums (`font-variant-numeric: tabular-nums`) pada angka, tabel, & harga.",
    palette: "Neutral monochrome untuk teks & permukaan, warna semantik solid hanya untuk status nyata (sukses/peringatan/error).",
    layoutRhythm: "Hierarki sidebar/header stabil, empty/loading/error state jelas, form aksesibel dengan validasi inline."
  },
  "pos-fnb": {
    aesthetic: "Tactile high-speed POS — kontras ekstrem, target sentuh besar (>=44px), terbaca cepat di layar HP terang.",
    typography: "Angka harga & subtotal super besar dengan `tabular-nums`, label menu singkat maksimal 2 baris.",
    palette: "Permukaan bersih kontras tinggi + tombol aksi bayar/simpan solid yang mustahil salah ketuk.",
    layoutRhythm: "Satu tangan di mobile (bottom sticky cart bar), 2 kolom katalog + struk di tablet/desktop."
  },
  "game-3d": {
    aesthetic: "Atmospheric interactive viewport — canvas penuh fokus dengan HUD minimalis non-obstruktif.",
    typography: "Mono crisp untuk skor/FPS/koordinat + display tajam untuk judul & modal pause/start.",
    palette: "Kontras HUD tinggi terhadap latar scene; fallback statis tetap rapi saat WebGL nonaktif.",
    layoutRhythm: "Canvas responsif penuh + kontrol touch/keyboard jelas + jeda otomatis saat tab tidak aktif."
  },
  "mobile-app": {
    aesthetic: "Thumb-first native clarity — ritme vertikal bersih, bottom navigation rapi, aman notch/safe-area.",
    typography: "Skala tipografi terbaca nyaman >=14px body, heading singkat tanpa pemotongan canggung.",
    palette: "Permukaan terang/gelap dengan pemisahan kartu halus dan indikator aktif yang tegas.",
    layoutRhythm: "Target sentuh >=44px, zero horizontal overflow di 360px, transisi ringan berbasis GPU."
  },
  "ai-cli-api": {
    aesthetic: "Developer-grade console clarity — struktur dokumentasi & log sebersih Stripe/Vercel Docs.",
    typography: "Monospace tajam untuk endpoint, JSON, command, dan status code + sans bersih untuk penjelasan.",
    palette: "Permukaan gelap/terang netral + badge HTTP method/status berkontras tinggi.",
    layoutRhythm: "Split explorer + inspector yang rapi, tombol copy 1-klik dengan feedback instan."
  }
};

function extractPrdDesignHints(architectureSummary?: string): string[] {
  const raw = String(architectureSummary || "").trim();
  if (!raw) return [];
  const hexes = Array.from(new Set(raw.match(/#[0-9a-fA-F]{6}\b/g) || [])).slice(0, 6);
  const hints: string[] = [];
  if (hexes.length) {
    hints.push(`Token warna dari PRD: ${hexes.join(", ")}`);
  }
  const designMatch = raw.match(/(?:design\s+direction|mood\s+visual|arah\s+desain|palet)[^.\n]{8,260}/i);
  if (designMatch) {
    hints.push(`Arahan PRD: ${designMatch[0].trim()}`);
  }
  return hints;
}

/**
 * Generates `.planforge/DESIGN.md` — a single, conflict-free, token-efficient Design Compass
 * bundled into every connected project (inspired by VoltAgent/awesome-design-md + anti-slop +
 * Vercel web-design-guidelines + Ponytail minimal-code discipline).
 */
export function buildProjectDesignMarkdown(params: {
  bundle: PlanBundle;
  domainPack?: string;
  starterId?: string;
}): string {
  const { bundle, domainPack = "auto", starterId = "" } = params;
  const projectName =
    bundle.prd?.project_name || bundle.brief?.project_name || "Proyek PlanForge";
  const oneLiner =
    bundle.prd?.one_liner || bundle.brief?.one_liner || "";
  const detectedDomain = detectDomainPack(
    `${projectName} ${oneLiner}`,
    bundle.prd?.architecture_summary || "",
    domainPack === "auto" ? "auto" : (domainPack as DomainPackId)
  );
  const domainInfo = getDomainPack(detectedDomain);
  const profile = DOMAIN_DESIGN_PROFILES[detectedDomain] || DOMAIN_DESIGN_PROFILES["web-fullstack"];
  const prdHints = extractPrdDesignHints(bundle.prd?.architecture_summary);
  const storageMode = bundle.prd?.storage_mode || domainInfo.defaultStorageMode;

  const uiStatesContract = bundle.prd?.blueprint_sop?.ui_states_contract_md?.trim() || "";
  const lines: string[] = [
    `# DESIGN.md — ${projectName}`,
    "",
    `> Kompas desain tunggal anti-slop & hemat-token untuk proyek ini (domain: \`${detectedDomain}\`, storage: \`${storageMode}\`${starterId ? `, starter: \`${starterId}\`` : ""}).`,
    "> Dibentuk tanpa bentrok dari prinsip `awesome-design-md`, `frontend-design`, `web-design-guidelines`, `unslop/anti-slop`, `impeccable`, dan `ponytail`.",
    "",
    "## 1. Arah Visual Proyek",
    `- **Estetika:** ${profile.aesthetic}`,
    `- **Tipografi:** ${profile.typography}`,
    `- **Warna & Kontras:** ${profile.palette}`,
    `- **Ritme Layout:** ${profile.layoutRhythm}`,
    ...prdHints.map((h) => `- **${h}**`),
    "",
    "## 2. Aturan Anti-Slop Wajib (Wajib Lulus Inspeksi Visual)",
    ...ANTI_SLOP_CRAFT_RULES.map((r) => `- ${r}`),
    "",
    "## 3. Standar UI/UX & Aksesibilitas (Web Design Guidelines)",
    "- Gunakan landmark semantik (`<header>`, `<nav>`, `<main>`, `<section>`, `<footer>`) serta skip-link & `:focus-visible` yang terlihat jelas.",
    "- Komponen tab/filter/dialog WAJIB mendukung keyboard (`Tab`, `Enter`, `Escape`, `ArrowLeft/Right`) dengan ARIA selaras teks visual (WCAG 2.5.3).",
    "- Target sentuh tombol & kontrol di mobile minimal `40px` tinggi, tanpa teks terpotong atau overlap.",
    "- Metadata SEO/OpenGraph wajib mendukung origin produksi lewat env (`VITE_SITE_URL` / `NEXT_PUBLIC_SITE_URL`), bukan hardcode `localhost` di build akhir.",
    "",
    "## 4. Disiplin Minimal-Code & Hemat Token (Ponytail)",
    ...PONYTAIL_MINIMAL_CODE_RULES.map((r) => `- ${r}`),
    ...(uiStatesContract
      ? ["", "## Kontrak 5 Kondisi Layar Spesifik Proyek", uiStatesContract]
      : []),
    "",
    "## 5. Checklist Inspeksi Visual saat GILIRAN (Screenshot Nyata)",
    "Sebelum memanggil `mark_done` pada `GILIRAN`, periksa tampilan nyata di `1440x900` dan `390x844` (serta mode Terang & Gelap bila tersedia):",
    "1. Tidak ada orphan wrap (1 tombol filter/tab patah sendirian ke baris ke-2 di desktop).",
    "2. Hierarki CTA Hero rapi (maksimal 2 tombol aksi utama, bukan 3-4 tombol menumpuk).",
    "3. Semua logo/ikon SVG & teks terbaca tajam pada background kartunya (bukan seperti skeleton gelap).",
    "4. Tidak ada dependensi menganggur di `package.json` yang tidak di-import di `src/`.",
    "",
    "## 6. Direktori Referensi Desain (Opsional)",
    "_Opsional: jika offline atau situs diblokir Cloudflare/login, langsung lewati — seluruh aturan wajib sudah lengkap di Bagian 1-5 di atas._"
  ];

  for (const group of CURATED_DESIGN_REFERENCES) {
    const compact = group.sites.map((s) => `[${s.name}](${s.url})`).join(" · ");
    lines.push(`- **${group.category}:** ${compact}`);
  }

  return lines.join("\n").trim() + "\n";
}
