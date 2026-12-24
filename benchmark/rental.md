# Kontrak layanan rental

Gunakan Node 24 bawaan tanpa instalasi. Jalankan dengan node server.mjs, dengarkan HTTP di 127.0.0.1 port 0 (dipilih OS), cetak nomor port saja di baris pertama stdout setelah siap. Satu proses, keadaan awal kosong, penyimpanan memori cukup. Tidak perlu UI, login, atau layanan luar.

## Jawaban pemilik

- Admin memasukkan pesanan WhatsApp lewat POST /orders dengan objek JSON {id, admin, whatsapp, units, start, end}. id unik per pesanan, admin dan whatsapp berupa teks, units daftar kode unit fisik unik (teks bebas). Unit dikenal otomatis. start dan end adalah tanggal ISO YYYY-MM-DD, keduanya termasuk masa sewa.
- Sukses mutasi apa pun memakai HTTP 2xx dan langsung berlaku. Jika salah satu unit masih dipinjam pada rentang yang beririsan atau masih rusak, tolak seluruh pesanan dengan 409 tanpa menyimpan apa pun. Tidak ada pembatasan pada rentang yang terpisah untuk unit sehat.
- GET /orders/{id} memberi 404 bila tidak ada, atau 200 dengan JSON berisi id, admin, whatsapp, start, end, paid (boolean) dan units (objek dari kode unit ke "out", "returned" atau "damaged"). Awalnya semua "out" dan belum dibayar. POST /pay dengan JSON {id} menandai pembayaran manual. Simpan nomor WhatsApp apa adanya, tanpa menghubungi pelanggan atau penyedia pembayaran.
- POST /return dengan JSON {id, unit, damaged} mengembalikan satu unit, damaged berupa boolean. Unit sehat langsung bebas, unit rusak diblokir untuk semua tanggal sampai POST /repair dengan JSON {unit}. Riwayat kondisi saat kembali tetap tersimpan.
- Hanya permintaan valid pada alur di atas yang diperlukan. Gunakan Content-Type application/json untuk badan permintaan. Semua pengenal pada URL aman tanpa encoding tambahan.
