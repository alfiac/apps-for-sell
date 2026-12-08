// Isi bantuan per halaman (dipindah dari bantuan.js versi lama). Teks boleh berisi <b>.
export const BANTUAN = {
  beranda: {
    judul: 'Cara pakai Kulak Stok',
    intro: 'Aplikasi ini mencatat belanja kulakan Anda dari foto nota, lalu menghitung stok Toko A dan Toko B serta total pengeluaran.',
    langkah: [
      'Ketuk <b>Foto nota belanja</b>, lalu potret nota atau pilih gambarnya.',
      'Cek tulisan yang terbaca. Betulkan bila ada yang salah.',
      'Pilih toko utama nota. Barang yang dibagi ke beberapa toko, atau dipindah ke toko lain, diatur dengan tombol <b>bagi / pindah toko</b> di barisnya (jumlah semua toko harus sama dengan qty). Lalu tekan <b>Simpan</b>.',
      'Lihat hasilnya di <b>Stok & riwayat</b> dan <b>Laporan pengeluaran</b>.',
    ],
    tips: [
      'Tombol bulat di pojok bawah selalu membuka daftar menu dari halaman mana pun.',
      'Tanda <b>?</b> di setiap menu menjelaskan cara memakainya.',
      'Tidak ada internet? Tetap bisa dipakai. Data dikirim otomatis saat online.',
    ],
  },
  input: {
    judul: 'Foto nota belanja',
    intro: 'Di sini Anda memotret nota. Tulisannya dibaca otomatis oleh aplikasi.',
    langkah: [
      'Ketuk <b>Ambil foto</b> untuk memotret, atau <b>Pilih gambar</b> bila foto nota sudah ada di HP (galeri, kiriman WhatsApp, screenshot).',
      'Pastikan nota terang dan lurus, dan seluruh nota masuk ke gambar.',
      'Tunggu sampai tulisan selesai dibaca.',
      'Cek setiap baris: gambar kecil di atas, tulisan di bawahnya. Betulkan bila berbeda.',
      'Tekan <b>Lanjut ke nota</b>.',
    ],
    tips: [
      'Ketik persis seperti tertulis di nota, termasuk singkatan.',
      'Baris yang tidak perlu (nama toko, alamat) boleh dicentang <b>abaikan</b>.',
      'Tidak ada foto? Ketik saja teksnya di kotak bawah.',
    ],
  },
  nota: {
    judul: 'Mengecek nota',
    intro: 'Di sini daftar barang dari nota. Cek satu per satu sebelum disimpan.',
    langkah: [
      'Isi <b>Toko penjual</b> (nama toko grosir).',
      'Pilih <b>Toko A</b> atau <b>Toko B</b>: barang ini disimpan di toko mana.',
      'Cek nama barang, jumlah (qty), dan harga satuan setiap baris.',
      'Kotak merah berarti belum benar. Betulkan dulu.',
      'Cocokkan <b>Total hitungan</b> dengan total di nota, lalu tekan <b>Simpan pembelian</b>.',
    ],
    tips: [
      'Tombol <b>mirip: ...?</b> mengganti nama dengan barang yang sudah pernah dibeli.',
      'Tombol <b>harga mungkin ...?</b> atau <b>qty mungkin ...?</b> muncul bila qty × harga tidak sama dengan jumlah di nota.',
      'Ada <b>diskon</b> di bawah barang? Tekan <b>pakai harga bersih ...?</b> supaya harga beli sudah dipotong diskon.',
      'Harga kosong? Tekan <b>pakai harga terakhir ...?</b>.',
      'Label merah <b>harga jauh dari biasanya</b> biasanya karena nol terbaca kurang atau lebih. Tekan <b>mungkin ...?</b> untuk membetulkan.',
      'Label <b>termurah ... di ...</b> menunjukkan toko grosir yang pernah menjual barang itu lebih murah.',
      'Total hitungan beda dengan nota? Di bawah total ada tebakan baris yang salah. Tekan <b>Pakai</b> bila cocok.',
      'Lupa satu barang? Tekan <b>+ Tambah barang</b>.',
      'Beli per dus padahal stok dihitung per bungkus? Atur dulu <b>Satuan dan kemasan</b> di detail produk (mis. 1 dus = 40 bks). Di nota muncul tombol <b>jadikan ×40</b>: qty dikali isi dan harga dibagi isi. Bila di nota tertulis DUS, tombolnya berwarna kuning.',
    ],
  },
  data: {
    judul: 'Stok & riwayat',
    intro: 'Melihat jumlah barang di Toko A dan Toko B, serta semua belanja yang sudah dicatat.',
    langkah: [
      'Cari barang di kotak <b>Cari produk</b>.',
      'Jumlah barang tidak sesuai dengan yang ada di rak? Tekan <b>Sesuaikan</b>, isi jumlah sebenarnya, dan tulis alasannya.',
      'Barang rusak atau hilang? Buka detail produk (ketuk namanya), tekan <b>Rusak / hilang</b>, pilih toko dan sebabnya. Mau lihat semua perubahan stok satu barang? Tekan <b>Kartu stok</b> di detail produk (perlu internet).',
      'Salah mencatat belanja? Di <b>Riwayat pembelian</b>, tekan <b>Edit</b> dan tulis alasannya.',
      '<b>Lihat revisi</b> menunjukkan apa saja yang pernah diubah.',
      'Nota salah total (dobel, nota uji)? Tekan <b>Batalkan</b> di riwayat. Stok dikembalikan dan nota ditandai dibatalkan.',
      'Salah memilih lunas atau tempo saat menyimpan? Tekan <b>Pembayaran</b> di riwayat untuk mengubahnya.',
    ],
    tips: [
      'Penjualan belum dicatat di aplikasi ini, jadi angka stok adalah jumlah barang yang masuk.',
      '<b>Menunggu dikirim</b> berisi catatan yang belum sampai ke server.',
      'Di detail produk, bagian <b>Satuan dan kemasan</b> mengatur satuan dasar stok dan isi per kemasan. Stok lalu ditampilkan juga dalam kemasan, mis. 85 bks (2 dus + 5 bks).',
    ],
  },
  utang: {
    judul: 'Utang supplier',
    intro: 'Daftar nota yang dibayar tempo (belum lunas) dan berapa utang ke setiap supplier.',
    langkah: [
      'Saat menyimpan nota, pilih <b>Tempo (utang)</b> di bagian Pembayaran lalu isi tanggal jatuh tempo (bisa pakai tombol 7, 14, atau 30 hari).',
      'Di halaman ini terlihat total utang, utang yang sudah <b>lewat jatuh tempo</b>, dan utang per supplier. Ketuk nama supplier untuk melihat notanya saja.',
      'Sudah dibayar? Tekan <b>Tandai lunas</b>. Boleh tulis catatan, mis. transfer BCA.',
      'Supplier memberi waktu lebih lama? Tekan <b>Ubah jatuh tempo</b>.',
    ],
    tips: [
      'Bisa dipakai tanpa internet. Perubahan dikirim saat online.',
      'Nota yang jatuh tempo 3 hari lagi atau kurang ditandai kuning, yang lewat ditandai merah. Beranda juga mengingatkan.',
      'Semua perubahan status pembayaran tercatat di Master data, tabel <b>Pembayaran nota</b>.',
    ],
  },
  laporan: {
    judul: 'Laporan pengeluaran',
    intro: 'Melihat berapa uang yang keluar untuk belanja.',
    langkah: [
      'Pilih periode di atas: 7 hari, bulan ini, bulan lalu, dan seterusnya.',
      'Kotak paling atas: total belanja, jumlah nota, dan rata-rata per nota.',
      'Grafik menunjukkan belanja per hari atau per bulan.',
      'Di bawahnya: belanja per toko, per supplier, barang termahal, dan harga yang naik atau turun.',
    ],
    tips: ['Laporan memakai data dari server. Saat offline, yang dipakai adalah data di HP ini.'],
  },
  contoh: {
    judul: 'Coba contoh nota',
    intro: 'Untuk latihan. Pilih salah satu foto nota contoh, lalu ikuti langkah seperti memotret nota sungguhan.',
    langkah: ['Pilih salah satu contoh.', 'Cek tulisan per baris.', 'Lanjut ke nota dan lihat hasilnya.'],
    tips: ['Contoh tidak tersimpan selama Anda tidak menekan <b>Simpan pembelian</b>.'],
  },
  master: {
    judul: 'Master data',
    intro: 'Semua isi database dalam bentuk tabel. Khusus untuk pemilik dan perlu password.',
    langkah: [
      'Masukkan password master.',
      'Pilih tabel di baris atas, misalnya Produk atau Pembelian.',
      'Cari dengan kotak pencarian, pindah halaman dengan tombol di bawah.',
      '<b>Unduh CSV</b> menyimpan tabel untuk dibuka di Excel.',
    ],
    tips: ['Ada dua barang yang sebenarnya sama? Tekan <b>Gabung</b> di tabel Produk.', 'Tekan <b>Kunci</b> setelah selesai.'],
  },
  simulasi: {
    judul: 'Mode simulasi',
    intro: 'Untuk latihan dan mencoba. Semua catatan masuk ke database latihan, terpisah dari data asli.',
    langkah: [
      'Ketuk <b>Mode simulasi</b> di Beranda atau di menu.',
      'Di atas layar muncul tanda kuning <b>MODE SIMULASI</b>. Warna aplikasi juga berubah kuning.',
      'Coba foto nota, simpan, edit, atau buka <b>Contoh nota</b>. Data asli tidak berubah.',
      'Selesai? Ketuk <b>Keluar</b> di tanda kuning untuk kembali ke data asli.',
    ],
    tips: [
      'Contoh nota selalu berjalan di mode simulasi.',
      'Data latihan bisa dikosongkan dari <b>Master data</b> → <b>Kosongkan data simulasi</b> (hanya muncul di mode simulasi).',
    ],
  },
  pengaturan: {
    judul: 'Pengaturan',
    intro: 'Mengatur sambungan ke server dan tampilan aplikasi.',
    langkah: [
      '<b>Token aplikasi</b>: isi sekali, sama dengan yang diatur di server.',
      '<b>Ukuran teks</b>: pilih Besar bila tulisan terlalu kecil.',
      '<b>Tema</b>: Terang, Gelap, atau mengikuti HP.',
      '<b>Posisi tombol menu</b>: pindahkan tombol bulat ke pojok yang nyaman.',
    ],
    tips: ['Status di kanan atas juga bisa diketuk untuk mengisi token.'],
  },
};
