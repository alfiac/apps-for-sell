import { test, beforeEach } from 'vitest';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { savePembelian, editPembelian, getState, getRevisi } from '../src/legacy/server/repo.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import {
  validatePayload, validateEditPayload, fromServerState, buildPayload,
  rowsFromLines, detectTotal, isNonItemLine, similarity, bestMatch, diffItems, checkOcr,
} from '../src/legacy/core.js';

const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
let pg, q;
beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(schema);
  q = async (t, p = []) => (await pg.query(t, p)).rows;
});

const ocr = {
  engine: 'tesseract.js@5.1.1', lang: 'ind+eng', width: 1200, height: 2000,
  lines: [
    { text: 'TOKO GROSIR MAKMUR', conf: 91, bbox: [10, 10, 600, 50] },
    { text: 'KOPI KPL API 10 x 1.500', conf: 72, bbox: [10, 80, 900, 120] },
    { text: 'T0TAL 15.000', conf: 64, bbox: [10, 150, 500, 190] },
  ],
};
const gt = [{ text: 'TOKO GROSIR MAKMUR', abaikan: false }, { text: 'KOPI KPL API 10 x 1.500', abaikan: false }, { text: 'TOTAL 15.000', abaikan: false }];

const create = (over = {}) => validatePayload({
  clientId: 'beli-1001', tanggal: '2026-12-05', supplier: 'Grosir Makmur', tokoSimpan: 'A',
  items: [{ nama: 'Kopi Kapal Api', teks: 'KOPI KPL API', qty: 10, harga: 1500 }],
  ocr, ocrGt: gt, ...over,
}).value;

test('simpan: OCR murni, teks koreksi, dan teks di nota tersimpan', async () => {
  await savePembelian(q, create());
  const [b] = await q('SELECT ocr, ocr_gt FROM pembelian');
  assert.equal(b.ocr.lines[2].text, 'T0TAL 15.000', 'OCR murni tidak diubah');
  assert.equal(b.ocr_gt[2].text, 'TOTAL 15.000');
  assert.deepEqual(b.ocr.lines[1].bbox, [10, 80, 900, 120]);
  const [it] = await q('SELECT nama, teks_nota FROM pembelian_item');
  assert.equal(it.nama, 'Kopi Kapal Api');
  assert.equal(it.teks_nota, 'KOPI KPL API');
});

test('alias dipelajari saat nama produk berbeda dari teks di nota', async () => {
  await savePembelian(q, create());
  const s = await getState(q);
  assert.deepEqual(s.alias.map((a) => [a.alias_key, a.nama]), [['kopi kpl api', 'Kopi Kapal Api']]);
  const db = fromServerState(s);
  assert.equal(db.alias['kopi kpl api'], 'Kopi Kapal Api');
  assert.equal(db.pembelian[0].items[0].teks, 'KOPI KPL API');
});

test('alias tidak dibuat bila teks sama dengan nama produk', async () => {
  await savePembelian(q, create({ items: [{ nama: 'Gula', teks: 'GULA', qty: 1, harga: 1 }] }));
  assert.equal((await getState(q)).alias.length, 0);
});

test('alias juga dipelajari dari edit (ganti nama produk), revisi bisa dibaca', async () => {
  const { id } = await savePembelian(q, create({ items: [{ nama: 'KOPI KPL API', teks: 'KOPI KPL API', qty: 10, harga: 1500 }] }));
  assert.equal((await getState(q)).alias.length, 0);
  await editPembelian(q, validateEditPayload({
    clientId: 'edit-1001', pembelianId: id, tanggal: '2026-12-05', supplier: 'Grosir Makmur', tokoSimpan: 'A',
    alasan: 'nama produk dibetulkan',
    items: [{ nama: 'Kopi Kapal Api', teks: 'KOPI KPL API', qty: 10, harga: 1500 }],
  }).value);
  const s = await getState(q);
  assert.equal(s.alias[0].nama, 'Kopi Kapal Api');
  const rev = await getRevisi(q, id);
  assert.equal(rev.length, 1);
  assert.equal(rev[0].alasan, 'nama produk dibetulkan');
  assert.equal(rev[0].sebelum.items[0].nama, 'KOPI KPL API');
  assert.equal(rev[0].sesudah.items[0].nama, 'Kopi Kapal Api');
  assert.match(rev[0].waktu, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
});

test('handler revisi: 400 untuk id salah, 200 dengan daftar', async () => {
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: {} });
  assert.equal((await h.getRevisiHandler(new Request('https://t/api/revisi?pembelianId=x'))).status, 400);
  const r = await h.getRevisiHandler(new Request('https://t/api/revisi?pembelianId=1'));
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).revisi, []);
});

test('validasi OCR: baris dan koreksi harus sejajar, bbox angka', () => {
  assert.equal(checkOcr(null, null), null);
  assert.equal(checkOcr(ocr, gt), null);
  assert.match(checkOcr(ocr, gt.slice(1)), /sejajar/);
  assert.match(checkOcr({ lines: [{ text: 'x', bbox: [1, 2, 3] }] }, null), /bbox/);
  assert.equal(validatePayload({ ...create(), ocrGt: gt.slice(1) }).ok, false);
});

test('payload dari perangkat membawa ocr, ocrGt, dan teks item', () => {
  const p = buildPayload({
    clientId: 'abcdefgh-1', tanggal: '2026-12-05', tokoSimpan: 'A', ocr, ocrGt: gt,
    items: [{ nama: 'Kopi Kapal Api', teks: 'KOPI KPL API', qty: 10, harga: 1500 }],
  });
  const v = validatePayload(p);
  assert.equal(v.ok, true);
  assert.equal(v.value.items[0].teksKey, 'kopi kpl api');
  assert.equal(v.value.ocr.lines.length, 3);
});

// ---------- logika di perangkat ----------
test('rowsFromLines: lewati baris bukan barang, pakai alias, simpan teks asli', () => {
  const lines = [
    'TOKO GROSIR MAKMUR',
    'Jl. Pasar Baru 12',
    'KOPI KPL API 10 x 1.500',
    'Gula 1 kg 15000',
    'SUBTOTAL 30.000',
    'TOTAL 30.000',
    'TUNAI 50.000',
    'KEMBALI 20.000',
  ];
  const rows = rowsFromLines(lines, { 'kopi kpl api': 'Kopi Kapal Api' });
  assert.deepEqual(rows.map((r) => r.nama), ['Kopi Kapal Api', 'Gula 1 kg 15000']);
  assert.equal(rows[0].teks, 'KOPI KPL API');
  assert.equal(rows[0].qty, '10');
  assert.equal(rows[0].harga, '1500');
  assert.equal(rows[1].qty, '', 'baris tak terbaca tetap muncul untuk dikoreksi');
});

test('detectTotal: ambil TOTAL, bukan SUBTOTAL', () => {
  assert.equal(detectTotal(['SUBTOTAL 30.000', 'DISKON 1.000', 'TOTAL 29.000', 'TUNAI 50.000']), 29000);
  assert.equal(detectTotal(['Grand Total: Rp 45.500']), 45500);
  assert.equal(detectTotal(['Indomie 5 x 3500']), null);
  assert.equal(isNonItemLine('Kembalian 2.000'), true);
  assert.equal(isNonItemLine('Indomie Goreng 5 x 3500'), false);
});

test('similarity dan bestMatch menyarankan produk yang mirip', () => {
  assert.ok(similarity('Kopi Kapal Api', 'kopi kapal api') === 1);
  assert.ok(similarity('Kopi Kpl Api', 'Kopi Kapal Api') > 0.8);
  const produk = [{ nama: 'Kopi Kapal Api', key: 'kopi kapal api' }, { nama: 'Gula Pasir', key: 'gula pasir' }];
  assert.equal(bestMatch('Kopi Kpl Api', produk).nama, 'Kopi Kapal Api');
  assert.equal(bestMatch('Sabun Mandi', produk), null);
  assert.equal(bestMatch('kopi kapal api', produk), null, 'sudah persis produk yang ada');
});

test('diffItems: sama, ubah, tambah, hapus', () => {
  const d = diffItems(
    [{ nama: 'Indomie', qty: 5, harga: 3500 }, { nama: 'Gula', qty: 2, harga: 14000 }, { nama: 'Kopi Kpl Api', qty: 10, harga: 1500 }],
    [{ nama: 'Indomie', qty: 4, harga: 3500 }, { nama: 'Gula', qty: 2, harga: 14000 }, { nama: 'Kopi Kapal Api', qty: 10, harga: 1500 }],
  );
  assert.deepEqual(d.map((x) => x.status), ['ubah', 'sama', 'tambah', 'hapus']);
  assert.equal(d[0].sebelum.qty, 5);
  assert.equal(d[0].sesudah.qty, 4);
  assert.equal(d[3].sebelum.nama, 'Kopi Kpl Api');
});

test('diffItems: ganti nama produk dengan teks nota sama tampil sebagai "ubah"', () => {
  const d = diffItems(
    [{ nama: 'KOPI KPL API', teks: 'KOPI KPL API', qty: 10, harga: 1500 }],
    [{ nama: 'Kopi Kapal Api', teks: 'KOPI KPL API', qty: 10, harga: 1500 }],
  );
  assert.deepEqual(d.map((x) => x.status), ['ubah']);
  assert.equal(d[0].sebelum.nama, 'KOPI KPL API');
  assert.equal(d[0].sesudah.nama, 'Kopi Kapal Api');
});

// ---------- parser format nota sungguhan ----------
import { parseLine as pl, parseQtyLine } from '../src/legacy/core.js';

test('parser: satuan, tanda @, Rp, dan subtotal di akhir', () => {
  const ok = (s, nama, qty, harga) => {
    const r = pl(s);
    assert.equal(r.error, null, s);
    assert.deepEqual([r.nama, r.qty, r.harga], [nama, qty, harga], s);
  };
  ok('GULA PASIR 2 KG x 14.000', 'GULA PASIR', 2, 14000);
  ok('INDOMIE GORENG 5 PCS @ 3.500', 'INDOMIE GORENG', 5, 3500);
  ok('Minyak Bimoli 2 x Rp 38.500', 'Minyak Bimoli', 2, 38500);
  ok('INDOMIE 5 x 3.500 17.500', 'INDOMIE', 5, 3500);
  ok('INDOMIE 5 x 3.500 = 17.500', 'INDOMIE', 5, 3500);
  ok('AQUA 600ML 24 3.000 72.000', 'AQUA 600ML', 24, 3000);
  ok('Beras 1,5 kg x 13.000', 'Beras', 1.5, 13000);
  // subtotal tidak cocok -> error, tapi qty dan harga tetap terbaca
  const bad = pl('INDOMIE 5 x 3.500 18.500');
  assert.match(bad.error, /subtotal/);
  assert.equal(bad.qty, 5);
  // tiga angka tanpa x yang tidak cocok -> tidak ditebak
  assert.notEqual(pl('Indomie 5 3500 99999').error, null);
});

test('parseQtyLine: baris tanpa nama', () => {
  assert.deepEqual(parseQtyLine('5 x 3.500 17.500'), { qty: 5, harga: 3500, subtotal: 17500 });
  assert.deepEqual(parseQtyLine('2 KG @ 14.000'), { qty: 2, harga: 14000, subtotal: null });
  assert.equal(parseQtyLine('TOTAL 45.000'), null);
  assert.equal(parseQtyLine('Indomie 5 x 3500'), null);
});

test('rowsFromLines: format dua baris dan peringatan subtotal', () => {
  const rows = rowsFromLines([
    'MINIMARKET BERKAH',
    'INDOMIE GORENG',
    '  5 PCS x 3.500     17.500',
    'KOPI KPL API',
    '10 x 1.500 15.000',
    'TEH BOTOL 12 x 4.000 48.000',
    'SABUN LIFEBUOY 3 x 5.500 15.500',
    'TOTAL 96.000',
  ]);
  assert.deepEqual(rows.map((r) => [r.nama, r.qty, r.harga, !!r.peringatan]), [
    ['INDOMIE GORENG', '5', '3500', false],
    ['KOPI KPL API', '10', '1500', false],
    ['TEH BOTOL', '12', '4000', false],
    ['SABUN LIFEBUOY', '3', '5500', true],
  ]);
});

test('subtotal: qty bulat harus persis; saran harga dari subtotal ÷ qty', () => {
  assert.match(pl('KRPK UDNG 5 x 9.509 47.500').error, /subtotal/, 'selisih 45 rupiah tertangkap');
  assert.equal(pl('Beras 1,5 x 13.333 20.000').error, null, 'qty pecahan boleh pembulatan');
  const rows = rowsFromLines(['KRPK UDNG 5 x 9.509 47.500', 'GULA PSR 1KG 10 x 17.000 176.000']);
  assert.equal(rows[0].saranHarga, '9500');
  assert.equal(rows[1].saranHarga, '17600');
  assert.ok(rows[0].peringatan);
});

test('rowsFromLines: baris alamat salah baca OCR tidak dianggap barang', () => {
  const rows = rowsFromLines(['TOKO SUMBER REJEKI', '31. Raya Cibubur 21', '05/12/2026 14:32', 'Beras Pandan Wangi 5 KG @ 15.500', 'Gula 1 kg 15000']);
  assert.deepEqual(rows.map((r) => r.nama), ['Beras Pandan Wangi', 'Gula 1 kg 15000']);
});
