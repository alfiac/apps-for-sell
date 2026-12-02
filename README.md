# Kulak Stok

Aplikasi input belanja / kulak:

1. **Foto / scan** nota → OCR di perangkat (tesseract.js)
2. **Koreksi teks** per baris (`Nama 5 x 3500`)
3. **Mapping** ke tabel pembelian, produk, dan stok — pilih simpan ke **Toko A** atau **Toko B**

## Model data

| Tabel | Isi |
|---|---|
| `pembelian` | tanggal, supplier (toko yang menjual), toko simpan (A/B), total, item |
| `produk` | id, nama, kunci pencarian (nama lowercase, spasi dirapikan) |
| `stok` | per produk: `A` dan `B` — **selalu berisi angka** (minimal 0) |

Setiap pembelian menambah stok di toko yang dipilih. Produk dicocokkan dari nama (tanpa memperhatikan huruf besar/kecil dan spasi ganda).

## Menjalankan

Buka lewat server lokal (ES module tidak jalan dari `file://`):

```powershell
npm start
```

Lalu buka http://localhost:5173.

Tes logika inti:

```powershell
npm test
```

## Offline

- Data disimpan di `localStorage` browser perangkat.
- OCR memuat `tesseract.js` dan data bahasa dari CDN. Setelah sekali termuat, browser bisa cache-nya, tetapi untuk offline penuh (tanpa internet sama sekali) file tesseract perlu dibundel ke folder proyek — belum dikerjakan di versi ini.
- Jika OCR tidak tersedia, teks bisa ditempel manual di tab 1.

## Catatan & batasan v0.1

- Parser hanya mengenali pola `Nama qty x harga` / `Nama qty harga`. Baris lain ditandai error dan harus dikoreksi.
- Belum ada edit/hapus pembelian, dan belum ada sinkron antar perangkat.
- Interpretasi "toko A/B harus ada nilai saat ini": setiap produk selalu punya angka stok di toko A dan toko B (default 0).
