# Checklist fitur Kulak Stok

Fokus: **pembelian (kulakan)**, **stok per toko (sekarang Toko A / Toko B)**, dan **monitor aset**. Diperbarui 8 Desember 2026.

Keterangan: `[x]` tersedia · `[~]` sedang dikerjakan · `[ ]` belum.

## 1. Pembelian / kulakan

- [x] Foto nota (kamera) atau pilih gambar (galeri, WhatsApp, screenshot)
- [x] Nota panjang: sampai 5 foto per nota, baris tumpang tindih dilewati otomatis
- [x] OCR di HP + koreksi teks per baris dengan potongan gambar
- [x] Parser format nota: satu baris, dua baris, satuan (KG, PCS, PAK), tanda @, Rp, subtotal
- [x] Cek qty × harga = subtotal, saran harga, total nota terisi otomatis dan dibandingkan
- [x] Angka salah baca dirapikan otomatis (3.5OO, l7.500, 3.500,-, 3.500,00, tanda ×, T0TAL)
- [x] Saran qty bila subtotal habis dibagi harga (qty 6 terbaca 5)
- [x] Diskon per barang (DISKON / DISC % / POT / HEMAT di bawah barang) → saran harga bersih
- [x] Foto redup / berbintik dirapikan di HP lalu dibaca ulang bila OCR kurang yakin (redup 0% → 90%, docs/UJI-NOTA.md)
- [x] Format nota tambahan: qty di depan (bon), harga dulu baru qty, faktur bernomor urut, JUMLAH sebagai total, koma ribuan
- [x] 16 variasi nota sebagai tes otomatis (tests/fixtures/nota-variasi.json) + skrip uji OCR (scripts/uji-ocr)
- [x] Pelacak selisih total nota: tebak qty kurang, harga salah satu digit, baris dobel, atau barang terlewat (tombol Pakai)
- [x] Layar foto nota fokus ke potongan gambar: tombol Abaikan per baris, teks bacaan disembunyikan (tetap dipakai), status pasangan nama ↔ harga per baris
- [x] Baris yang pasangannya tidak benar (nama tanpa harga, harga tanpa nama) tetap masuk tabel bertanda merah dan bisa digabung ke baris di atasnya
- [x] Master toko (Master data, berpassword): tambah toko tanpa batas, ubah nama, arsip/aktifkan (kode tetap; arsip ditolak bila stok masih ada)
- [x] Barang satu nota dibagi ke beberapa toko atau dipindah seluruhnya ke toko lain (tombol "bagi / pindah toko" per baris; stok, edit, batal, dan laporan per toko mengikuti pembagian)
- [x] Tabel nota editable, saran produk mirip, kamus alias (nama di nota → produk)
- [x] Supplier sebagai data sendiri + saran nama
- [x] Edit pembelian dengan alasan, before/after revisi
- [x] Offline: simpan di HP, antrean, sinkron otomatis, foto menyusul bila penyimpanan foto bermasalah
- [x] Peringatan tanggal nota mundur / masa depan, dan produk yang sudah di-opname setelah tanggal nota
- [x] Batalkan pembelian dengan alasan (stok dikembalikan, tercatat di mutasi, nota tetap ada sebagai jejak)
- [ ] Retur ke supplier (barang dikembalikan, stok berkurang)
- [x] Status pembayaran nota: lunas / tempo + jatuh tempo saat simpan nota, halaman **Utang supplier** (total, lewat jatuh tempo, per supplier, tandai lunas, ubah jatuh tempo), pengingat di Beranda, tombol Pembayaran di riwayat; jalan offline; kolom `pembelian.bayar/jatuh_tempo/lunas_pada` + tabel jejak `pembelian_bayar` (8 Des 2026, PR #8, belum di-merge)
- [ ] Biaya tambahan per nota (ongkir, diskon nota) dibagi ke barang

## 2. Stok Toko A / Toko B

- [x] Stok per toko, buku mutasi (setiap perubahan tercatat dan selalu cocok dengan stok)
- [x] Stock opname dengan alasan
- [x] Gabung produk duplikat, arsip produk
- [x] Pindah stok Toko A ↔ Toko B
- [x] Detail produk: riwayat beli, harga terakhir, harga rata-rata
- [x] Batas stok minimum per produk per toko + daftar "Perlu kulak" (juga di Beranda)
- [ ] Barang keluar / penjualan (stok berkurang karena terjual)
- [x] Barang rusak / hilang (pengurangan dengan sebab, terpisah dari opname; dari detail produk)
- [x] Satuan dan isi per kemasan: di detail produk atur satuan dasar + satu kemasan (1 dus = 40 bks); stok tampil juga dalam kemasan (85 bks = 2 dus + 5 bks); di tabel nota tombol **jadikan ×40** (qty × isi, harga ÷ isi, pembagian toko ikut, bisa dibatalkan), berwarna kuning bila kata kemasan tertulis di nota; jalan offline; kolom `produk.satuan/kemasan/isi` + `POST /api/operasional/satuan` (8 Des 2026, PR #9, belum di-merge)
- [x] Kartu stok per produk (mutasi berurutan dengan saldo berjalan A dan B; dari detail produk, perlu online)
- [ ] Stok per tanggal (memakai tanggal efektif di buku mutasi)

## 3. Monitor aset dan laporan

- [x] Laporan pengeluaran: per periode, toko, supplier, barang terbesar, perubahan harga beli
- [x] Master data berpassword: semua tabel, cari, halaman, CSV
- [x] Unduh CSV laporan pengeluaran
- [x] Nilai stok (aset) per toko: qty × harga beli terakhir atau rata-rata
- [x] Peringatan kenaikan harga beli di atas batas tertentu
- [x] Cek harga per baris nota: harga terakhir, termurah + supplier, naik / turun, curiga salah baca (10× lipat), isi harga terakhir bila kosong
- [ ] Ringkasan bulanan otomatis (PDF/WhatsApp)
- [ ] Aset non-stok (rak, kulkas, timbangan): daftar, nilai, penyusutan sederhana

## 4. Aplikasi dan pengguna

- [x] PWA: pasang di HP, offline, tema, ukuran teks, tombol menu bisa digeser
- [x] Beranda, bantuan per halaman, contoh nota
- [x] Mode simulasi dengan database terpisah + kosongkan data simulasi
- [x] Dataset OCR + skrip ekspor untuk melatih OCR
- [ ] Login per orang (karyawan Toko A hanya melihat Toko A) dan jejak siapa mengubah apa
- [ ] Notifikasi (stok menipis, nota tempo jatuh tempo). Sebagian: Beranda sudah mengingatkan nota tempo yang lewat / jatuh tempo ≤ 3 hari (8 Des 2026); notifikasi HP (push) belum

## 5. Nanti (setelah fitur di atas matang)

- [x] Pindah ke framework (Vite + React, TypeScript) di cabang feat/framework-react; logika inti, SQL, dan test dipakai ulang
- [x] Optimasi framework: render ulang tepat sasaran (store membuat referensi baru), cache cek harga per baris nota, status OCR terpisah, perapian foto dimuat saat memotret, library dipisah per chunk (6 Des 2026)
- [ ] Pisahkan menjadi aplikasi sendiri bila modul aset/penjualan tumbuh besar
- [ ] Database simulasi untuk link preview Vercel (Preview memakai branch Neon)
