import type { DomainPackId, PlanBundle } from "./schema.ts";

const DEMO_POS_FNB: PlanBundle = {
  brief: {
    project_name: "WarungKasir Pro",
    one_liner: "Aplikasi kasir & QR menu warung yang cepat di HP, akurat mencatat transaksi, dan tetap lancar saat internet putus.",
    domain_pack: "pos-fnb",
    audience: "Pemilik warung makan & kasir harian dengan HP Android",
    first_win: "Kasir mengetuk 3 menu di HP, melihat subtotal otomatis, menekan Simpan, dan rekap omzet hari ini langsung bertambah meski offline.",
    brief: "WarungKasir Pro menggantikan pencatatan buku tulis yang rawan salah hitung dengan antarmuka ketuk cepat di HP, dilengkapi snapshot harga di tiap transaksi, pencegahan double-submit, dan rekap harian siap ekspor CSV.",
    primary_workflows: [
      "Kasir mengetuk menu -> qty otomatis naik -> tekan Bayar -> transaksi tersimpan lokal + antre sinkronisasi.",
      "Pemilik membuka tab Rekap -> melihat omzet harian, menu terlaris, dan unduh CSV."
    ],
    assumptions: [
      { text: "Sebagian besar transaksi dibayar tunai atau QRIS statis", confidence: "high", validate: "Tanya 5 pemilik warung saat onboarding" },
      { text: "Koneksi internet di warung sering tidak stabil", confidence: "high", validate: "Uji mode pesawat pada layar kasir" }
    ],
    defaults_chosen: [
      { question: "Mode penyimpanan", decision: "Hybrid (IndexedDB lokal + API sinkronisasi)", reason: "Tetap jalan saat offline tanpa kehilangan rekap pusat" }
    ],
    cut_from_mvp: ["Integrasi mesin EDC Bluetooth", "Multi-cabang & manajemen bahan baku resep", "Laporan pajak akuntansi penuh"],
    success_signals: ["Waktu input 1 pesanan < 10 detik", "0 transaksi ganda saat klik tombol Bayar berulang"],
    questions: [
      { id: "Q-001", slot: "persona", question: "Siapa yang paling sering memegang kasir, dan sekarang mereka mencatat pesanan pakai apa?", type: "text", options: [] },
      { id: "Q-002", slot: "aha", question: "Aksi pertama apa yang bikin kasir langsung paham manfaat aplikasi ini?", type: "single", options: ["Ketuk menu langsung hitung subtotal", "Lihat omzet hari ini otomatis", "Cetak atau kirim ringkasan struk WhatsApp"] },
      { id: "Q-003", slot: "mvp_features", question: "Tiga fitur apa yang paling wajib ada di rilis pertama?", type: "multi", options: ["Layar Kasir Cepat", "Kelola Menu & Harga", "Rekap Harian & Ekspor CSV", "Antrean Offline Otomatis"] },
      { id: "Q-004", slot: "value_prop", question: "Kenapa pemilik warung memilih ini dibanding buku tulis atau POS besar?", type: "single", options: ["Super cepat di HP & jalan offline", "Gratis tanpa biaya langganan bulanan", "Tidak ribet daftar akun dan stok gudang"] },
      { id: "Q-005", slot: "retention", question: "Apa yang membuat pemilik membuka aplikasi ini setiap malam?", type: "single", options: ["Cek total omzet & menu terlaris hari ini", "Ekspor rekap untuk pembukuan mingguan", "Update harga menu yang berubah"] }
    ],
    ai_questions: [],
    user_answers: []
  },
  prd: {
    version: "1.0",
    project_name: "WarungKasir Pro",
    one_liner: "Kasir warung cepat di HP dengan snapshot harga, rekap harian, dan mode offline-first.",
    summary: "Aplikasi kasir ringan untuk warung makan yang memprioritaskan kecepatan ketuk menu, integritas riwayat transaksi lewat snapshot harga, dan ketahanan offline dengan idempotency key.",
    first_win: "Kasir mencatat pesanan pertama dalam < 10 detik dan langsung melihat angka omzet hari ini di tab Rekap.",
    storage_mode: "hybrid",
    problem: {
      statement: "Pencatatan pesanan warung di kertas sering salah hitung saat jam ramai dan menyulitkan rekap harian.",
      who: "Pemilik warung & kasir harian",
      current_alternatives: ["Buku tulis & kalkulator HP", "Aplikasi POS berat yang wajib online"]
    },
    personas: [
      { name: "Bu Sari", role: "Pemilik & Kasir", goals: ["Catat pesanan cepat saat jam makan siang", "Tahu total omzet malam hari tanpa hitung manual"], pains: ["Salah hitung kembalian", "Sinyal sering hilang"] }
    ],
    goals: ["Input transaksi < 10 detik", "Anti double-submit dengan idempotency key", "Rekap harian akurat"],
    non_goals: ["Akuntansi perpajakan", "Integrasi kurir online"],
    requirements: [
      { id: "R-001", title: "Katalog Menu & Harga", description: "Kelola daftar menu makanan/minuman beserta harga satuan dan status tersedia.", acceptance_criteria: ["Given halaman Menu, When kasir menambah menu baru, Then menu langsung muncul di layar Kasir."], priority: "must", scope: "mvp" },
      { id: "R-002", title: "Input Pesanan & Kalkulasi Instan", description: "Ketuk item untuk menambah qty, hitung subtotal & kembalian tanpa delay.", acceptance_criteria: ["Given layar Kasir, When kasir mengetuk item 2x, Then subtotal = 2 x harga satuan secara instan."], priority: "must", scope: "mvp" },
      { id: "R-003", title: "Simpan Transaksi Idempotent & Snapshot Harga", description: "Menyimpan pesanan memakai client_tx_id unik dan menyalin nama+harga menu saat transaksi.", acceptance_criteria: ["Given tombol Bayar ditekan 2x cepat, When API dipanggil dengan client_tx_id sama, Then hanya 1 transaksi tersimpan."], priority: "must", scope: "mvp" },
      { id: "R-004", title: "Rekap Harian & Ekspor CSV", description: "Ringkasan total omzet, jumlah transaksi, menu terlaris per tanggal + unduh CSV.", acceptance_criteria: ["Given transaksi hari ini tersimpan, When membuka Rekap, Then total omzet cocok dengan jumlah seluruh transaksi."], priority: "must", scope: "mvp" }
    ],
    non_functional: [
      { id: "N-001", category: "Performance", title: "Kecepatan muat layar kasir", target: "< 1.5 detik pada jaringan 4G standar" },
      { id: "N-002", category: "Reliability", title: "Ketahanan klik berulang", target: "0% duplikasi transaksi pada retry idempotency" }
    ],
    features: [
      {
        id: "F-001",
        name: "Layar Kasir Cepat",
        summary: "Grid menu responsif dengan tombol besar dan keranjang subtotal live.",
        goal: "Memungkinkan kasir menyelesaikan 1 pesanan dalam hitungan detik.",
        done_when: ["Menu tampil dalam grid tap-friendly di layar 360px", "Subtotal dan kembalian terhitung akurat", "Tombol Simpan terkunci saat submit dan pakai idempotency key"],
        priority: "high",
        phase: "Fase 1",
        sub_features: [
          { name: "Grid Menu Ketuk Cepat", description: "Kartu menu dengan harga dan badge jumlah di keranjang." },
          { name: "Panel Pembayaran & Kembalian", description: "Input uang diterima, hitung kembalian, dan simpan transaksi." }
        ]
      },
      {
        id: "F-002",
        name: "Kelola Menu",
        summary: "Tambah, ubah harga, dan nonaktifkan menu yang habis.",
        goal: "Menjaga katalog warung selalu mutakhir tanpa merusak riwayat transaksi lama.",
        done_when: ["CRUD menu tersimpan ke database", "Perubahan harga tidak mengubah transaksi historis"],
        priority: "high",
        phase: "Fase 1",
        sub_features: [{ name: "Form Tambah & Edit Menu", description: "Validasi nama, kategori, dan harga positif." }]
      },
      {
        id: "F-003",
        name: "Rekap Harian",
        summary: "Ringkasan omzet, daftar transaksi, dan ekspor CSV harian.",
        goal: "Menghilangkan hitung manual tutup toko di malam hari.",
        done_when: ["Menampilkan total omzet & jumlah struk per hari", "Ekspor CSV menghasilkan file valid dengan header lengkap"],
        priority: "medium",
        phase: "Fase 2",
        sub_features: [{ name: "Ringkasan & Ekspor CSV", description: "Filter tanggal dan tombol unduh CSV." }]
      }
    ],
    flows: [
      { name: "A. Catat Pesanan Kasir", actor: "Kasir", phase_ref: "Fase 1", steps: ["Buka layar Kasir", "Ketuk item menu untuk menambah ke keranjang", "Masukkan nominal bayar dan tekan Simpan", "Kirim POST /api/transactions dengan idempotency key", "Tampilkan konfirmasi struk dan reset keranjang"] },
      { name: "B. Tutup Toko & Rekap", actor: "Pemilik", phase_ref: "Fase 2", steps: ["Buka tab Rekap Harian", "Ambil GET /api/reports/daily untuk tanggal aktif", "Unduh CSV rekap penjualan"] }
    ],
    architecture_summary: "Aplikasi full-stack Next.js App Router dengan cache offline IndexedDB di browser untuk antrean transaksi dan API Route Handler idempotent yang menulis ke database SQL lewat Drizzle ORM.",
    data_schema: [
      {
        entity: "menu_items",
        description: "Katalog produk makanan/minuman warung.",
        fields: [
          { name: "id", type: "UUID", constraints: "PK", note: "" },
          { name: "name", type: "TEXT", constraints: "NOT NULL", note: "Nama menu" },
          { name: "price", type: "INTEGER", constraints: "NOT NULL", note: "Harga dalam Rupiah (bilangan bulat)" },
          { name: "is_available", type: "BOOLEAN", constraints: "DEFAULT true", note: "" },
          { name: "updated_at", type: "TIMESTAMP", constraints: "NOT NULL", note: "" }
        ],
        relations: []
      },
      {
        entity: "transactions",
        description: "Header transaksi penjualan dengan idempotency key.",
        fields: [
          { name: "id", type: "UUID", constraints: "PK", note: "" },
          { name: "client_tx_id", type: "TEXT", constraints: "UNIQUE NOT NULL", note: "Mencegah double submit" },
          { name: "total_amount", type: "INTEGER", constraints: "NOT NULL", note: "" },
          { name: "paid_amount", type: "INTEGER", constraints: "NOT NULL", note: "" },
          { name: "created_at", type: "TIMESTAMP", constraints: "NOT NULL", note: "" }
        ],
        relations: []
      },
      {
        entity: "transaction_items",
        description: "Detail item per transaksi dengan snapshot harga & nama.",
        fields: [
          { name: "id", type: "UUID", constraints: "PK", note: "" },
          { name: "transaction_id", type: "UUID", constraints: "FK NOT NULL", note: "Merujuk transactions.id" },
          { name: "menu_item_id", type: "UUID", constraints: "FK", note: "Merujuk menu_items.id" },
          { name: "item_name_snapshot", type: "TEXT", constraints: "NOT NULL", note: "Snapshot nama saat dibeli" },
          { name: "unit_price_snapshot", type: "INTEGER", constraints: "NOT NULL", note: "Snapshot harga saat dibeli" },
          { name: "qty", type: "INTEGER", constraints: "NOT NULL", note: "" }
        ],
        relations: [
          { target: "transactions", type: "1:N", via: "transaction_id" },
          { target: "menu_items", type: "1:N", via: "menu_item_id" }
        ]
      }
    ],
    local_storage_schema: [
      { key: "warungkasir_offline_queue", description: "Antrean transaksi tertunda saat perangkat offline.", sample_json: "[{\"client_tx_id\":\"tx_01\",\"items\":[{\"menu_item_id\":\"m1\",\"qty\":2}],\"paid_amount\":50000}]" }
    ],
    api_contracts: [
      { method: "GET", path: "/api/menu", auth: "public", summary: "Ambil seluruh daftar menu aktif.", request_body: "", response_sample: "{\"items\":[{\"id\":\"m1\",\"name\":\"Nasi Goreng\",\"price\":18000}]}", feature_ref: "Kelola Menu" },
      { method: "POST", path: "/api/menu", auth: "user", summary: "Tambah menu baru ke katalog.", request_body: "{\"name\":\"Es Teh\",\"price\":5000}", response_sample: "{\"id\":\"m2\",\"name\":\"Es Teh\",\"price\":5000}", feature_ref: "Kelola Menu" },
      { method: "POST", path: "/api/transactions", auth: "user", summary: "Simpan transaksi secara idempotent memakai client_tx_id.", request_body: "{\"client_tx_id\":\"tx_01\",\"paid_amount\":30000,\"items\":[{\"menu_item_id\":\"m1\",\"qty\":1}]}", response_sample: "{\"id\":\"t1\",\"total_amount\":18000,\"change\":12000}", feature_ref: "Layar Kasir Cepat" },
      { method: "GET", path: "/api/reports/daily", auth: "user", summary: "Rekap omzet dan transaksi berdasarkan parameter ?date=YYYY-MM-DD.", request_body: "", response_sample: "{\"date\":\"2026-11-23\",\"total_revenue\":450000,\"tx_count\":18}", feature_ref: "Rekap Harian" }
    ],
    folder_tree: [
      { path: "src/app/page.tsx", purpose: "Layar Kasir Cepat & keranjang" },
      { path: "src/app/menu/page.tsx", purpose: "Halaman Kelola Menu" },
      { path: "src/app/rekap/page.tsx", purpose: "Halaman Rekap Harian & ekspor CSV" },
      { path: "src/db/schema.ts", purpose: "Skema Drizzle menu_items, transactions, transaction_items" },
      { path: "src/app/api/menu/route.ts", purpose: "API CRUD katalog menu" },
      { path: "src/app/api/transactions/route.ts", purpose: "API simpan transaksi idempotent" },
      { path: "src/app/api/reports/daily/route.ts", purpose: "API rekap harian + ekspor CSV" }
    ],
    tech_stack: [
      { layer: "Frontend", decision: "Next.js 15 App Router + Tailwind CSS 4", rationale: "Cepat dibangun, responsif mobile, mendukung PWA offline.", alternatives_rejected: ["Angular — terlalu berat untuk aplikasi warung ringan"] },
      { layer: "Database", decision: "SQLite / PostgreSQL + Drizzle ORM", rationale: "Type-safe, mendukung transaksi atomik dan unique constraint idempotency.", alternatives_rejected: ["MongoDB — kurang ideal untuk relasi transaksi & snapshot agregasi"] }
    ],
    starter_note: "Auto stack (offline-first hybrid)",
    risks: [{ risk: "Transaksi ganda saat sinyal putus-nyambung", impact: "high", mitigation: "Unique constraint pada client_tx_id di database" }],
    metrics: [{ name: "Kecepatan input pesanan", target: "< 10 detik per transaksi" }]
  },
  roadmap: {
    milestones: [
      { id: "M-001", order: 1, title: "Layar Kasir & Katalog Menu", outcome: "Kasir bisa menambah menu dan mencatat pesanan dengan perhitungan otomatis.", feature_refs: ["Layar Kasir Cepat", "Kelola Menu"], requirement_refs: ["R-001", "R-002", "R-003"], exit_criteria: ["Transaksi tersimpan dengan snapshot harga & anti double-submit"], effort: "M" },
      { id: "M-002", order: 2, title: "Rekap Harian, Offline Queue & Ekspor", outcome: "Rekap omzet harian akurat dan antrean offline otomatis tersinkronisasi.", feature_refs: ["Rekap Harian"], requirement_refs: ["R-004"], exit_criteria: ["Rekap harian & ekspor CSV cocok 100% dengan transaksi"], effort: "S" }
    ],
    sequencing_notes: ["Mulai dengan UI kasir memakai mock data agar alur ketuk cepat bisa langsung diuji sebelum integrasi DB."],
    release_plan: [
      { milestone_ref: "M-001", what_ships: "Kasir cepat + manajemen menu + simpan transaksi idempotent" },
      { milestone_ref: "M-002", what_ships: "Rekap harian + ekspor CSV + sinkronisasi offline" }
    ]
  },
  tasks: {
    tasks: [
      {
        id: "T-001",
        title: "Setup kerangka proyek & layar Kasir Cepat dengan data tiruan",
        feature: "Layar Kasir Cepat",
        milestone_ref: "M-001",
        requirement_refs: ["R-002"],
        status: "belum mulai",
        priority: "utama",
        layer: "scaffold",
        description: "Inisialisasi struktur dasar proyek (package.json, .gitignore, konfigurasi Next.js) dan bangun grid menu responsif 360px, keranjang item, serta kalkulasi subtotal dan kembalian dengan data tiruan.",
        files_or_areas: ["package.json", ".gitignore", "src/app/page.tsx", "src/components/CartDrawer.tsx"],
        acceptance_criteria: ["Mengetuk menu menambah qty dan subtotal secara real-time"],
        verification: "npm run typecheck && npm run build",
        agent_prompt: "Inisialisasi kerangka proyek Next.js (package.json, .gitignore) lalu buat halaman kasir mobile-first di src/app/page.tsx dengan grid menu mock data, kontrol +/- qty, dan kalkulasi kembalian instan.",
        depends_on: [],
        size: "M",
        agent_hint: "Gunakan integer Rupiah agar tidak terkena presisi floating-point.",
        behavior: {
          url: "http://127.0.0.1:3000/",
          viewport: { width: 390, height: 844 },
          server: { cmd: "npm run dev -- --hostname 127.0.0.1 --port 3000", ready: "http://127.0.0.1:3000/", timeoutSec: 60 },
          checks: [
            { type: "visible", selector: "body" },
            { type: "noConsoleError" },
            { type: "noHorizontalOverflow" }
          ]
        }
      },
      { id: "T-002", title: "Buat skema database menu & transaksi snapshot", feature: "Kelola Menu", milestone_ref: "M-001", requirement_refs: ["R-001", "R-003"], status: "belum mulai", priority: "utama", layer: "data", description: "Definisikan tabel menu_items, transactions (unique client_tx_id), dan transaction_items dengan kolom snapshot.", files_or_areas: ["src/db/schema.ts"], acceptance_criteria: ["Skema mendukung unique client_tx_id dan snapshot nama+harga"], verification: "npm run typecheck", agent_prompt: "Tulis skema Drizzle di src/db/schema.ts sesuai data_schema PRD termasuk unique index pada client_tx_id.", depends_on: ["T-001"], size: "S", agent_hint: "Pastikan foreign key transaction_id terpasang dengan cascade delete." },
      { id: "T-003", title: "Buat API CRUD menu & simpan transaksi idempotent", feature: "Layar Kasir Cepat", milestone_ref: "M-001", requirement_refs: ["R-001", "R-003"], status: "belum mulai", priority: "utama", layer: "api", description: "Implementasikan /api/menu dan POST /api/transactions yang mengembalikan transaksi lama jika client_tx_id sudah ada.", files_or_areas: ["src/app/api/menu/route.ts", "src/app/api/transactions/route.ts"], acceptance_criteria: ["Request POST ganda dengan client_tx_id identik hanya membuat 1 baris transaksi"], verification: "npm test", agent_prompt: "Implementasikan route /api/menu dan /api/transactions secara atomik dengan pengecekan idempotency client_tx_id serta unit test-nya.", depends_on: ["T-002"], size: "M", agent_hint: "Ambil harga resmi dari DB saat menyimpan snapshot, jangan percaya total dari client." },
      {
        id: "T-004",
        title: "Sambungkan halaman Kelola Menu & Rekap Harian CSV",
        feature: "Rekap Harian",
        milestone_ref: "M-002",
        requirement_refs: ["R-004"],
        status: "belum mulai",
        priority: "penting",
        layer: "integration",
        description: "Bangun halaman Kelola Menu, API /api/reports/daily, dan halaman Rekap dengan tombol unduh CSV.",
        files_or_areas: ["src/app/menu/page.tsx", "src/app/rekap/page.tsx", "src/app/api/reports/daily/route.ts"],
        acceptance_criteria: ["Total omzet di Rekap cocok dengan penjumlahan transaksi hari berjalan dan ekspor CSV valid"],
        verification: "npm run typecheck && npm test && npm run build",
        agent_prompt: "Lengkapi halaman /menu dan /rekap beserta endpoint GET /api/reports/daily dan utilitas ekspor CSV yang di-escape aman.",
        depends_on: ["T-003"],
        size: "M",
        agent_hint: "Escape koma dan tanda kutip ganda pada nama menu saat membuat CSV.",
        behavior: {
          url: "http://127.0.0.1:3000/rekap",
          viewport: { width: 1280, height: 800 },
          server: { cmd: "npm run dev -- --hostname 127.0.0.1 --port 3000", ready: "http://127.0.0.1:3000/rekap", timeoutSec: 60 },
          checks: [
            { type: "visible", selector: "body" },
            { type: "noConsoleError" },
            { type: "noHorizontalOverflow" }
          ]
        }
      }
    ]
  }
};

const DEMO_GAME_3D: PlanBundle = {
  brief: {
    project_name: "Jelajah Antariksa 3D",
    one_liner: "Game eksplorasi ruang angkasa 3D di browser berbasis Three.js yang langsung jalan 60 FPS tanpa backend.",
    domain_pack: "game-3d",
    audience: "Pemain kasual desktop & mobile browser",
    first_win: "Pemain membuka halaman dan langsung mengemudikan pesawat mengelilingi 3 planet 3D dengan HUD jarak live di bawah 3 detik.",
    brief: "Game web statis zero-backend menggunakan Three.js dan LocalStorage untuk menyimpan progres planet yang telah dikunjungi serta preferensi audio/kontrol.",
    primary_workflows: ["Buka browser -> langsung terbang di scene 3D -> dekati planet untuk scan -> progres tersimpan di localStorage."],
    assumptions: [{ text: "Pemain tidak ingin proses login untuk langsung bermain", confidence: "high", validate: "Cek bounce rate layar judul" }],
    defaults_chosen: [{ question: "Penyimpanan progres", decision: "LocalStorage (tanpa backend)", reason: "Zero server cost dan instan dimuat" }],
    cut_from_mvp: ["Multiplayer real-time", "Backend leaderboard & login akun"],
    success_signals: ["Scene 3D termuat < 3 detik", "Frame rate stabil >= 55 FPS"],
    questions: [
      { id: "Q-001", slot: "persona", question: "Siapa target pemain utamamu dan perangkat apa yang paling sering mereka pakai?", type: "text", options: [] },
      { id: "Q-002", slot: "aha", question: "Momen pertama apa yang bikin pemain langsung terpukau saat masuk game?", type: "single", options: ["Langsung kendalikan pesawat di ruang 3D", "Efek warp saat mendekati planet", "HUD radar jarak planet live"] },
      { id: "Q-003", slot: "mvp_features", question: "Fitur inti mana yang wajib hadir di versi pertama?", type: "multi", options: ["Kontrol Pesawat 3D", "3 Planet & Radar Jarak", "HUD & Audio Efek", "Simpan Progres Lokal"] },
      { id: "Q-004", slot: "value_prop", question: "Apa daya tarik utamanya dibanding game web biasa?", type: "single", options: ["Instan jalan di browser tanpa install/login", "Visual 3D ringan 60 FPS", "Bisa dimainkan offline"] },
      { id: "Q-005", slot: "retention", question: "Apa yang mendorong pemain terus menjelajah?", type: "single", options: ["Koleksi penemuan planet", "Rekor waktu jelajah", "Eksplorasi bebas santai"] }
    ],
    ai_questions: [],
    user_answers: []
  },
  prd: {
    version: "1.0",
    project_name: "Jelajah Antariksa 3D",
    one_liner: "Eksplorasi planet 3D ringan berbasis Three.js + LocalStorage tanpa server.",
    summary: "Aplikasi web statis 3D dengan game loop 60 FPS, kontrol pesawat halus, HUD radar jarak planet, dan penyimpanan progres di browser.",
    first_win: "Pesawat bisa diterbangkan mengelilingi planet 3D dengan HUD radar aktif secara instan tanpa login.",
    storage_mode: "local_storage",
    problem: { statement: "Banyak game 3D web terlalu berat dimuat atau memaksa login sebelum bermain.", who: "Pemain browser kasual", current_alternatives: ["Game 3D berat dengan aset puluhan MB"] },
    personas: [{ name: "Raka", role: "Pemain Web Kasual", goals: ["Langsung main dalam 3 detik"], pains: ["Loading lama dan lag"] }],
    goals: ["Zero-backend murni", "Stabil 60 FPS dengan geometri prosedural ringan"],
    non_goals: ["Server multiplayer", "Login/database backend"],
    requirements: [
      { id: "R-001", title: "Scene Antariksa & Kontrol Pesawat 3D", description: "Render starfield, 3 planet prosedural, dan kontrol gerak WASD/panah halus.", acceptance_criteria: ["Given scene termuat, When menekan W/A/S/D, Then posisi pesawat berpindah sesuai delta time."], priority: "must", scope: "mvp" },
      { id: "R-002", title: "HUD Radar & Simpan Progres Lokal", description: "Tampilkan jarak ke planet terdekat dan simpan planet yang sudah di-scan ke localStorage.", acceptance_criteria: ["Given planet telah di-scan, When halaman di-reload, Then status penemuan tetap terbaca dari localStorage."], priority: "must", scope: "mvp" }
    ],
    non_functional: [
      { id: "N-001", category: "Performance", title: "Frame rate stabil", target: ">= 55 FPS pada GPU terintegrasi" },
      { id: "N-002", category: "Performance", title: "Waktu muat awal", target: "< 3 detik dengan total aset < 500 KB" }
    ],
    features: [
      { id: "F-001", name: "Ruang Penjelajahan 3D", summary: "Scene Three.js, kamera chase, dan kontrol pesawat.", goal: "Memberikan sensasi terbang 3D yang responsif.", done_when: ["Scene 3D tampil penuh viewport tanpa error WebGL", "Pesawat merespons keyboard dengan delta time"], priority: "high", phase: "Fase 1", sub_features: [{ name: "Scene & Kontrol Pesawat", description: "Renderer Three.js, lighting, dan input controller." }] },
      { id: "F-002", name: "HUD & Progres Lokal", summary: "Overlay HUD radar planet + persistensi localStorage.", goal: "Memberi umpan balik penjelajahan dan menyimpan progres tanpa akun.", done_when: ["HUD menampilkan planet terdekat secara live", "Progres tersimpan di key localStorage gameState"], priority: "high", phase: "Fase 1", sub_features: [{ name: "HUD Radar & Storage", description: "Overlay DOM ringan dan helper localStorage." }] }
    ],
    flows: [
      { name: "A. Terbang & Scan Planet", actor: "Pemain", phase_ref: "Fase 1", steps: ["Buka halaman game", "Kendalikan pesawat mendekati planet", "Sistem mendeteksi jarak < radius scan", "Simpan ID planet ke localStorage dan perbarui HUD"] }
    ],
    architecture_summary: "Arsitektur client-only berbasis Vite + TypeScript + Three.js dengan pemisahan bersih antara modul Game Engine (loop/fisika), Scene 3D, HUD overlay, dan Storage adapter localStorage.",
    data_schema: [],
    local_storage_schema: [
      { key: "antariksa_game_state_v1", description: "Progres planet yang sudah ditemukan dan posisi terakhir.", sample_json: "{\"discoveredPlanets\":[\"terra-prime\"],\"bestTimeSec\":84}" },
      { key: "antariksa_settings_v1", description: "Preferensi volume audio dan sensitivitas kontrol.", sample_json: "{\"soundEnabled\":true,\"sensitivity\":1.0}" }
    ],
    api_contracts: [],
    folder_tree: [
      { path: "index.html", purpose: "Entry canvas & container HUD" },
      { path: "src/main.ts", purpose: "Bootstrap game loop & resize handler" },
      { path: "src/engine/scene.ts", purpose: "Setup Three.js scene, kamera, starfield, planet" },
      { path: "src/engine/controls.ts", purpose: "Input keyboard/touch berbasis delta time" },
      { path: "src/ui/hud.ts", purpose: "Overlay jarak planet & status penemuan" },
      { path: "src/storage/localState.ts", purpose: "Baca/tulis aman localStorage" }
    ],
    tech_stack: [
      { layer: "3D Engine", decision: "Three.js 0.174 + Vite 6 + TypeScript", rationale: "Bundle ringan, dokumentasi luas, performa WebGL solid.", alternatives_rejected: ["Unity WebGL — ukuran bundle terlalu besar (>20MB)"] }
    ],
    starter_note: "Static 3D Web (Zero-Backend)",
    risks: [{ risk: "Frame drop di layar beresolusi tinggi", impact: "medium", mitigation: "Batasi devicePixelRatio maksimal 1.5" }],
    metrics: [{ name: "FPS rata-rata", target: ">= 55 FPS" }]
  },
  roadmap: {
    milestones: [
      { id: "M-001", order: 1, title: "Scene 3D, Kontrol & HUD Lokal", outcome: "Game dapat dimainkan penuh di browser dengan penyimpanan progres localStorage.", feature_refs: ["Ruang Penjelajahan 3D", "HUD & Progres Lokal"], requirement_refs: ["R-001", "R-002"], exit_criteria: ["Build sukses, unit test storage & jarak lulus"], effort: "M" }
    ],
    sequencing_notes: ["Zero-backend: seluruh progres disimpan di localStorage tanpa server."],
    release_plan: [{ milestone_ref: "M-001", what_ships: "Game eksplorasi 3D playable penuh di browser" }]
  },
  tasks: {
    tasks: [
      {
        id: "T-001",
        title: "Inisialisasi scaffold proyek & scene 3D Three.js kontrol pesawat",
        feature: "Ruang Penjelajahan 3D",
        milestone_ref: "M-001",
        requirement_refs: ["R-001"],
        status: "belum mulai",
        priority: "utama",
        layer: "scaffold",
        description: "Inisialisasi proyek Vite + TypeScript (package.json, .gitignore), renderer Three.js, starfield, 3 planet prosedural, dan kontrol gerak berbasis delta time.",
        files_or_areas: ["package.json", ".gitignore", "index.html", "src/main.ts", "src/engine/scene.ts", "src/engine/controls.ts"],
        acceptance_criteria: ["Scene merender 3 planet dan pesawat merespons input WASD"],
        verification: "npm run typecheck && npm run build",
        agent_prompt: "Inisialisasi proyek Vite + TS lalu bangun scene Three.js ringan di src/engine/scene.ts dan kontrol berbasis delta time di src/engine/controls.ts dengan clamp DPR <= 1.5.",
        depends_on: [],
        size: "M",
        agent_hint: "Jangan gunakan backend atau database; semua aset prosedural.",
        behavior: {
          url: "http://127.0.0.1:5173/",
          viewport: { width: 1280, height: 800 },
          server: { cmd: "npm run dev -- --host 127.0.0.1 --port 5173", ready: "http://127.0.0.1:5173/", timeoutSec: 60 },
          checks: [
            { type: "canvasNotBlank", selector: "canvas", minPixels: 100 },
            { type: "noConsoleError" },
            { type: "noHorizontalOverflow" }
          ]
        }
      },
      {
        id: "T-002",
        title: "Buat HUD radar jarak dan persistensi localStorage",
        feature: "HUD & Progres Lokal",
        milestone_ref: "M-001",
        requirement_refs: ["R-002"],
        status: "belum mulai",
        priority: "utama",
        layer: "integration",
        description: "Hitung jarak pesawat ke planet terdekat, tampilkan di HUD, dan simpan planet yang di-scan ke localStorage.",
        files_or_areas: ["src/ui/hud.ts", "src/storage/localState.ts"],
        acceptance_criteria: ["Status planet ditemukan bertahan setelah reload halaman"],
        verification: "npm test && npm run build",
        agent_prompt: "Implementasikan kalkulasi jarak planet + helper aman localStorage di src/storage/localState.ts lengkap dengan unit test.",
        depends_on: ["T-001"],
        size: "S",
        agent_hint: "Bungkus JSON.parse localStorage dalam try/catch agar data korup tidak crash.",
        behavior: {
          url: "http://127.0.0.1:5173/",
          viewport: { width: 1280, height: 800 },
          server: { cmd: "npm run dev -- --host 127.0.0.1 --port 5173", ready: "http://127.0.0.1:5173/", timeoutSec: 60 },
          checks: [
            { type: "visible", selector: "body" },
            { type: "noConsoleError" },
            { type: "noHorizontalOverflow" }
          ]
        }
      }
    ]
  }
};

export function getDemoPlanV2(domainId: DomainPackId): PlanBundle {
  if (domainId === "game-3d") return structuredClone(DEMO_GAME_3D);
  return structuredClone(DEMO_POS_FNB);
}
