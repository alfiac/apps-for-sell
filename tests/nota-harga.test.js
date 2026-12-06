import { test } from 'vitest';
import assert from 'node:assert/strict';
import { rapikanAngka, parseLine, parseQtyLine, parseDiskon, detectTotal, rowsFromLines, cekHarga, cariSelisih } from '../src/legacy/core.js';

// ---------- Pembacaan nota ----------

test('rapikanAngka: huruf salah baca di dalam angka', () => {
  assert.equal(rapikanAngka('Indomie 5 x 3.5OO'), 'Indomie 5 x 3.500');
  assert.equal(rapikanAngka('Gula 2 x l7.500'), 'Gula 2 x 17.500');
  assert.equal(rapikanAngka('Teh 3 x 35OO'), 'Teh 3 x 3500');
  assert.equal(rapikanAngka('Kopi 1 x Rp2O.OOO'), 'Kopi 1 x Rp20.000');
});

test('rapikanAngka: nama barang tidak ikut diubah', () => {
  assert.equal(rapikanAngka('B29 Sabun 2 x 5.000'), 'B29 Sabun 2 x 5.000');
  assert.equal(rapikanAngka('SOS Lantai 1 x 12.000'), 'SOS Lantai 1 x 12.000');
  assert.equal(rapikanAngka('Oli 1 x 45.000'), 'Oli 1 x 45.000');
});

test('rapikanAngka: format harga ,- dan ,00 dan tanda ×', () => {
  assert.equal(rapikanAngka('Indomie 5 x 3.500,-'), 'Indomie 5 x 3.500');
  assert.equal(rapikanAngka('Indomie 5 x 3.500,00 17.500,00'), 'Indomie 5 x 3.500 17.500');
  assert.equal(rapikanAngka('Indomie 5 x 3,500.00'), 'Indomie 5 x 3,500');
  assert.equal(rapikanAngka('Indomie 5×3.500'), 'Indomie 5 x 3.500');
});

test('parseLine: memakai angka yang sudah dirapikan', () => {
  const p = parseLine('Indomie Goreng 5 × 3.5OO 17.5OO');
  assert.deepEqual([p.nama, p.qty, p.harga, p.subtotal, p.error], ['Indomie Goreng', 5, 3500, 17500, null]);
  const q = parseLine('Beras 1 x 65.000,00');
  assert.deepEqual([q.qty, q.harga, q.error], [1, 65000, null]);
  assert.deepEqual(parseQtyLine('2 KG x l4.OOO 28.OOO'), { qty: 2, harga: 14000, subtotal: 28000 });
});

test('detectTotal: TOTAL yang salah baca tetap dikenali', () => {
  assert.equal(detectTotal(['Indomie 5 x 3.500', 'T0TAL 17.500']), 17500);
  assert.equal(detectTotal(['TOTAI Rp 45.000']), 45000);
  assert.equal(detectTotal(['SUBT0TAL 50.000', 'TOTAL 45.000']), 45000);
});

test('parseDiskon: rupiah dan persen', () => {
  assert.deepEqual(parseDiskon('DISKON -1.000'), { rupiah: 1000 });
  assert.deepEqual(parseDiskon('Disc. 10%'), { persen: 10 });
  assert.deepEqual(parseDiskon('POT. Rp 500'), { rupiah: 500 });
  assert.deepEqual(parseDiskon('HEMAT 2.OOO'), { rupiah: 2000 });
  assert.equal(parseDiskon('Indomie 5 x 3.500'), null);
  assert.equal(parseDiskon('PROMO INDOMIE 5 x 3500'), null);
});

test('rowsFromLines: diskon tepat di bawah barang jadi saran harga bersih', () => {
  const rows = rowsFromLines(['Minyak 2L 2 x 34.000 68.000', 'DISKON -4.000', 'Gula 1 x 17.500', 'TOTAL 81.500']);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].diskon, '4000');
  assert.equal(rows[0].saranHarga, '32000');
  assert.match(rows[0].peringatan, /diskon Rp 4\.000/);
  assert.equal(rows[1].diskon, undefined);
});

test('rowsFromLines: diskon persen di bawah format dua baris', () => {
  const rows = rowsFromLines(['SUSU KOTAK', '10 x 5.000 50.000', 'DISC 10%']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].diskon, '5000');
  assert.equal(rows[0].saranHarga, '4500');
});

test('rowsFromLines: diskon nota (setelah subtotal) tidak ditempel ke barang terakhir', () => {
  const rows = rowsFromLines(['Gula 1 x 17.500', 'SUBTOTAL 17.500', 'DISKON 1.000', 'TOTAL 16.500']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].diskon, undefined);
});

test('rowsFromLines: subtotal tidak cocok memberi saran qty bila habis dibagi harga', () => {
  const rows = rowsFromLines(['Indomie 5 x 3.500 21.000']);
  assert.equal(rows[0].saranQty, '6');
  assert.equal(rows[0].saranHarga, '4200');
});

// ---------- Harga ----------

const produk = { id: 1, key: 'gula pasir' };
const pembelian = [
  { id: 1, tanggal: '2026-11-20', supplier: 'Grosir Makmur', items: [{ produkId: 1, nama: 'Gula Pasir', qty: 5, harga: 14000 }] },
  { id: 2, tanggal: '2026-12-01', supplier: 'Sumber Rejeki', items: [{ produkId: 1, nama: 'Gula Pasir', qty: 2, harga: 15500 }] },
  { id: 3, tanggal: '2026-12-03', supplier: 'Toko Jaya', items: [{ produkId: 1, nama: 'Gula Pasir', qty: 2, harga: 15000 }] },
];

test('cekHarga: harga terakhir dan termurah dengan supplier', () => {
  const r = cekHarga(pembelian, produk, 15000);
  assert.equal(r.terakhir, 15000);
  assert.deepEqual(r.termurah, { harga: 14000, supplier: 'Grosir Makmur', tanggal: '2026-11-20' });
  assert.equal(r.naik, null);
  assert.equal(r.turun, null);
  assert.equal(r.salahBaca, null);
});

test('cekHarga: naik dan turun sesuai batas', () => {
  assert.deepEqual(cekHarga(pembelian, produk, 16500, { batasPersen: 10 }).naik, { dari: 15000, persen: 10 });
  assert.deepEqual(cekHarga(pembelian, produk, 12000, { batasPersen: 10 }).turun, { dari: 15000, persen: 20 });
  assert.equal(cekHarga(pembelian, produk, 16500, { batasPersen: 0 }).naik, null);
});

test('cekHarga: harga 10× lipat atau sepersepuluh dicurigai salah baca', () => {
  assert.deepEqual(cekHarga(pembelian, produk, 150000).salahBaca, { saran: 15000 });
  assert.deepEqual(cekHarga(pembelian, produk, 1500).salahBaca, { saran: 15000 });
  assert.equal(cekHarga(pembelian, produk, 150000).naik, null);
});

test('cekHarga: pembelian yang diedit dilewati, produk baru kosong', () => {
  assert.equal(cekHarga(pembelian, produk, 15000, { kecualiId: 3 }).terakhir, 15500);
  assert.equal(cekHarga(pembelian, null, 15000).terakhir, null);
  assert.equal(cekHarga([], produk, 15000).terakhir, null);
});

test('cariSelisih: qty kurang satu', () => {
  const rows = [{ nama: 'Indomie', qty: '5', harga: '3500' }, { nama: 'Gula', qty: '1', harga: '17500' }];
  const s = cariSelisih(rows, 3500);
  assert.deepEqual([s[0].jenis, s[0].i, s[0].nilai], ['qty', 0, 6]);
  assert.equal(s.at(-1).jenis, 'terlewat');
});

test('cariSelisih: harga salah satu digit', () => {
  const rows = [{ nama: 'Kopi', qty: '2', harga: '13500' }];
  const s = cariSelisih(rows, 10000); // seharusnya 18.500
  const h = s.find((x) => x.jenis === 'harga');
  assert.deepEqual([h.i, h.nilai], [0, 18500]);
});

test('cariSelisih: baris dobel dari foto tumpang tindih', () => {
  const rows = [{ nama: 'Teh', qty: '2', harga: '5000' }, { nama: 'Teh', qty: '2', harga: '5000' }];
  const s = cariSelisih(rows, -10000);
  assert.deepEqual([s[0].jenis, s[0].i], ['dobel', 1]);
  assert.equal(s.some((x) => x.jenis === 'terlewat'), false);
});

test('cariSelisih: tidak ada selisih, tidak ada saran', () => {
  assert.deepEqual(cariSelisih([{ nama: 'A', qty: '1', harga: '1000' }], 0), []);
  assert.deepEqual(cariSelisih([{ nama: 'A', qty: '1', harga: '1000' }], null), []);
});
