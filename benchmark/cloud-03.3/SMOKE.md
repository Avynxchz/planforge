# Smoke test SatuKeranjang, di luar pilot

23 Desember 2026, 20.11 WIB (waktu file unduhan). Pengguna melaporkan planning WebChat dan ekspor ZIP. Arsip asli `planforge-satukeranjang.zip` hanya dibaca. Ukuran 552580 byte, SHA-256 `1e48c390760c86c6986a0fad7d33cfc0a5e1923578f1ba06fdfe5c15ee8cd4e0`.

- 14 entri, CRC lolos. Ada Brief, PRD, tujuh bidang Blueprint/SOP, DESIGN, Roadmap dengan 3 milestone, 19 task, aturan Codex, kickoff, gates dan kedua berkas worker. Domain web-fullstack, starter kosong.
- Di salinan Bubblewrap baru dengan Node 24.18.0, status membaca 0/19 selesai, audit melaporkan 0 error dan 11 peringatan terkait kebutuhan browser, next memberikan T-001. Ketiganya exit 0. Tidak ada done atau implementasi. Browser UI tidak tersedia di sandbox.
- Worker core identik byte dengan worker.mjs di root. Supervisor ekspor menyertakan keputusan Turbopack untuk tsc.cmd pada Windows. Portabilitas verifikasi TypeScript belum terbukti.
- Identitas model planner, waktu per tahap, transfer manual, token dan biaya smoke tidak bisa dipastikan dari ZIP. Tidak ada skor, sesi, waktu, atau klaim smoke yang masuk ke salah satu pilot.
