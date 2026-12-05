# Migrasi ke Next.js (cabang `feat/framework-nextjs`)

Status: **fondasi saja**. Cabang ini belum menggantikan aplikasi di `main`. Deploy Vercel untuk cabang ini dimatikan (`vercel.json`), jadi tidak ada preview yang menyentuh database.

## Stack dan alasan

| Bagian | Pilihan | Alasan singkat |
|---|---|---|
| Framework | Next.js 16, App Router, TypeScript strict | Satu proyek untuk UI dan API, cocok dengan Vercel |
| Styling | Tailwind 4 | Sudah dipakai di beberapa tempat, cepat untuk tema terang/gelap |
| Komponen | Card, PageLayout dibuat sendiri (sementara) | shadcn/Radix **belum** dipasang, lihat checklist |
| Tema | next-themes | Light/dark, mengikuti sistem |
| Data | TanStack Query | Cache dan status loading. Baru dipakai di beranda |
| Validasi | Zod (dipakai ulang dari `core.js` lewat JS, belum diganti) | Satu sumber aturan |
| Database | Drizzle (skema saja) + `@neondatabase/serverless` + PGlite (test) | Skema Drizzle identik dengan `db/schema.sql` dan diuji |
| Tulis data | SQL mentah atomik (`src/legacy/server/repo.js`) | Menjaga `client_id` dan invariant `stok_mutasi = stok.qty` |
| Tes | Vitest | Test lama dipindah dan tetap hijau |

Tidak dipakai di tahap ini: Serwist (PWA), react-hook-form, tesseract.js (OCR), shadcn/ui. Semuanya ada di checklist.

## Peta folder

```
src/
  app/
    layout.tsx, page.tsx          beranda (sementara)
    api/[...path]/route.ts        SATU fungsi Vercel untuk semua /api/*
    catat, stok, pindah, opname, laporan, master, bantuan, pengaturan/   stub
  components/
    providers.tsx                 tema + TanStack Query
    app-shell.tsx                 PageLayout (header, judul, kembali)
    ui/card.tsx                   Card dan StatCard
  server/
    db/schema.ts                  Drizzle, sama dengan db/schema.sql
    system/mode.ts                helper mode utama/simulasi (belum dipakai route)
  legacy/                         logika lama, dipakai ulang tanpa perubahan
    core.js, sync.js
    server/ (handlers, repo, master, migrate, routes, deps, neon, http, schema)
tests/                            Vitest (test lama + schema-drizzle)
db/schema.sql                     sumber kebenaran skema (tidak diubah)
```

Yang masih di root (`index.html`, `app.js`, `styles.css`, `sw.js`, dll.) adalah **frontend lama**. Dibiarkan sebagai referensi sampai halamannya dipindah, lalu dihapus.

Pemisahan per modul (`src/server/modules/<domain>/`: master, scanner, operasional, laporan, system) **belum dikerjakan**. Saat ini semua endpoint masih lewat router lama, satu catch-all.

## Batas Vercel Hobby (12 fungsi)

`next build` hanya menghasilkan **satu** fungsi server untuk API: `ƒ /api/[...path]`. Halaman lain statis (`○`). Jadi batas 12 fungsi aman. Saat modul dipisah, tiap route baru tetap harus lewat satu catch-all, atau jumlah `route.ts` dijaga di bawah 12 (dicek oleh `tests/routes.test.js`).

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
- [x] Batalkan pembelian: logika ada, test lulus
- [ ] Retur ke supplier (fitur baru, belum ada di versi lama)
- [ ] Status pembayaran / utang (fitur baru)
- [ ] Biaya tambahan per nota (fitur baru)

### 2. Stok Toko A / Toko B
- [x] Stok per toko + buku mutasi: logika + test
- [ ] Stock opname: logika ada, UI belum
- [ ] Gabung produk, arsip: logika ada (master), UI belum
- [ ] Pindah stok A ↔ B: logika ada, UI belum
- [ ] Detail produk (riwayat, harga terakhir, rata-rata): logika ada, UI belum
- [x] Batas minimum + "perlu kulak": logika + test, UI belum
- [ ] Barang keluar, rusak/hilang, satuan per kemasan, kartu stok, stok per tanggal: belum (fitur baru)

### 3. Monitor aset dan laporan
- [ ] Laporan pengeluaran + CSV: logika ada (`rekapPengeluaran`), UI belum
- [ ] Master data berpassword: logika ada (`master.js`), UI belum
- [ ] Nilai stok per toko: logika ada (`nilaiStok`), UI belum
- [ ] Peringatan kenaikan harga, ringkasan bulanan, aset non-stok: belum

### 4. Aplikasi dan pengguna
- [ ] PWA (Serwist, offline, pasang di HP): belum
- [ ] Beranda, bantuan, contoh nota: beranda sementara saja
- [x] Mode simulasi (header `x-kulak-mode`): logika + test; UI belum
- [ ] Dataset OCR + ekspor: skrip lama di `scripts/`, belum dicek ulang
- [ ] Login per orang, notifikasi: belum

### Komponen bersama yang diminta
- [x] PageLayout dan Card/StatCard (dipakai di beranda dan stub)
- [ ] Menu tombol mengambang yang bisa digeser (satu Sheet/Dropdown)
- [ ] DataTable, FormDialog, ConfirmDialog
- [ ] shadcn/ui (Radix) untuk Dialog, Sheet, Tabs, Table, Form, Toast

## Tes

`npm test` (Vitest): semua test lama dipindah ke `tests/` dan lulus, ditambah `schema-drizzle.test.ts` yang mengecek skema Drizzle sama dengan `db/schema.sql`. Test memakai PGlite, jadi tidak butuh Neon.

## Cara menjalankan lokal

```powershell
npm install
npm test
npm run build
npm run dev
```

Catatan: `npm run dev` (Next) **belum** punya database lokal. Route `/api/*` memerlukan `DATABASE_URL`, jadi beranda akan menampilkan "Gagal" untuk server. Untuk mencoba API lengkap dengan PGlite, pakai server lama: `npm run dev:legacy` (http://localhost:5173). Menyambungkan PGlite ke Next dev adalah langkah berikutnya.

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
