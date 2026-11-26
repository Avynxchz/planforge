# Panduan Menjalankan & Deploy Produksi — PlanForge v2

PlanForge v2 (`apps/web/`) adalah aplikasi full-stack Next.js 15 + React 19 + Drizzle ORM (LibSQL/SQLite) yang terisolasi bersih dari PlanForge v1 (`index.html`, `worker.mjs`, `src/**`, `starter/**`).

---

## Mode 1 — Lokal / Desktop Self-Host (Direkomendasikan untuk 1-Klik MCP Connect)

Pada mode lokal (`localhost` / `127.0.0.1`), seluruh fitur penuh aktif termasuk **1-Klik Connect MCP `worker.mjs`** ke folder proyek lokal dan **Live Execution Monitor** yang membaca `.planforge/state.json`.

```bash
cd apps/web
npm install
cp .env.example .env.local
# Edit .env.local -> isi PLANFORGE_SECRET (minimal 32 karakter acak)
npm run dev
```

Buka `http://localhost:3100`. Database SQLite (`apps/web/data/planforge.db`) otomatis dibuat beserta seluruh tabelnya pada request pertama.

Untuk build & jalankan mode produksi lokal:
```bash
cd apps/web
npm run build
npm run start
```

---

## Mode 2 — Deploy Cloud Publik (VPS / Docker / Vercel + Turso)

Saat dideploy ke domain publik (HTTPS), PlanForge v2 otomatis mengaktifkan proteksi keamanan cloud:
- Endpoint `/api/connect/local` dan pembacaan filesystem lokal otomatis dikunci (`403`) sehingga user publik hanya mengunduh bundel aman lewat **Unduh Bundel `.planforge/` (.zip)** (`POST /api/connect/export`).
- Cookie sesi `pf_session` otomatis berjalan dengan `HttpOnly`, `SameSite=Lax`, dan `Secure=true`.
- Seluruh HTTP Security Headers (`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `COOP`) aktif otomatis melalui `next.config.ts`.
- Auth `/api/auth/login` dan `/api/auth/register` dilindungi sliding-window rate limiting (`429 Too Many Requests`).

### 1. Siapkan Environment Variables Produksi

```bash
# Buat secret 64-hex acak:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Setel variabel berikut di platform hosting (Vercel / Railway / Fly.io / VPS):
- `PLANFORGE_SECRET` = hasil 64-hex di atas
- `PLANFORGE_DB_URL` = `libsql://<nama-db>.turso.io` (atau `file:/data/planforge.db` pada VPS ber-volume persisten)
- `PLANFORGE_DB_AUTH_TOKEN` = token Turso (jika memakai Turso Cloud)

### 2. Deploy Cepat di VPS (Node.js 20+ / PM2 / systemd)

```bash
cd apps/web
npm ci
npm run build
PORT=3100 NODE_ENV=production npm run start
```

Pasang reverse proxy Nginx / Caddy di depan port `3100` dengan TLS HTTPS otomatis (Let's Encrypt) dan timeout proxy `300s` (agar model reasoning lambat tidak terputus di tengah jalan).

### 3. Deploy dengan Vercel
1. Hubungkan repository di Vercel dan setel **Root Directory** = `apps/web`.
2. Isi Environment Variables (`PLANFORGE_SECRET`, `PLANFORGE_DB_URL`, `PLANFORGE_DB_AUTH_TOKEN`).
3. Deploy — seluruh halaman SSR, API proxy Anti-CORS, Auth, Vault, Plan Studio v2, Chat Cascade Sync, dan `/templates` langsung aktif.

---

## Checklist Verifikasi Sebelum Go-Live

- [ ] `PLANFORGE_SECRET` unik minimal 32 karakter (bukan nilai default dev).
- [ ] HTTPS aktif (agar cookie `Secure` bekerja di browser produksi).
- [ ] `PLANFORGE_ENABLE_LOCAL_CONNECT` dibiarkan kosong di server publik.
- [ ] `npm test`, `npm run typecheck`, dan `npm run build` di `apps/web/` lulus 0 error.
- [ ] `node scripts/build.mjs` dan `node scripts/check-refactor.mjs` di root lulus **620/620 GREEN**.
