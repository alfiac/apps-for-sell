# Migrasi ke Next.js (cabang `feat/framework-nextjs`)

Status: **fondasi + backend per modul + komponen bersama + halaman beranda, stok, master, pengaturan**. Cabang ini belum menggantikan aplikasi di `main`. Deploy Vercel untuk cabang ini dimatikan (`vercel.json`), jadi tidak ada preview yang menyentuh database.

## Stack dan alasan

| Bagian | Pilihan | Alasan singkat |
|---|---|---|
| Framework | Next.js 16, App Router, TypeScript strict | Satu proyek untuk UI dan API, cocok dengan Vercel |
| Styling | Tailwind 4 | Sudah dipakai di beberapa tempat, cepat untuk tema terang/gelap |
| Komponen | Gaya shadcn/ui di atas Radix (`radix-ui`), `class-variance-authority`, `tailwind-merge`, toast `sonner` | Dialog, sheet menu, tombol, tabel bersama |
| Tema | next-themes | Light/dark, mengikuti sistem |
| Data | TanStack Query | Cache per mode, mutasi (batal, batas), invalidasi setelah simpan |
| Validasi | Zod (dipakai ulang dari `core.js` lewat JS, belum diganti) | Satu sumber aturan |
| Database | Drizzle (skema saja) + `@neondatabase/serverless` + PGlite (test) | Skema Drizzle identik dengan `db/schema.sql` dan diuji |
| Tulis data | SQL mentah atomik (`src/legacy/server/repo.js`) | Menjaga `client_id` dan invariant `stok_mutasi = stok.qty` |
| Tes | Vitest | Test lama dipindah dan tetap hijau |

Belum dipakai: Serwist (PWA), react-hook-form, tesseract.js (OCR). Ada di checklist.

## Peta folder

```
src/
  app/
    layout.tsx                    Providers + tombol menu mengambang + toast (semua halaman)
    page.tsx                      beranda: status server, nilai stok, perlu kulak, menu
    stok/                         stok per toko, detail produk + batas minimum, riwayat + batalkan
    master/                       login master, GET per tabel, cari, halaman, kosongkan (simulasi)
    pengaturan/                   token aplikasi, mode data asli/simulasi
    catat, pindah, opname, laporan, bantuan/   belum dipindah (backend sudah siap)
    api/[...path]/route.ts        SATU fungsi Vercel untuk semua /api/*
  components/
    app-shell.tsx                 PageLayout: header, judul, kembali, banner simulasi
    fab-menu.tsx                  satu menu mengambang (bisa digeser) + pilihan tema
    form-dialog.tsx               satu dialog formulir untuk semua form kecil
    confirm-dialog.tsx            satu dialog konfirmasi (alasan / ketik "HAPUS SEMUA")
    ui/ card, button, input, dialog, data-table
  lib/
    api.ts                        klien API (token, mode, token master)
    menu.ts                       SATU daftar menu (menu mengambang dan beranda)
    use-stok.ts                   data stok dari server lewat TanStack Query
  server/
    router.ts                     /api/<modul>/<path> ke modul; path lama tetap dilayani
    context.ts                    handler per mode: Neon (produksi) atau PGlite lokal (next dev)
    modules/
      system/      GET  /api/system/health
      master/      POST /api/master/login · GET /api/master/<tabel> · POST /api/master/aksi
      scanner/     POST /api/scanner/foto · GET /api/scanner/foto/lihat · POST /api/scanner/foto/susulan
      operasional/ GET  /api/operasional/state · POST pembelian, pembelian/edit, pembelian/batal,
                   opname, pindah, batas · GET pembelian/revisi
      laporan/     GET  /api/laporan/pengeluaran?dari=&sampai=
    db/schema.ts                  Drizzle, sama dengan db/schema.sql
    system/mode.ts, dev-db.ts     mode utama/simulasi; database + foto lokal untuk next dev
  legacy/                         logika lama (core.js, sync.js, server/*), dipakai ulang oleh modul
tests/                            Vitest (test lama + schema-drizzle + modules)
db/schema.sql                     sumber kebenaran skema (tidak diubah)
```

Yang masih di root (`index.html`, `app.js`, `styles.css`, `sw.js`, dll.) adalah **frontend lama**. Dibiarkan sebagai referensi sampai halamannya dipindah, lalu dihapus.

Path API lama yang datar (`/api/state`, `/api/pembelian`, `/api/pembelian-batal`, ...) tetap dilayani, supaya antrean offline di HP dari versi lama tetap terkirim setelah beralih.

## Batas Vercel Hobby (12 fungsi)

`next build` hanya menghasilkan **satu** fungsi server untuk API: `ƒ /api/[...path]`. Halaman lain statis (`○`). Jadi batas 12 fungsi aman. Saat modul dipisah, tiap route baru tetap harus lewat satu catch-all, atau jumlah `route.ts` dijaga di bawah 12 (dicek oleh `tests/modules.test.ts`: hanya satu `route.ts` di `src/app`).

## Status checklist (mengikuti ROADMAP.md)

Keterangan: **logika** = sudah ada di `src/legacy` dan dipanggil lewat API. **UI** = halaman Next.js sudah dibuat.

### 1. Pembelian / kulakan
- [ ] Foto nota (kamera / pilih gambar): UI belum
- [ ] Nota panjang sampai 5 foto: logika ada, UI belum
- [ ] OCR di HP (tesseract.js di client): belum
- [x] Parser format nota: logika ada (`core.js`), test lulus
- [x] Cek qty × harga, total nota: logika ada, test lulus
- [ ] Tabel nota editable, saran produk, kamus alias: UI belum
- [ ] Supplier + saran nama: UI belum
- [x] Edit pembelian dengan alasan dan revisi: logika ada, test lulus
- [ ] Offline (localStorage/IndexedDB + antrean): `sync.js` ada, port TS dan Serwist belum
- [ ] Peringatan tanggal nota: UI belum
- [x] Batalkan pembelian: logika + UI (Stok & riwayat), dicek di browser
- [ ] Retur ke supplier (fitur baru, belum ada di versi lama)
- [ ] Status pembayaran / utang (fitur baru)
- [ ] Biaya tambahan per nota (fitur baru)

### 2. Stok Toko A / Toko B
- [x] Stok per toko + buku mutasi: logika + test
- [ ] Stock opname: logika ada, UI belum
- [ ] Gabung produk, arsip: logika ada (master), UI belum
- [ ] Pindah stok A ↔ B: logika ada, UI belum
- [x] Detail produk (riwayat, harga terakhir, rata-rata): UI di Stok
- [x] Batas minimum + "perlu kulak": UI di Stok (detail) dan beranda
- [ ] Barang keluar, rusak/hilang, satuan per kemasan, kartu stok, stok per tanggal: belum (fitur baru)

### 3. Monitor aset dan laporan
- [ ] Laporan pengeluaran + CSV: logika ada (`rekapPengeluaran`), UI belum
- [x] Master data berpassword: GET per tabel, cari, halaman, kosongkan (simulasi). Tombol gabung/arsip produk belum
- [x] Nilai stok per toko: kartu di beranda (harga terakhir)
- [ ] Peringatan kenaikan harga, ringkasan bulanan, aset non-stok: belum

### 4. Aplikasi dan pengguna
- [ ] PWA (Serwist, offline, pasang di HP): belum
- [ ] Beranda sudah; bantuan dan contoh nota belum
- [x] Mode simulasi (header `x-kulak-mode`): pilihan di Pengaturan + banner di semua halaman
- [ ] Dataset OCR + ekspor: skrip lama di `scripts/`, belum dicek ulang
- [ ] Login per orang, notifikasi: belum

### Komponen bersama yang diminta
- [x] PageLayout dan Card/StatCard (semua halaman)
- [x] Menu tombol mengambang yang bisa digeser (satu sheet, satu daftar menu)
- [x] DataTable, FormDialog, ConfirmDialog
- [x] Komponen gaya shadcn/ui di atas Radix, toast sonner
- [ ] react-hook-form + zod di form besar (catat pembelian)

## Tes

`npm test` (Vitest): semua test lama dipindah ke `tests/` dan lulus, ditambah `schema-drizzle.test.ts` yang mengecek skema Drizzle sama dengan `db/schema.sql`. Test memakai PGlite, jadi tidak butuh Neon.

## Cara menjalankan lokal

```powershell
npm install
npm test
npm run build
npm run dev
```

`npm run dev` tanpa `DATABASE_URL` memakai database lokal PGlite di `.data/pg` dan `.data/pg-simulasi`, sama seperti server lama. Password master lokal: `master-lokal`. Foto disimpan di `.data/foto`. Di produksi (Vercel) jalur ini tidak dipakai.

Catatan: halaman baru mengirim data langsung ke server (online). Antrean offline (`sync.js`) belum disambungkan ke halaman baru.

Jangan jalankan `drizzle-kit push` atau `migrate` ke database nyata dari cabang ini.

## Langkah nanti untuk beralih di Vercel (belum dilakukan)

1. Di Vercel, Framework Preset: ubah dari **Other** ke **Next.js**. Kosongkan Output Directory.
2. Env yang tetap dipakai: `DATABASE_URL`, `DATABASE_URL_SIMULASI`, `APP_TOKEN`, `MASTER_PASSWORD`, `BLOB_STORE_ID` (OIDC) atau `BLOB_READ_WRITE_TOKEN`. Tidak ada env baru.
3. Hapus `vercel.json` `deploymentEnabled: false` **hanya** setelah cabang siap, lalu buka preview dulu (deploy cabang ini), cek beranda, catat pembelian di mode simulasi, dan cek foto.
4. Baru merge ke `main` setelah preview lolos. Sampai itu, `main` tetap dengan frontend lama.

## Pro dan kontra pendekatan ini (Next.js satu proyek)

- Pro: satu repo, satu deploy, API dan UI dalam satu tempat, route group dan layout bersama.
- Pro: logika lama dipakai ulang sehingga perilaku tidak berubah.
- Kontra: Next.js lebih berat dari SPA. Build dan cold start lebih lambat.
- Kontra: sebagian kode masih JavaScript (`src/legacy`), belum TypeScript.
- Kontra: PWA dan offline dengan Next butuh Serwist yang tetap perlu diuji di HP.

## Alternatif: backend terpisah (Hono) + SPA (Vite + React)

- Backend Hono di Vercel (satu fungsi per domain atau satu app), frontend Vite React statis.
- Pro: frontend ringan, PWA lebih mudah dengan Vite PWA plugin, backend tipis.
- Kontra: dua proyek, dua deploy, CORS dan token harus diatur, dan ada dua build untuk dijaga.
- Kapan dipilih: bila kebutuhan SSR atau fitur Next tidak dipakai sama sekali. Untuk aplikasi ini, Next tetap cukup karena hampir semuanya interaktif di sisi klien.
