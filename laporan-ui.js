// Halaman Laporan pengeluaran: ambil data dari server (atau data di HP saat offline), hitung dengan rekapPengeluaran.
import { rekapPengeluaran, rentangPeriode } from './core.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const num = (n) => Number(n || 0).toLocaleString('id-ID');
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tglPendek = (s) => `${Number(s.slice(8, 10))} ${BULAN[Number(s.slice(5, 7)) - 1]}`;
const blnPendek = (s) => `${BULAN[Number(s.slice(5, 7)) - 1]} ${s.slice(2, 4)}`;
const today = () => new Date().toISOString().slice(0, 10);

let deps = null;
let periode = 'bulan-ini';
let dataTerakhir = { pembelian: [], dari: null, sampai: null }; // untuk unduh CSV

export function initLaporan(d) {
  deps = d;
  $('lap-csv').addEventListener('click', unduhCsv);
  $('lap-periode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-periode]');
    if (!b) return;
    periode = b.dataset.periode;
    document.querySelectorAll('#lap-periode button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    muatLaporan();
  });
}

export async function muatLaporan() {
  const { dari, sampai } = rentangPeriode(periode, today());
  $('lap-info').textContent = 'Memuat…';
  let data;
  let sumber = 'server';
  try {
    const p = new URLSearchParams();
    if (dari) p.set('dari', dari);
    if (sampai) p.set('sampai', sampai);
    const r = await fetch(`/api/laporan?${p}`, { headers: deps.authHeaders() });
    if (!r.ok) throw new Error(String(r.status));
    data = (await r.json()).pembelian;
  } catch {
    data = deps.getDb().pembelian; // offline: data di HP (maksimal 200 nota terbaru)
    sumber = 'hp';
  }
  dataTerakhir = { pembelian: data, dari, sampai };
  render(rekapPengeluaran(data, dari, sampai), sumber);
}

function render(r, sumber) {
  const rentang = r.dari ? `${tglPendek(r.dari)} – ${tglPendek(r.sampai)} ${r.sampai.slice(0, 4)}` : 'Semua waktu';
  $('lap-info').textContent = `${rentang}${sumber === 'hp' ? ' · offline, memakai data di HP ini' : ''}`;

  $('lap-stat').innerHTML = `
    <div class="stat utama"><small>Total belanja</small><strong>${rp(r.total)}</strong></div>
    <div class="stat"><small>Jumlah nota</small><strong>${num(r.jumlahNota)}</strong></div>
    <div class="stat"><small>Rata-rata per nota</small><strong>${rp(r.rataPerNota)}</strong></div>`;

  // grafik: per hari bila rentang pendek, per bulan bila panjang
  const perHari = !r.dari || r.perBulan.length > 2 ? null : r.perHari;
  const seri = perHari
    ? perHari.map((x) => ({ label: tglPendek(x.tanggal), nilai: x.total }))
    : r.perBulan.map((x) => ({ label: blnPendek(x.bulan + '-01'), nilai: x.total }));
  $('lap-grafik-judul').textContent = perHari ? 'Belanja per hari' : 'Belanja per bulan';
  const max = Math.max(1, ...seri.map((s) => s.nilai));
  $('lap-grafik').innerHTML = seri.length
    ? seri.map((s) => `
      <div class="bar" title="${esc(s.label)}: ${rp(s.nilai)}">
        <span class="bar-nilai">${s.nilai >= 1e6 ? (s.nilai / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt' : Math.round(s.nilai / 1000).toLocaleString('id-ID') + ' rb'}</span>
        <span class="bar-isi" style="height:${Math.max(3, (s.nilai / max) * 100)}%"></span>
        <span class="bar-label">${esc(s.label)}</span>
      </div>`).join('')
    : '<p class="muted">Belum ada belanja di periode ini.</p>';

  const totalToko = r.perToko.A + r.perToko.B || 1;
  $('lap-toko').innerHTML = ['A', 'B'].map((t) => `
    <div class="toko-baris">
      <span>Toko ${t}</span>
      <span class="toko-bar"><span style="width:${(r.perToko[t] / totalToko) * 100}%"></span></span>
      <strong>${rp(r.perToko[t])}</strong>
    </div>`).join('');

  const tabel = (el, head, rows, kosong) => {
    $(el).innerHTML = rows.length
      ? `<thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody>`
      : `<tbody><tr><td class="muted">${kosong}</td></tr></tbody>`;
  };
  tabel('lap-supplier', ['Supplier', 'Nota', 'Total'],
    r.perSupplier.map((s) => `<tr><td class="long">${esc(s.nama)}</td><td class="n">${num(s.nota)}</td><td class="n">${rp(s.total)}</td></tr>`),
    'Belum ada data.');
  tabel('lap-produk', ['Barang', 'Qty', 'Total'],
    r.produkTerbesar.slice(0, 10).map((p) => `<tr><td class="long">${esc(p.nama)}</td><td class="n">${num(p.qty)}</td><td class="n">${rp(p.total)}</td></tr>`),
    'Belum ada data.');
  tabel('lap-harga', ['Barang', 'Awal', 'Terakhir', 'Ubah'],
    r.perubahanHarga.slice(0, 15).map((p) => `<tr><td class="long">${esc(p.nama)}</td><td class="n">${rp(p.awal)}</td><td class="n">${rp(p.akhir)}</td>
      <td class="n ${p.selisih > 0 ? 'naik' : 'turun'}">${p.selisih > 0 ? '▲' : '▼'} ${Math.abs(p.persen).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%</td></tr>`),
    'Tidak ada perubahan harga di periode ini.');
}

// Ringkasan kecil untuk Beranda, dari data di HP
export function ringkasBulanIni(db) {
  const { dari, sampai } = rentangPeriode('bulan-ini', today());
  const r = rekapPengeluaran(db.pembelian, dari, sampai);
  return { total: r.total, nota: r.jumlahNota, antrean: db.outbox?.length ?? 0 };
}

// Unduh CSV: satu baris per barang di periode yang sedang dipilih
function unduhCsv() {
  const { pembelian, dari, sampai } = dataTerakhir;
  const dalam = (t) => (!dari || t >= dari) && (!sampai || t <= sampai);
  const q = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const baris = [['tanggal', 'supplier', 'toko', 'barang', 'qty', 'harga', 'subtotal'].join(',')];
  for (const p of pembelian) {
    const tgl = String(p.tanggal).slice(0, 10);
    if (!dalam(tgl)) continue;
    for (const it of p.items ?? []) {
      baris.push([tgl, p.supplier, p.tokoSimpan ?? p.toko, it.nama, it.qty, it.harga, Number(it.qty) * Number(it.harga)].map(q).join(','));
    }
  }
  const url = URL.createObjectURL(new Blob(['\ufeff' + baris.join('\n')], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `pengeluaran-${dari ?? 'semua'}-${sampai ?? ''}.csv`.replace(/-\.csv$/, '.csv') });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('lap-info').textContent += ` · CSV diunduh (${baris.length - 1} baris)`;
}
