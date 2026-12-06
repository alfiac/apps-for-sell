# Kulak Stok

> **Cabang ini (`feat/framework-react`) adalah arah pengembangan utama: Vite + React, tanpa Next.js.** Panduan melanjutkan ada di [`CLAUDE.md`](CLAUDE.md), detail migrasi di [`MIGRASI.md`](MIGRASI.md).

Aplikasi input belanja / kulak:

1. **Foto / scan** nota → OCR di perangkat (tesseract.js) → **koreksi teks per baris** dengan potongan gambar setiap baris (ketik persis seperti tercetak)
   - **Nota panjang**: sampai 5 foto per nota ("+ Foto lanjutan"). Baris yang terfoto dua kali di bagian tumpang tindih dilewati otomatis.
2. **Tabel nota editable**: cocokkan baris per baris dengan foto, baris salah ditandai merah, total hitungan dibandingkan dengan total di nota. Pilih simpan ke **Toko A** atau **Toko B**
3. **Kamus alias**: nama di nota yang pernah dibetulkan (mis. `KOPI KPL API` → Kopi Kapal Api) otomatis dipetakan di nota berikutnya, plus saran produk yang mirip. Baris TOTAL terbaca otomatis sebagai total nota.
4. **Edit setelah tersimpan** (wajib alasan, stok disesuaikan sebesar selisih, revisi dicatat) dan **stock opname** (set stok ke hasil hitung fisik, wajib alasan)
5. **Sinkron** ke server (Neon Postgres + foto di Vercel Blob) saat online

Data selalu disimpan dulu di perangkat, jadi scan dan input tetap jalan tanpa internet. Antrean dikirim otomatis saat online.

## Arsitektur

```
HP / browser ──(offline: localStorage + IndexedDB)
     │  saat online
     ▼
Vercel  ── /api/pembelian  (POST, simpan pembelian)
        ── /api/foto       (POST, upload foto nota)  ──► Vercel Blob
        ── /api/pembelian-edit (POST, edit + catat revisi)
        ── /api/opname     (POST, penyesuaian stok)
        ── /api/revisi     (GET, isi sebelum/sesudah setiap edit)
        ── /api/state      (GET, stok + riwayat)
     │
     ▼
Neon Postgres: toko, produk, stok, pembelian, pembelian_item
```

| Tabel | Isi |
|---|---|
| `toko` | `A`, `B` |
| `produk` | nama, `key` unik (huruf kecil, spasi dirapikan) |
| `stok` | qty per produk per toko. Setiap produk selalu punya baris A dan B |
| `pembelian` | tanggal, supplier, toko simpan, total, `foto_url`, teks koreksi, `client_id` unik |
| `pembelian_item` | produk, nama di nota, qty, harga |
| `pembelian_revisi` | isi sebelum dan sesudah setiap edit, alasan |
| `stok_opname` | produk, toko, stok sebelum, sesudah, alasan |
| `alias_produk` | nama di nota → produk, dipelajari dari koreksi |
| `supplier` | toko grosir (saran nama, rekap belanja) |
| `stok_mutasi` | buku mutasi: setiap perubahan stok dan sumbernya; jumlahnya selalu sama dengan `stok` |
| `master_log` | jejak tindakan di menu Master |

Kolom dataset di `pembelian`: `ocr` (hasil OCR murni + posisi setiap baris) dan `ocr_gt` (teks koreksi manusia, sejajar dengan baris OCR). `pembelian_item.teks_nota` menyimpan nama barang persis seperti di nota.

`client_id` unik membuat sinkron aman diulang: pembelian yang terkirim dua kali tidak menggandakan stok.

## Coba di laptop (tanpa akun apa pun)

```powershell
npm install
npm run dev
```

Buka http://localhost:5173. `npm run dev` menjalankan Vite (React) dan API yang sama dengan produksi, memakai PGlite (Postgres di dalam Node) yang menyimpan data di folder `.data/`.

Test:

```powershell
npm test
```

## Deploy (Neon + Vercel), sekali setup

1. **Neon**: buat project di https://neon.tech, salin **connection string**-nya. Tabel dibuat **otomatis** oleh server saat request pertama (dan diperbarui otomatis setiap ada versi baru), jadi tidak perlu menjalankan SQL manual.
   Salin **connection string** (format `postgresql://...`).
2. **Vercel**: di https://vercel.com, **Add New → Project**, import repo GitHub ini, Framework Preset **Vite** (sudah diatur di `vercel.json`: build `npm run build`, output `dist`). Semua `/api/*` dilayani satu fungsi `api/index.js`.
3. **Storage → Create → Blob**, lalu hubungkan ke project. `BLOB_READ_WRITE_TOKEN` akan terisi otomatis.
4. **Settings → Environment Variables**:
   - `DATABASE_URL` = connection string Neon
   - `APP_TOKEN` = kata acak panjang (pengunci sederhana agar orang lain tidak bisa menulis data)
5. **Deploy** (atau Redeploy setelah env diisi).
6. Buka aplikasi → tombol menu (kanan bawah) → **Pengaturan**, isi **Token aplikasi** dengan nilai `APP_TOKEN`.
7. Opsional: isi `MASTER_PASSWORD` untuk membuka menu **Master data**.

Alternatif untuk langkah 1: isi `.env` (lihat `.env.example`) lalu jalankan `npm run migrate`.

## Dataset OCR

Setiap nota yang difoto dan dikoreksi per baris otomatis menjadi data training:

- foto resolusi tinggi (sisi terpanjang hingga 3000 px)
- hasil OCR murni + posisi (bbox) setiap baris + tingkat keyakinan
- teks yang benar menurut koreksi Anda, per baris

Ekspor:

```powershell
npm i -D sharp
npm run export-dataset
```

Hasilnya di folder `dataset/`: `images/`, `manifest.jsonl`, dan `tesstrain/` (potongan per baris `.png` + `.gt.txt`, format untuk melatih tesseract). Skrip juga menampilkan **CER** (persentase karakter yang salah dibaca OCR saat ini) sebagai patokan sebelum dan sesudah training.

Sumber data: Neon bila `DATABASE_URL` ada di `.env`, kalau tidak: database lokal `npm run dev` (hentikan server dev dulu).

Agar label benar: di koreksi per baris, ketik **persis seperti tercetak**, termasuk singkatan. Pembetulan nama produk dilakukan di tabel nota, bukan di teks baris.

## Mode simulasi (data latihan terpisah)

Menu **Mode simulasi** memindahkan aplikasi ke database latihan: catatan, antrean, dan foto (folder `simulasi/`) terpisah dari data asli. Selama aktif, aplikasi berwarna kuning dengan tanda **MODE SIMULASI** di atas. **Contoh nota** selalu berjalan di mode simulasi.

Setup sekali: buat branch database di Neon, lalu di Vercel isi `DATABASE_URL_SIMULASI` dengan connection string branch itu (Production dan Preview), lalu Redeploy. Tabel dibuat otomatis.

Data simulasi bisa dikosongkan dari **Master data → Kosongkan data simulasi** (wajib mengetik `HAPUS SEMUA`). Tombol ini hanya muncul di mode simulasi; database utama tidak bisa dikosongkan dari aplikasi.

## Menu Master (khusus pemilik)

Menu **Master data** menampilkan semua tabel database (produk, mutasi stok, pembelian, item, supplier, revisi, opname, alias, log) dengan pencarian, halaman, dan unduh CSV. Di tabel produk ada tombol **Gabung** (menyatukan produk duplikat beserta stok dan riwayatnya; nama lama menjadi alias) dan **Arsip**.

Aktifkan dengan mengisi `MASTER_PASSWORD` di Vercel → Settings → Environment Variables, lalu Redeploy. Pakai password panjang. Password dicek di server; aplikasi hanya menyimpan token sesi 12 jam yang hilang saat tab ditutup. Di server lokal (`npm run dev`) password uji bawaannya `master-lokal`.

## Contoh nota

Menu **Contoh nota** berisi 4 foto nota simulasi (`samples/`) untuk mencoba OCR: format dua baris, singkatan, satuan dengan tanda @, dan foto redup. Tidak ada yang tersimpan sampai Anda menekan Simpan. Buat ulang dengan `node scripts/gen-samples.js` (butuh `npm i -D sharp`).

## Pasang di HP (PWA)

Aplikasi bisa dipasang seperti aplikasi biasa, tanpa toko aplikasi:

- **Android / Chrome / Edge**: tombol **Pasang** muncul di pojok kanan atas, atau menu browser → *Instal aplikasi*.
- **iPhone / iPad**: di Safari, ketuk **Bagikan** → **Tambahkan ke Layar Utama**.

Setelah dipasang, aplikasi terbuka tanpa tampilan browser, tetap bisa dibuka saat offline, dan mesin OCR tersimpan setelah dipakai sekali.

## Memantau server

`GET /api/health` (tanpa token) menampilkan versi commit yang sedang berjalan, status database, dan apakah penyimpanan foto sudah diatur. Versi juga tampil di tab **Stok → Server**.

## Keamanan

- `APP_TOKEN` hanya pengunci sederhana, bukan login per pengguna. Siapa pun yang tahu token bisa menulis data.
- Foto nota disimpan di Blob dengan akses **public** dan nama acak. Siapa pun yang punya link bisa membukanya.
- Jangan commit `.env`. Ganti password Neon dan `APP_TOKEN` kalau pernah terkirim ke tempat lain.

## Batasan

- OCR memuat tesseract.js dari CDN, jadi perlu internet sekali untuk mengunduhnya.
- Parser mengenali pola `Nama qty x harga`. Baris lain ditandai error dan perlu dikoreksi.
- Belum ada edit atau hapus pembelian.
