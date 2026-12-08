# Migrasi ke React (cabang `feat/framework-react`)

Status: **semua halaman sudah dipindah** dan dicek di browser lokal. Cabang ini belum menggantikan `main`. Deploy Vercel untuk cabang ini dimatikan (`vercel.json` → `git.deploymentEnabled: false`), jadi belum ada preview yang menyentuh database asli.

Cabang `feat/framework-nextjs` (percobaan Next.js) tidak dilanjutkan. Alasannya ada di bagian **Kenapa Vite + React** di bawah.

## Stack

| Bagian | Pilihan |
|---|---|
| UI | React 19 + TypeScript strict, dibangun dengan Vite |
| Halaman | React Router (halaman berat dimuat saat dibuka: OCR, master, laporan) |
| Data di HP | Zustand (`lib/store.ts`): db lokal + antrean offline, sinkron memakai `sync.js` lama |
| Data online | TanStack Query: laporan, master, revisi, health |
| Komponen | Radix UI (gaya shadcn/ui), Tailwind 4, ikon lucide, toast sonner |
| OCR | tesseract.js 5.1.1 dari npm, dimuat saat memotret saja |
| PWA | vite-plugin-pwa (Workbox): bisa dipasang, offline, mesin OCR dan contoh nota di-cache |
| API | satu fungsi Vercel `api/index.js` → `src/server/router.js` → modul |
| Tes | Vitest (semua tes lama + tes modul dan rewrite Vercel) |

## Peta folder

```
api/index.js                      SATU fungsi Vercel untuk semua /api/*
src/
  main.tsx, App.tsx               entry, daftar halaman, layout (menu mengambang, bantuan, toast)
  pages/                          beranda, catat (foto+OCR), nota (tabel), stok, pindah, opname,
                                  laporan, utang (utang supplier), master, bantuan, pengaturan
  components/
    app-shell.tsx                 PageLayout: banner simulasi, judul, tombol ?, status sinkron
    fab-menu.tsx                  satu menu mengambang (bisa digeser) + tema
    form-dialog.tsx               satu dialog formulir (batas, pindah, opname, login, gabung)
    confirm-dialog.tsx            satu dialog konfirmasi (alasan / ketik "HAPUS SEMUA")
    stok-dialogs.tsx              dialog pindah, sesuaikan, detail produk (dipakai beberapa halaman)
    bayar-dialog.tsx              dialog status pembayaran nota (tandai lunas, jadikan tempo, ubah jatuh tempo)
    ui/ card, button, input, dialog, data-table, seg (pilihan + chip)
  lib/
    store.ts                      data di HP + antrean + semua aksi (simpan, edit, batal, ...)
    nota.ts                       nota yang sedang diinput: foto, OCR per baris, tabel
    salin-db.js                   salinan db setelah berubah (supaya tampilan ikut ter-render)
    pra-ocr.js                    rapikan foto redup sebelum OCR (dimuat saat memotret)
    api.ts, idb.ts, hitung.ts, menu.ts, tampilan.ts, bantuan-isi.js, utils.ts
  server/
    router.js                     /api/<modul>/<path>; path lama tetap dilayani
    modules/                      system · master · scanner · operasional · laporan
    dev-db.js                     PGlite + foto lokal untuk npm run dev
  legacy/                         logika lama yang teruji (core.js, sync.js, server/*), dipakai ulang
public/                           icons, contoh nota (samples), manifest
```

## API per modul

| Modul | Endpoint |
|---|---|
| system | `GET /api/system/health` |
| master | `POST /api/master/login` · `GET /api/master/<tabel>` · `POST /api/master/aksi` |
| scanner | `POST /api/scanner/foto` · `GET /api/scanner/foto/lihat` · `POST /api/scanner/foto/susulan` |
| operasional | `GET /api/operasional/state` (berisi `utang`: semua nota tempo belum lunas; produk berisi `satuan`, `kemasan`, `isi`) · `POST pembelian`, `pembelian/edit`, `pembelian/batal`, `pembelian/bayar`, `opname`, `pindah`, `keluar`, `batas`, `satuan` · `GET pembelian/revisi`, `kartu-stok` |
| laporan | `GET /api/laporan/pengeluaran?dari=&sampai=` |

Path lama (`/api/state`, `/api/pembelian`, ...) tetap jalan, supaya antrean offline di HP dari versi lama terkirim setelah beralih. Antrean memakai kunci localStorage yang sama (`kulak-db-v1`, `kulak-token`, `kulak-mode`, dan seterusnya), jadi data di HP ikut pindah.

Di Vercel, `vercel.json` menulis ulang `/api/<path>` ke `/api?__path=<path>` (satu fungsi), dan halaman lain ke `index.html`. Ini dicek di `tests/modules.test.ts`, tapi **belum dicoba di Vercel sungguhan** karena deploy cabang ini dimatikan.

## Yang sudah dicek di browser (lokal, mode simulasi)

- Contoh nota panjang (2 foto): OCR asli jalan, 3 baris tumpang tindih dilewati, 14 barang dan total Rp 1.262.300 terbaca sesuai contoh.
- Simpan: tersinkron, 2 foto terunggah, antrean kosong.
- Pindah stok A→B, laporan (grafik, per toko, supplier), master (GET per tabel).
- Edit dengan alasan wajib, peringatan selisih nota, lihat revisi.
- Tema terang dan gelap, ukuran HP, bantuan otomatis sekali per halaman.

Belum dicoba di HP sungguhan: kamera, pasang PWA, dan offline lalu online lagi.

## Checklist fitur (ROADMAP.md)

Semua fitur yang ada di `main` sudah dipindah: foto, galeri, multi-foto, OCR per baris, ketik manual, tabel editable (saran mirip, saran harga, alias, supplier), peringatan tanggal/opname, edit + revisi, batalkan, antrean offline + foto susulan, stok A/B, opname, pindah, detail produk, batas minimum + perlu kulak, nilai stok (terakhir/rata-rata), laporan + CSV, master (cari, halaman, CSV, gabung, arsip, kosongkan simulasi), mode simulasi, contoh nota, bantuan, pengaturan (token, mode, teks, tema, posisi menu, pasang).

Ditambah di cabang ini (belum ada di `main`): nota dua baris lebih tahan salah baca OCR (baris kosong, titik dan tanda kutip nyasar, qty tanpa x) dan peringatan harga beli naik (batas 5% / 10% / 20% / mati di Pengaturan, tampil di tabel nota dan saat simpan), serta barang rusak / hilang (tombol di detail produk, tabel `stok_keluar`, jenis mutasi `keluar`), dan kartu stok per produk (`GET /api/operasional/kartu-stok`, tombol di detail produk), serta pembacaan nota dan harga yang lebih teliti: angka salah baca dirapikan, diskon per barang, saran qty, cek harga per baris (terakhir, termurah, naik/turun, curiga salah baca), dan pelacak selisih total nota (`cekHarga`, `cariSelisih`, `parseDiskon` di `core.js`, tes di `tests/nota-harga.test.js`). Ditambah perapian foto redup sebelum OCR (`src/lib/pra-ocr.js`), format nota tambahan, dan 16 variasi nota sebagai tes (`tests/nota-variasi.test.js`, hasil uji di `docs/UJI-NOTA.md`). Semua jalan di HP tanpa endpoint baru.

Ditambah status pembayaran nota (lunas / tempo + jatuh tempo) dan halaman Utang supplier (`/utang`): endpoint `POST /api/operasional/pembelian/bayar` (path lama `/api/pembelian-bayar`, jenis antrean `bayar`), kolom `pembelian.bayar`, `jatuh_tempo`, `lunas_pada`, dan tabel jejak `pembelian_bayar` (skema v0.14, hanya ADD COLUMN / CREATE TABLE). Antrean pembelian dari versi lama tanpa field `bayar` dianggap lunas.

Ditambah satuan dan isi per kemasan: endpoint `POST /api/operasional/satuan` (path lama `/api/satuan`, jenis antrean `satuan`), kolom `produk.satuan`, `kemasan`, `isi` (skema v0.15, hanya ADD COLUMN). Stok tetap dalam satuan dasar; konversi dus → satuan dasar terjadi di tabel nota sebelum disimpan, jadi payload pembelian tidak berubah.

Fitur baru di ROADMAP yang belum: retur, barang keluar / penjualan, stok per tanggal, dan seterusnya.

## Cara menjalankan

```powershell
npm install
npm run dev
npm test
npm run build
```

`npm run dev` tanpa `.env` memakai PGlite di `.data/`. Password master lokal: `master-lokal`.

## Langkah beralih di Vercel (belum dilakukan)

1. Hapus `"git": { "deploymentEnabled": false }` dari `vercel.json` di cabang ini, push, lalu buka **preview** cabang ini.
2. Di preview: aktifkan mode simulasi, coba contoh nota, simpan, cek foto, master, dan laporan. Env tidak berubah: `DATABASE_URL`, `DATABASE_URL_SIMULASI`, `APP_TOKEN`, `MASTER_PASSWORD`, Blob (OIDC).
3. Catatan: preview memakai env Preview di Vercel. Bila `DATABASE_URL` di env Preview sama dengan produksi, skema tidak berubah (identik), tapi data yang ditulis masuk ke database asli. Uji di **mode simulasi**.
4. Setelah lolos: merge ke `main`. Framework Preset di project Vercel ikut `vercel.json` (`vite`).

## Kenapa Vite + React (bukan Next.js)

- Aplikasi ini hampir semuanya jalan di HP dan harus offline. Server rendering Next tidak terpakai.
- Vite + React lebih ringan: halaman awal sekitar 172 KB gzip, OCR dan halaman berat dimuat saat dibuka. PWA dengan vite-plugin-pwa lebih sederhana daripada Serwist di Next.
- API tetap satu fungsi Vercel, persis seperti `main` sekarang, jadi risiko deploy kecil.
- Kekurangan: dua sisi (Vite untuk UI, fungsi `api/` untuk server) diatur lewat `vercel.json`. Rewrite `/api/*` perlu dicek sekali di preview.

Alternatif bila nanti butuh: backend dipisah ke project sendiri (Hono), frontend tetap Vite. Lebih fleksibel untuk pindah hosting, tapi ada dua deploy dan pengaturan CORS.
