# Panduan melanjutkan Kulak Stok (React saja)

File ini dibaca otomatis oleh Claude di setiap sesi baru. Manusia juga bisa memakainya sebagai pegangan.

## Aturan utama

- **Framework: Vite + React 19 + TypeScript. Semua pekerjaan baru di sini.**
- **Jangan pakai Next.js.** Cabang `feat/framework-nextjs` dan `feat/nextjs-sqlite` (PR #1) sudah tidak dilanjutkan. Jangan ambil kode dari sana, jangan tambah dependency `next`.
- Pilih yang **ringan**: aplikasi dipakai di HP dan harus jalan offline. Halaman berat dimuat saat dibuka (`lazy()` di `src/App.tsx`). Sebelum menambah library baru, cek dulu apakah yang sudah ada (Radix, Tailwind, Zustand, TanStack Query, lucide, sonner) bisa dipakai.
- API tetap **satu fungsi Vercel** (`api/index.js`), karena paket Hobby dibatasi 12 fungsi. Endpoint baru ditambahkan sebagai rute modul, bukan file baru di `api/`.
- Path API lama (`/api/state`, `/api/pembelian`, ...) dan kunci localStorage (`kulak-db-v1`, `kulak-token`, `kulak-mode`) **jangan diubah**, supaya antrean offline di HP versi lama tetap terkirim.

## Cabang

| Cabang | Status |
|---|---|
| `feat/framework-react` | **Cabang kerja utama.** Basis semua fitur baru sampai di-merge ke `main` |
| `main` | Versi lama (HTML/JS, v0.12) yang sedang jalan di Vercel produksi |
| `feat/framework-nextjs`, `feat/nextjs-sqlite` | Ditinggalkan, jangan dilanjutkan |

Fitur baru dibuat di cabang `feat/react-<nama-fitur>` dari `feat/framework-react`, lalu PR ke `feat/framework-react`. Setelah cabang React lolos uji preview (lihat `MIGRASI.md` bagian "Langkah beralih di Vercel"), `feat/framework-react` di-merge ke `main`.

## Stack singkat

React 19 + TS strict · Vite 7 · React Router 7 · Zustand (data di HP + antrean offline) · TanStack Query (data online) · Radix UI + Tailwind 4 (gaya shadcn) · tesseract.js (OCR, dimuat saat memotret) · vite-plugin-pwa · Neon Postgres + Vercel Blob · Drizzle (skema) · Vitest + PGlite (tes).

Detail lengkap dan peta folder: `MIGRASI.md`. Checklist fitur: `ROADMAP.md`.

## Toko dinamis

Toko tidak lagi hanya A dan B: tabel `toko` (kode tetap, nama bisa diubah, `aktif`) dikelola di Master data. Daftar toko ikut `state.toko` ke `db.toko` di HP; pakai `useToko()` (`src/lib/toko.ts`) untuk nama dan pilihan toko, jangan menulis "Toko A"/"Toko B" langsung. Stok dan batas per toko berbentuk `{ [kode]: angka }`. `pembelian_item.alokasi` (jsonb, kode→qty; null = semua ke toko utama nota) dipakai SAVE/EDIT/BATAL dan laporan per toko; helpernya `rapikanAlokasi`/`bagiToko` di `core.js`. Server menolak toko yang tidak ada atau diarsipkan (`cekToko` di handlers).

## Status pembayaran dan utang

`pembelian.bayar` ('lunas' | 'tempo') adalah status sekarang; `jatuh_tempo` diisi untuk nota tempo, `lunas_pada` saat ditandai lunas (jatuh tempo lama tetap sebagai jejak). Setiap perubahan lewat `POST pembelian/bayar` tercatat di `pembelian_bayar` (client_id unik). `GET state` mengirim `utang` (semua nota tempo belum lunas, tidak dibatasi 200 riwayat); di HP pakai `daftarUtang(db, hariLokal())` dari `core.js`, jangan menjumlah `db.pembelian` sendiri. Tanggal jatuh tempo dibandingkan dengan `hariLokal()` (`src/lib/utils.ts`), bukan `hariIni()` (UTC).

## Satuan dan kemasan

Stok, pembelian, opname, dan mutasi **selalu dalam satuan dasar** (`produk.satuan`, mis. bks). `produk.kemasan` + `produk.isi` = satu kemasan besar (1 dus = 40 bks), diatur lewat `POST satuan` (antrean `satuan`, aman dikirim ulang). Konversi dus → satuan dasar terjadi di tabel nota (`konversiKemasan`, `kemasanDiTeks` di `core.js`) sebelum disimpan, jadi server tidak pernah menerima qty dalam kemasan. Untuk menampilkan stok dalam kemasan pakai `formatKemasan(qty, produk)`, jangan menghitung sendiri.

## Cara menambah fitur (urutan)

1. **Validasi** payload di `src/legacy/core.js` (pola `validateXxxPayload`), plus tipenya di `core.d.ts`.
2. **Skema** bila perlu tabel/kolom: `db/schema.sql` lalu `src/server/db/schema.ts` (Drizzle) harus tetap identik (dicek `tests/schema-drizzle.test.ts`). Migrasi di `src/legacy/server/migrate.js` harus aman dijalankan ulang.
3. **Simpan/ambil data** di `src/legacy/server/repo.js`, dalam satu transaksi. Setiap perubahan stok wajib tercatat di `stok_mutasi`.
4. **Handler** di `src/legacy/server/handlers.js`, lalu daftarkan rute di `src/server/modules/<modul>/routes.js`.
5. **Aksi di HP** di `src/lib/store.ts` (masuk antrean offline dengan `clientId` unik) atau, bila perlu online saja, query TanStack lewat `src/lib/api.ts`.
6. **Tampilan**: halaman di `src/pages/`, dialog dipakai ulang dari `src/components/` (`form-dialog`, `confirm-dialog`, `stok-dialogs`). Pakai `PageLayout` dari `app-shell.tsx`. Tambahkan teks bantuan di `src/lib/bantuan-isi.js`.
7. **Tes** di `tests/<fitur>.test.js` memakai PGlite (contoh: `tests/kartu-stok.test.js`, `tests/keluar.test.js`).
8. Centang item di `ROADMAP.md` dan perbarui `MIGRASI.md` bila ada endpoint baru.

## Sebelum push

```powershell
npm install
npm test
npm run build      # tsc --noEmit + vite build
npm run dev        # cek di browser, pakai mode simulasi
```

`npm run dev` tanpa `.env` memakai PGlite lokal di `.data/`. Password master lokal: `master-lokal`.

Bila lingkungan tidak punya internet (tidak bisa `npm install`), tulis di deskripsi PR bahwa tes dan build belum dijalankan.

## Aturan performa (HP kelas bawah)

- **Data lokal = referensi baru setiap berubah.** Fungsi di `core.js` mengubah db di tempat; `ubah()` dan `runSync()` di `store.ts` lalu memanggil `salinDb()` (`src/lib/salin-db.js`). Jadi komponen cukup memilih `useKulak((s) => s.db)` atau bagian lain (`s.db.pembelian`), dan `useMemo(..., [db])` aman dipakai. Jangan menambah aksi store yang mengubah db tanpa lewat `ubah()`.
- **Hitungan yang memindai semua pembelian** (`hitungNilai`, `hitungKulak`, `belanjaBulanIni`, `cekHarga`, `bestMatch`) dibungkus `useMemo` atau cache. Di `nota.tsx`, cek harga di-cache per (produk, harga) dan saran produk mirip per nama, supaya mengetik di satu baris tidak menghitung ulang semua baris.
- **Pilih bagian store yang dipakai saja.** Untuk beberapa field sekaligus pakai `useShallow` (`zustand/react/shallow`), jangan `useNota()` tanpa pemilih. Status yang sering berubah (kemajuan OCR) diletakkan di komponen kecil sendiri (`StatusOcr` di `catat.tsx`).
- **Bundle awal kecil.** Halaman berat lewat `lazy()`. `tesseract.js` dan `pra-ocr.js` di-`import()` saat memotret, bukan di bagian atas file, karena `useNota` juga dipakai Beranda dan Stok. Library dipisah ke chunk `vendor-react`, `vendor-radix`, `vendor-data` (`vite.config.ts`), jadi update aplikasi tidak memaksa HP mengunduh ulang library.
- Komponen jangan didefinisikan di dalam komponen lain (contoh lama: `Tile` di Beranda), karena React membongkar dan memasangnya ulang setiap render.

## Fokus pemilik

**Pembacaan nota dan harga harus maksimal.** Logikanya ada di `src/legacy/core.js` (`rapikanAngka`, `parseLine`, `rowsFromLines`, `parseDiskon`, `detectTotal`, `cekHarga`, `cariSelisih`) dan tampil di `src/pages/nota.tsx`. Setiap perbaikan parser wajib ditambah contoh di `tests/nota-harga.test.js`, `tests/dua-baris.test.js`, atau sebagai variasi baru di `tests/fixtures/nota-variasi.json`, dan tidak boleh merusak nama barang (contoh: `B29`, `SOS`).

Pembacaan nota **offline** (tesseract.js + `src/lib/pra-ocr.js` untuk merapikan foto redup + parser). Hasil uji dan pilihan online/offline: `docs/UJI-NOTA.md`. Uji OCR sungguhan: `bash scripts/uji-ocr/jalankan.sh` (butuh tesseract + Python). Jangan ubah foto jadi hitam-putih (threshold) sebelum OCR: di uji, hasilnya turun.

Ide lanjutan untuk nota dan harga (belum dikerjakan):
- Simpan koreksi angka yang sering terjadi per supplier (format nota tiap grosir beda).
- Tandai baris dengan `conf` (keyakinan OCR) rendah di tabel.
- Tombol "Baca dengan AI (online)" sebagai cadangan untuk nota tulisan tangan (lihat `docs/UJI-NOTA.md`).
- Diskon tingkat nota (setelah SUBTOTAL) dibagi rata ke barang.
- Grafik riwayat harga per produk di detail produk.

## Pekerjaan berikutnya (urutan disarankan)

1. **Uji preview Vercel cabang React**, lalu merge ke `main` (langkah ada di `MIGRASI.md`). Cek juga di HP sungguhan: kamera, pasang PWA, offline lalu online.
2. **Tutup PR #1** (`feat/nextjs-sqlite`) dengan catatan "diganti oleh feat/framework-react".
3. Barang keluar / penjualan (stok berkurang karena terjual). Catatan: perlu jenis baru di `stok_mutasi_jenis_check` (DROP/ADD CONSTRAINT), jadi tidak dikerjakan oleh run otomatis yang hanya boleh ADD COLUMN / CREATE TABLE.
4. Retur ke supplier (perlu jenis mutasi baru juga, lihat poin 3).
5. ~~Satuan dan isi per kemasan~~ (selesai 8 Des 2026, menunggu merge). Lanjutan: beberapa kemasan per produk (pak dan dus), harga jual per kemasan.
6. Biaya tambahan per nota (ongkir, diskon) dibagi ke barang.
7. Login per orang dan jejak siapa mengubah apa.

## Cara kerja dengan pemilik repo

- Pemilik ingin **selalu diberi cara lain** (alternatif) di akhir setiap jawaban atau usulan.
- Jangan merge ke `main` tanpa konfirmasi pemilik.
- Bahasa: Indonesia.
