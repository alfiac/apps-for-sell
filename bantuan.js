// Bantuan per halaman: bahasa sederhana, langkah bernomor.
// Muncul otomatis sekali saat halaman pertama kali dibuka; tombol "?" membukanya lagi.
const KEY = 'kulak-bantuan-dilihat';

export const BANTUAN = {
  beranda: {
    judul: 'Cara pakai Kulak Stok',
    intro: 'Aplikasi ini mencatat belanja kulakan Anda dari foto nota, lalu menghitung stok Toko A dan Toko B serta total pengeluaran.',
    langkah: [
      'Ketuk <b>Foto nota belanja</b>, lalu potret nota atau pilih gambarnya.',
      'Cek tulisan yang terbaca. Betulkan bila ada yang salah.',
      'Pilih simpan ke <b>Toko A</b> atau <b>Toko B</b>, lalu tekan <b>Simpan</b>.',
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
      'Tombol <b>harga mungkin ...?</b> muncul bila angka di nota tidak cocok.',
      'Lupa satu barang? Tekan <b>+ Tambah barang</b>.',
    ],
  },
  data: {
    judul: 'Stok & riwayat',
    intro: 'Melihat jumlah barang di Toko A dan Toko B, serta semua belanja yang sudah dicatat.',
    langkah: [
      'Cari barang di kotak <b>Cari produk</b>.',
      'Jumlah barang tidak sesuai dengan yang ada di rak? Tekan <b>Sesuaikan</b>, isi jumlah sebenarnya, dan tulis alasannya.',
      'Salah mencatat belanja? Di <b>Riwayat pembelian</b>, tekan <b>Edit</b> dan tulis alasannya.',
      '<b>Lihat revisi</b> menunjukkan apa saja yang pernah diubah.',
      'Nota salah total (dobel, nota uji)? Tekan <b>Batalkan</b> di riwayat. Stok dikembalikan dan nota ditandai dibatalkan.',
    ],
    tips: [
      'Penjualan belum dicatat di aplikasi ini, jadi angka stok adalah jumlah barang yang masuk.',
      '<b>Menunggu dikirim</b> berisi catatan yang belum sampai ke server.',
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

const getSeen = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const setSeen = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* abaikan */ } };

export function bukaBantuan(id) {
  const b = BANTUAN[id];
  if (!b) return;
  document.getElementById('bantuan-judul').textContent = b.judul;
  document.getElementById('bantuan-isi').innerHTML = `
    <p class="bantuan-intro">${b.intro}</p>
    <ol class="bantuan-langkah">${b.langkah.map((l) => `<li><span>${l}</span></li>`).join('')}</ol>
    ${b.tips?.length ? `<div class="bantuan-tips"><strong>Tips</strong><ul>${b.tips.map((t) => `<li>${t}</li>`).join('')}</ul></div>` : ''}`;
  const dlg = document.getElementById('bantuan');
  if (!dlg.open) dlg.showModal();
  const seen = getSeen();
  seen[id] = true;
  setSeen(seen);
}

// Dipanggil setiap kali halaman dibuka: tampilkan bantuan bila belum pernah dilihat
export function bantuanPertamaKali(id) {
  if (!BANTUAN[id] || getSeen()[id]) return;
  setTimeout(() => {
    if (document.querySelector('dialog[open]')) return; // jangan menumpuk pop-up
    bukaBantuan(id);
  }, 350);
}

export function resetBantuan() { setSeen({}); }

// Tambahkan tombol "?" di judul setiap halaman
export function pasangTombolBantuan() {
  for (const sec of document.querySelectorAll('section.tab')) {
    const id = sec.id.replace('tab-', '');
    const h1 = sec.querySelector('.page-title');
    if (!h1 || !BANTUAN[id] || h1.parentElement.classList.contains('judul-baris')) continue;
    const wrap = document.createElement('div');
    wrap.className = 'judul-baris';
    h1.replaceWith(wrap);
    wrap.append(h1);
    const btn = document.createElement('button');
    btn.className = 'btn-bantuan';
    btn.dataset.bantuan = id;
    btn.setAttribute('aria-label', `Bantuan: ${BANTUAN[id].judul}`);
    btn.textContent = '?';
    wrap.append(btn);
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bantuan]');
    if (b) { e.stopPropagation(); bukaBantuan(b.dataset.bantuan); }
  });
}
