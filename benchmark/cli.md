# Kontrak rekap gudang

Gunakan Node 24 bawaan tanpa instalasi. Jalankan dengan node scan.mjs. Tidak perlu UI atau layanan luar.

## Jawaban pemilik

- stdin berisi satu dokumen JSON berupa array. Setiap kode berupa string tidak kosong yang hanya berisi huruf ASCII, angka, garis bawah atau tanda kurang. Huruf besar dan kecil berbeda, nol di depan penting.
- Keluarkan satu array JSON pasangan [kode, jumlah] di stdout, satu pasangan per kode, urut menaik menurut teks ASCII, status keluar 0. Array kosong sah dan menghasilkan array kosong.
- JSON rusak, bentuk lain, atau satu kode tidak sah membuat seluruh masukan gagal. Status keluar bukan nol, stdout kosong, pesan kesalahan di stderr.
