// Grafik riwayat harga per produk (detail produk): seriHarga dan jalurGrafik di core.js.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { detailProduk, seriHarga, jalurGrafik } from '../src/legacy/core.js';

const beli = (tanggal, supplier, qty, harga, nama = 'Indomie') => ({ tanggal, supplier, tokoSimpan: 'A', items: [{ produkId: 1, nama, qty, harga }] });

test('seriHarga: urut lama ke baru, persen per titik dan sejak awal', () => {
  const d = detailProduk([beli('2026-12-01', 'B', 10, 3300), beli('2026-10-01', 'A', 10, 3000), beli('2026-11-01', 'A', 10, 3300)], { id: 1, key: 'indomie' });
  const s = seriHarga(d.riwayat);
  assert.deepEqual(s.titik.map((t) => t.tanggal), ['2026-10-01', '2026-11-01', '2026-12-01']);
  assert.deepEqual(s.titik.map((t) => t.berubah), [null, 10, 0]);
  assert.equal(s.awal, 3000);
  assert.equal(s.akhir, 3300);
  assert.equal(s.persen, 10);
  assert.deepEqual([s.min, s.max], [3000, 3300]);
  assert.equal(s.lonjakan.tanggal, '2026-11-01');
  assert.equal(s.terpotong, 0);
});

test('seriHarga: tanggal sama digabung dengan rata-rata tertimbang qty, supplier digabung', () => {
  const s = seriHarga([
    { tanggal: '2026-12-01', supplier: 'A', qty: 10, harga: 3000 },
    { tanggal: '2026-12-01', supplier: 'B', qty: 30, harga: 3400 },
    { tanggal: '2026-12-01', supplier: 'A', qty: 0, harga: 99999 }, // qty 0 tidak memberi bobot
  ]);
  assert.equal(s.titik.length, 1);
  assert.equal(s.titik[0].harga, 3300);
  assert.equal(s.titik[0].supplier, 'A, B');
  assert.equal(s.titik[0].jumlahBeli, 3);
  assert.equal(s.persen, null);
});

test('seriHarga: harga kosong/0 dilewati, riwayat kosong aman', () => {
  assert.deepEqual(seriHarga(null).titik, []);
  assert.equal(seriHarga([]).awal, null);
  const s = seriHarga([{ tanggal: '2026-12-01', qty: 1, harga: 0 }, { tanggal: '2026-12-02', qty: 1, harga: 'x' }, { tanggal: '2026-12-03', qty: 1, harga: 5000 }]);
  assert.deepEqual(s.titik.map((t) => t.harga), [5000]);
});

test('seriHarga: hanya maks titik terakhir, sisanya dihitung di terpotong', () => {
  // 40 tanggal unik (28 per bulan), harga naik 1 per tanggal
  const unik = Array.from({ length: 40 }, (_, i) => ({ tanggal: `2026-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, qty: 1, harga: 1000 + i }));
  const s = seriHarga(unik, { maks: 30 });
  assert.equal(s.titik.length, 30);
  assert.equal(s.terpotong, 10);
  assert.equal(s.titik[0].harga, 1010);
  assert.equal(s.akhir, 1039);
});

test('jalurGrafik: harga tertinggi di atas, terendah di bawah, x merata', () => {
  const { pos, d } = jalurGrafik([{ harga: 1000 }, { harga: 2000 }, { harga: 1500 }], { lebar: 120, tinggi: 60, pad: 10 });
  assert.deepEqual(pos, [{ x: 10, y: 50 }, { x: 60, y: 10 }, { x: 110, y: 30 }]);
  assert.equal(d, 'M10 50 L60 10 L110 30');
});

test('jalurGrafik: harga sama digambar di tengah, satu titik di tengah, kosong aman', () => {
  assert.deepEqual(jalurGrafik([{ harga: 5 }, { harga: 5 }], { lebar: 100, tinggi: 40, pad: 0 }).pos.map((p) => p.y), [20, 20]);
  assert.deepEqual(jalurGrafik([{ harga: 5 }], { lebar: 100, tinggi: 40 }).pos, [{ x: 50, y: 20 }]);
  assert.deepEqual(jalurGrafik([], { lebar: 100, tinggi: 40 }), { pos: [], d: '' });
});
