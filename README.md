# Kulak Stok (v0.2 — Next.js + SQLite)

Aplikasi input belanja / kulak:

1. **Foto / scan** nota → OCR di perangkat (tesseract.js)
2. **Koreksi teks** per baris (`Nama 5 x 3500`)
3. **Mapping & simpan**: cek produk lama/baru, pilih **Toko A** atau **Toko B**, simpan ke SQLite

Rancangan database, kondisi AI, epic, dan peta kode: **[docs/RANCANGAN.md](docs/RANCANGAN.md)**.

## Syarat

- Node.js **22.13 atau lebih baru** (memakai `node:sqlite` bawaan)

## Menjalankan

```powershell
npm install
npm run dev
```

Lalu buka http://localhost:5173. Database dibuat otomatis di `data/kulak.db`.

```powershell
npm test        # 19 tes parser + database
npm run build   # build produksi
npm start
```

## Batasan v0.2

- Parser hanya mengenali pola `Nama qty x harga` / `Nama qty harga`.
- Belum ada edit/hapus pembelian (skema sudah siap lewat `stok_mutasi`).
- Data `localStorage` dari v0.1 belum otomatis dipindah.
