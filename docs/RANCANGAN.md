# Rancangan Kulak Stok v0.2 (Next.js + SQLite)

## 1. Rancangan database

### Diagram relasi

```mermaid
erDiagram
  toko ||--o{ stok : "punya"
  produk ||--o{ stok : "punya"
  supplier |o--o{ pembelian : "menjual"
  toko ||--o{ pembelian : "menerima"
  nota_scan |o--o| pembelian : "sumber"
  pembelian ||--|{ pembelian_item : "berisi"
  produk ||--o{ pembelian_item : "dibeli"
  produk ||--o{ stok_mutasi : ""
  toko ||--o{ stok_mutasi : ""
  pembelian_item ||--o| stok_mutasi : "ref_id"
```

### Tabel

| Tabel | Fungsi | Kolom penting | Relasi |
|---|---|---|---|
| `toko` | Toko milik sendiri (tempat stok). Data awal: A, B | `kode` UNIQUE | — |
| `supplier` | Toko grosir tempat kulak | `nama_key` UNIQUE | — |
| `produk` | Master barang | `nama_key` UNIQUE, `satuan` | — |
| `nota_scan` | Jejak OCR: teks mentah, teks koreksi, mesin, keyakinan | `ocr_engine`, `ocr_confidence` | — |
| `pembelian` | Header transaksi kulak | `tanggal`, `total` | → supplier (SET NULL), → toko (RESTRICT), → nota_scan (SET NULL) |
| `pembelian_item` | Baris barang per pembelian | `qty` > 0, `harga_satuan`, `subtotal`, `nama_di_nota` | → pembelian (CASCADE), → produk (RESTRICT) |
| `stok_mutasi` | Buku besar: setiap stok masuk/keluar | `delta` (+/-), `sumber`, `ref_id` | → produk, → toko |
| `stok` | Stok saat ini (ringkasan) | PK (`produk_id`, `toko_id`), `qty` | → produk, → toko (CASCADE) |

### Aturan yang dijaga database (bukan hanya kode)

1. **Stok selalu punya angka di setiap toko.** Trigger `trg_produk_stok_awal` membuat baris stok 0 untuk semua toko saat produk baru dibuat; `trg_toko_stok_awal` melakukan hal yang sama saat toko baru ditambah (misalnya Toko C nanti).
2. **Stok = jumlah mutasi.** Kode tidak pernah mengubah `stok` secara langsung. Kode cukup menulis `stok_mutasi`, lalu trigger `trg_mutasi_update_stok` memperbarui `stok`. Karena itu nanti edit/hapus pembelian, penjualan, dan stok opname cukup menambah mutasi (+/-), dan riwayatnya bisa diaudit.
3. **Integritas relasi.** `PRAGMA foreign_keys = ON`, jadi toko yang sudah punya pembelian tidak bisa dihapus, dan menghapus pembelian ikut menghapus itemnya.
4. **Validasi nilai.** CHECK `qty > 0`, `harga >= 0`, `total >= 0`.
5. **Uang disimpan sebagai INTEGER rupiah**, sehingga tidak ada error pembulatan desimal.
6. **Satu pembelian = satu transaksi.** Kalau gagal di tengah, semuanya di-rollback (sudah diuji).

### Pindah ke PostgreSQL/MySQL nanti

SQL-nya standar. Yang perlu diganti hanya:
- `INTEGER PRIMARY KEY AUTOINCREMENT` → `SERIAL`/`BIGSERIAL` (Postgres) atau `AUTO_INCREMENT` (MySQL)
- `datetime('now')` → `now()`
- sintaks trigger (Postgres memakai fungsi `plpgsql`)
- `lib/db/index.js` (driver koneksi). `lib/repo.js` hampir tidak berubah.

## 2. Kondisi "AI" saat ini (jujur)

| Bagian | Teknologi | Status |
|---|---|---|
| Baca foto nota | **tesseract.js 5** (OCR klasik, bukan LLM), jalan di browser, bahasa `ind+eng` | ✅ jalan; dimuat dari CDN, jadi butuh internet sekali |
| Ubah teks → item | **Regex** `Nama qty x harga` di `lib/parser.js` | ✅ jalan; format lain ditandai error dan harus dikoreksi manual |
| Cocokkan produk | Pencocokan persis lewat `nama_key` (huruf kecil, spasi rapi) | ✅ jalan; "Indomie Grg" ≠ "Indomie Goreng" |
| Jejak OCR | Disimpan di `nota_scan` (teks mentah, koreksi, keyakinan) | ✅ baru di v0.2. Data ini bisa dipakai untuk melatih/menilai AI nanti |

**Belum ada LLM/AI generatif.** Kelemahannya: nota tulisan tangan dan nota dengan format kolom sering salah dibaca, sehingga koreksi manual masih banyak.

## 3. Epic & progres

| # | Epic | Isi | Status |
|---|---|---|---|
| E1 | Fondasi Next.js | App Router, layout, API route, konfigurasi `node:sqlite` | ✅ selesai (kode); ⚠️ `next build` belum dijalankan (lihat bagian 5) |
| E2 | Database SQLite berelasi | 8 tabel, trigger, transaksi, repository, 13 tes | ✅ selesai |
| E3 | Alur input kulak | Foto → OCR → koreksi → cek produk lama/baru → simpan | ✅ selesai |
| E4 | Laporan stok & riwayat | Halaman `/data` (server component) | ✅ dasar selesai |
| E5 | Kelola data | Edit/hapus pembelian (lewat mutasi negatif), edit master produk & supplier, gabung produk duplikat | ⏳ belum |
| E6 | AI lebih pintar | Parsing nota oleh model vision (misal Claude API) → JSON item; pencocokan produk fuzzy | ⏳ belum |
| E7 | Penjualan & transfer stok A↔B | Mutasi `penjualan` / `transfer` | ⏳ belum |
| E8 | Migrasi data lama | Impor data `localStorage` v0.1 ke SQLite | ⏳ belum |
| E9 | Deploy & multi-user | Pindah ke Postgres, login, offline/PWA | ⏳ belum |

## 4. Peta kode

```
app/
  layout.js               layout + navigasi
  page.js                 halaman input (memuat KulakWizard)
  data/page.js            stok & riwayat — Server Component, baca SQLite langsung
  api/pembelian/route.js  GET riwayat, POST simpan (server mem-parse ulang teks)
  api/produk/route.js     POST cek nama produk lama/baru
  globals.css
components/
  KulakWizard.jsx         client component 3 langkah (OCR, koreksi, mapping)
lib/
  parser.js               parse baris nota (dipakai browser & server)
  db/schema.js            skema SQL (tabel, index, trigger, data awal)
  db/index.js             koneksi node:sqlite, helper transaksi
  repo.js                 semua query: simpanPembelian, listStok, listPembelian, cekProduk
test/
  parser.test.js          6 tes parser
  repo.test.js            13 tes database & relasi
```

Alur simpan: `KulakWizard` → `POST /api/pembelian` → `parseText` (ulang di server) → `simpanPembelian` dalam satu transaksi: `nota_scan` → `supplier` → `pembelian` → `pembelian_item` → `stok_mutasi` → (trigger) `stok`.

## 5. Catatan teknis

- **Driver SQLite**: `node:sqlite` bawaan Node ≥ 22.13, tanpa dependency native. Node akan mencetak peringatan `ExperimentalWarning`; itu normal.
- **Belum diverifikasi**: `npm install` dan `next build`, karena lingkungan pengerjaan tidak punya akses internet. Yang sudah diverifikasi: 19 tes lulus, tidak ada error sintaks di semua file, dan smoke test (route POST/GET, render halaman `/data` dan wizard dengan React) berhasil.
- Database tersimpan di `data/kulak.db` (bisa diganti lewat env `KULAK_DB_PATH`). Folder `data/` tidak ikut di-commit.
