# Uji pembacaan nota: variasi nota, online atau offline?

Diuji 6 Desember 2026 di cabang `feat/react-nota-harga`.

## Kesimpulan singkat

**Pembacaan nota bisa sepenuhnya offline di HP**, memakai yang sudah ada di aplikasi (tesseract.js + parser `core.js`), ditambah satu langkah baru: **merapikan foto sebelum dibaca** (`src/lib/pra-ocr.js`). Tidak perlu internet dan tidak perlu library baru.

Online (AI vision) hanya perlu sebagai **cadangan opsional** untuk nota yang memang di luar kemampuan OCR offline: tulisan tangan, kertas kusut/terlipat, atau tinta thermal yang sudah sangat pudar.

## Variasi nota yang diuji

16 gaya nota (`tests/fixtures/nota-variasi.json`), masing-masing dalam 4 kondisi foto, jadi 64 gambar:

| # | Gaya nota | Contoh baris |
|---|---|---|
| 01 | Grosir satu baris + subtotal | `INDOMIE GRG 40 x 3.100 124.000` |
| 02 | Minimarket dua baris | `SUSU UHT COKLAT 1L` / `2 x 18.500 37.000` |
| 03 | Satuan KG/PAK + @ | `BERAS PANDAN 5 KG @ 68.000 340.000` |
| 04 | Kolom tanpa tanda x | `TEH PUCUK 350 24 3.000 72.000`, total `JUMLAH` |
| 05 | Rp di depan harga | `GULA PASIR 2 x Rp 14.500 Rp 29.000` |
| 06 | Pemisah ribuan koma | `KECAP BANGO 520 4 24,500 98,000`, ada `TOTAL ITEM 2` |
| 07 | Bon: qty di depan, hanya jumlah | `2 GULA PASIR 1KG 34.000` |
| 08 | Diskon per barang | `DISKON -4.000`, `DISC 10%` di bawah barang |
| 09 | Harga `,-` dan `,00` | `65.000,-`, `9.500,00` |
| 10 | Qty pecahan (timbang) | `BAWANG MERAH 1,5 KG x 36.000 54.000` |
| 11 | Tanpa pemisah ribuan | `TEH CELUP 5 x 4500 22500` |
| 12 | Header/footer ramai | alamat, NPWP, kasir, QRIS, member, poin |
| 13 | Teks OCR kotor | `3.1OO`, `l7.OOO`, `×`, `T0TAL` |
| 14 | Dus / renteng / karton | `INDOMIE GRG 2 DUS x 115.000 230.000` |
| 15 | Harga dulu baru qty | `INDOMIE GRG` / `3.100 x 40 124.000` |
| 16 | Faktur bernomor urut | `1. SUSU KENTAL MANIS 12 11.500 138.000` |

Kondisi foto: **bersih**, **miring** (2,5° di atas meja), **redup** (kontras rendah, cahaya tidak rata, berbintik), **buram** (goyang).

## Hasil

Mesin OCR: tesseract 5 `ind+eng` (sama dengan tesseract.js di aplikasi), PSM 6. "Benar" = qty dan harga satuan tepat. Sebagian benar setelah mengetuk tombol saran harga yang muncul di baris itu.

| Kondisi | Sebelum uji ini (tanpa rapikan foto) | Sesudah (parser baru + rapikan foto) |
|---|---|---|
| Teks bersih (parser saja) | 35/40 (88%) | **40/40 (100%)** |
| Foto bersih | 39/40 | **40/40 (100%)** |
| Foto miring | 39/40 | **40/40 (100%)** |
| Foto redup | **0/40 (0%)** | **36/40 (90%)**, 8 lewat tombol saran harga |
| Foto buram | 37/40 | **39/40 (98%)** |
| Total nota terbaca | 14/16 teks bersih | 16/16 bersih/miring/buram, 14/16 redup |

Yang masih gagal di foto redup: nota "harga dulu" dua baris (#15) yang hampir hilang tulisannya, dan satu bon qty-di-depan. Untuk ini aplikasi tetap menunjukkan selisih total + tebakan baris yang salah, dan pengguna bisa mengetik/membetulkan baris.

## Yang ditambahkan supaya offline cukup

1. **Rapikan foto di HP** (`src/lib/pra-ocr.js`): median 3×3 (hapus bintik) → ratakan cahaya (bagi dengan latar kertas) → regang kontras. Hanya dijalankan bila keyakinan OCR pertama < 80, lalu dipakai hasil yang keyakinannya lebih tinggi. Foto yang sudah bagus tidak dibaca dua kali. Waktu: sekitar 60 ms untuk gambar uji, sekitar 1 detik untuk foto HP 2000 px.
   - Mengubah ke hitam-putih (threshold) **justru menurunkan** hasil (bersih 98% → 70%), jadi tidak dipakai.
2. **Parser** (`src/legacy/core.js`):
   - format baru: qty di depan (`2 GULA PASIR 34.000`), harga dulu (`3.100 x 40`), nomor urut faktur dibuang dari nama, `JUMLAH` sebagai total, `TOTAL ITEM 2` bukan uang
   - salah baca OCR: `, -`, `|` di tepi, `3.100)`, `Rn` → `Rp`, `36/000` → `36.000`
   - baris yang qty × harga beda **satu digit** dari subtotal (0 terbaca 9) tetap dipakai dengan peringatan + tombol saran harga, bukan dibuang
   - baris sampah dibuang: tanggal tertulis (`12 Desember 2026`), member, poin, QRIS, debit, EDC

## Pilihan bila nanti offline kurang

| Pilihan | Offline? | Kelebihan | Kekurangan |
|---|---|---|---|
| **Sekarang: tesseract.js + rapikan + parser** | Ya | Gratis, jalan tanpa sinyal, data tidak keluar HP | Lemah di tulisan tangan dan kertas kusut |
| Google ML Kit Text Recognition (lewat Capacitor, jadi app Android) | Ya | Lebih akurat dan cepat di HP, tahan miring | Harus jadi aplikasi Android (bukan PWA saja), ukuran app bertambah |
| AI vision online (Claude / Gemini) sebagai cadangan | Tidak | Bisa baca tulisan tangan dan langsung jadi tabel | Butuh internet, ada biaya per foto, foto nota dikirim ke server |
| PaddleOCR / model ONNX di browser | Ya | Akurasi tinggi | Model besar (puluhan MB), lambat di HP murah |

Saran: tetap offline sebagai jalur utama. Kalau nanti sering ada nota tulisan tangan, tambahkan tombol **"Baca dengan AI (online)"** yang hanya dipakai saat OCR offline gagal dan HP sedang online, lewat satu rute baru di fungsi API yang sudah ada.

## Cara menjalankan ulang

```bash
# tes otomatis (ikut npm test)
npx vitest run tests/nota-variasi.test.js tests/nota-harga.test.js tests/pra-ocr.test.js

# uji OCR sungguhan (butuh python3 + Pillow + numpy, tesseract 5 dengan ind & eng)
bash scripts/uji-ocr/jalankan.sh /tmp/uji-ocr
```

Menambah variasi baru: tambahkan entri di `tests/fixtures/nota-variasi.json` (`lines`, `items` = `[nama, qty, harga, hargaBersih?]`, `total`), lalu jalankan keduanya.
