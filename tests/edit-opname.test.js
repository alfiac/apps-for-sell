import { test, beforeEach } from 'vitest';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { savePembelian, editPembelian, saveOpname, getState } from '../src/legacy/server/repo.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import {
  validatePayload, validateEditPayload, validateOpnamePayload, fromServerState,
  emptyDb, applyPurchase, applyEdit, applyOpname,
  parseAngka, validateRow, rowsFromText, summarizeRows,
} from '../src/legacy/core.js';

const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
let pg, q;

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(schema);
  await pg.exec(schema); // skema harus aman dijalankan dua kali (deploy ulang)
  q = async (t, p = []) => (await pg.query(t, p)).rows;
});

const create = (over = {}) => validatePayload({
  clientId: 'beli-0001', tanggal: '2026-12-04', supplier: 'Grosir', tokoSimpan: 'A',
  items: [{ nama: 'Indomie', qty: 5, harga: 3500 }, { nama: 'Gula', qty: 2, harga: 14000 }],
  ...over,
}).value;

const edit = (pembelianId, over = {}) => validateEditPayload({
  clientId: 'edit-0001', pembelianId, tanggal: '2026-12-04', supplier: 'Grosir', tokoSimpan: 'A',
  alasan: 'salah baca OCR',
  items: [{ nama: 'Indomie', qty: 3, harga: 3500 }, { nama: 'Gula', qty: 2, harga: 14000 }],
  ...over,
}).value;

async function stok() {
  const s = await getState(q);
  return Object.fromEntries(s.produk.map((p) => [p.nama, [Number(p.stok_a), Number(p.stok_b)]]));
}

test('edit qty: stok hanya berubah sebesar selisih, revisi tercatat', async () => {
  const { id } = await savePembelian(q, create());
  const r = await editPembelian(q, edit(id));
  assert.equal(r.duplikat, false);
  assert.deepEqual(await stok(), { Indomie: [3, 0], Gula: [2, 0] });
  const [rev] = await q('SELECT alasan, sebelum, sesudah FROM pembelian_revisi');
  assert.equal(rev.alasan, 'salah baca OCR');
  assert.equal(Number(rev.sebelum.items[0].qty), 5);
  assert.equal(rev.sesudah.items[0].qty, 3);
  const s = await getState(q);
  assert.equal(Number(s.pembelian[0].jumlah_revisi), 1);
  assert.equal(Number(s.pembelian[0].total), 3 * 3500 + 2 * 14000);
});

test('edit pindah toko A ke B: stok A kembali, stok B bertambah', async () => {
  const { id } = await savePembelian(q, create());
  await editPembelian(q, edit(id, { tokoSimpan: 'B', items: [{ nama: 'Indomie', qty: 5, harga: 3500 }, { nama: 'Gula', qty: 2, harga: 14000 }] }));
  assert.deepEqual(await stok(), { Indomie: [0, 5], Gula: [0, 2] });
});

test('edit ganti produk (OCR salah nama) dan hapus baris', async () => {
  const { id } = await savePembelian(q, create({ items: [{ nama: 'Kopi Kpl Api', qty: 10, harga: 1500 }, { nama: 'Gula', qty: 2, harga: 14000 }] }));
  await editPembelian(q, edit(id, { items: [{ nama: 'Kopi Kapal Api', qty: 10, harga: 1500 }] }));
  const s = await stok();
  assert.deepEqual(s['Kopi Kpl Api'], [0, 0]);
  assert.deepEqual(s['Kopi Kapal Api'], [10, 0]);
  assert.deepEqual(s['Gula'], [0, 0]);
  const items = await q('SELECT nama FROM pembelian_item ORDER BY id');
  assert.deepEqual(items.map((i) => i.nama), ['Kopi Kapal Api']);
});

test('edit dikirim ulang (clientId sama) tidak mengubah stok dua kali', async () => {
  const { id } = await savePembelian(q, create());
  await editPembelian(q, edit(id));
  const again = await editPembelian(q, edit(id));
  assert.equal(again.duplikat, true);
  assert.deepEqual(await stok(), { Indomie: [3, 0], Gula: [2, 0] });
  assert.equal((await q('SELECT count(*)::int n FROM pembelian_revisi'))[0].n, 1);
});

test('dua edit berurutan dihitung dari kondisi terakhir', async () => {
  const { id } = await savePembelian(q, create());
  await editPembelian(q, edit(id));                                                        // Indomie 5 -> 3
  await editPembelian(q, edit(id, { clientId: 'edit-0002', items: [{ nama: 'Indomie', qty: 8, harga: 3500 }] })); // -> 8, Gula dihapus
  assert.deepEqual(await stok(), { Indomie: [8, 0], Gula: [0, 0] });
});

test('edit pembelian yang tidak ada -> notFound', async () => {
  const r = await editPembelian(q, edit(999));
  assert.equal(r.notFound, true);
});

test('opname: set stok, catat sebelum/sesudah, toko lain tidak berubah', async () => {
  await savePembelian(q, create({ items: [{ nama: 'Indomie', qty: 5, harga: 3500 }] }));
  await savePembelian(q, create({ clientId: 'beli-0002', tokoSimpan: 'B', items: [{ nama: 'Indomie', qty: 4, harga: 3500 }] }));
  const v = validateOpnamePayload({ clientId: 'opn-00001', nama: 'indomie', tokoKode: 'A', qtyBaru: 2, alasan: 'hitung fisik' }).value;
  const r = await saveOpname(q, v);
  assert.equal(r.sebelum, 5);
  assert.deepEqual(await stok(), { Indomie: [2, 4] });
  const again = await saveOpname(q, v);
  assert.equal(again.duplikat, true);
  const s = await getState(q);
  assert.equal(s.opname.length, 1);
  assert.equal(s.opname[0].alasan, 'hitung fisik');
  assert.equal(Number(s.opname[0].qty_sesudah), 2);
});

test('opname produk baru: dibuat dengan stok toko lain 0', async () => {
  const v = validateOpnamePayload({ clientId: 'opn-00002', nama: 'Sabun', tokoKode: 'B', qtyBaru: 7, alasan: 'stok awal' }).value;
  await saveOpname(q, v);
  assert.deepEqual(await stok(), { Sabun: [0, 7] });
});

test('validasi edit dan opname menolak data tanpa alasan atau id salah', () => {
  const base = { clientId: 'edit-0009', pembelianId: 1, tanggal: '2026-12-04', tokoSimpan: 'A', items: [{ nama: 'X', qty: 1, harga: 1 }] };
  assert.equal(validateEditPayload({ ...base, alasan: ' ' }).ok, false);
  assert.equal(validateEditPayload({ ...base, alasan: 'ok', pembelianId: 'abc' }).ok, false);
  assert.equal(validateEditPayload({ ...base, alasan: 'ok' }).ok, true);
  assert.equal(validateOpnamePayload({ clientId: 'opn-00003', nama: 'X', tokoKode: 'A', qtyBaru: -1, alasan: 'x' }).ok, false);
  assert.equal(validateOpnamePayload({ clientId: 'opn-00003', nama: 'X', tokoKode: 'A', qtyBaru: 0, alasan: '' }).ok, false);
});

test('handler edit: 404 untuk pembelian tidak ada, 201 lalu 200', async () => {
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: {} });
  const post = (b) => h.postEdit(new Request('https://t/api/pembelian-edit', { method: 'POST', body: JSON.stringify(b) }));
  const body = { clientId: 'edit-0100', pembelianId: 1, tanggal: '2026-12-04', supplier: '', tokoSimpan: 'A', alasan: 'x', items: [{ nama: 'X', qty: 1, harga: 1 }] };
  assert.equal((await post(body)).status, 404);
  await savePembelian(q, create());
  assert.equal((await post(body)).status, 201);
  assert.equal((await post(body)).status, 200);
});

// ---------- logika di perangkat ----------
test('applyEdit lokal sama hasilnya dengan server (selisih + pindah toko)', () => {
  const db = emptyDb();
  const rec = applyPurchase(db, { tokoSimpan: 'A', items: [{ nama: 'Indomie', qty: 5, harga: 3500 }] });
  applyEdit(db, rec, { tokoSimpan: 'B', items: [{ nama: 'Indomie', qty: 3, harga: 3500 }, { nama: 'Teh', qty: 1, harga: 4000 }] });
  const byName = Object.fromEntries(Object.values(db.produk).map((p) => [p.nama, db.stok[p.id]]));
  assert.deepEqual(byName.Indomie, { A: 0, B: 3 });
  assert.deepEqual(byName.Teh, { A: 0, B: 1 });
  assert.equal(rec.revisi, 1);
  assert.equal(rec.total, 3 * 3500 + 4000);
});

test('applyEdit menolak data salah tanpa mengubah stok', () => {
  const db = emptyDb();
  const rec = applyPurchase(db, { tokoSimpan: 'A', items: [{ nama: 'Indomie', qty: 5, harga: 3500 }] });
  assert.throws(() => applyEdit(db, rec, { tokoSimpan: 'A', items: [{ nama: 'Indomie', qty: 0, harga: 1 }] }));
  const [p] = Object.values(db.produk);
  assert.deepEqual(db.stok[p.id], { A: 5, B: 0 });
});

test('applyOpname lokal', () => {
  const db = emptyDb();
  applyPurchase(db, { tokoSimpan: 'A', items: [{ nama: 'Indomie', qty: 5, harga: 3500 }] });
  const [p] = Object.values(db.produk);
  assert.deepEqual(applyOpname(db, p.id, 'A', 2), { sebelum: 5, sesudah: 2 });
  assert.deepEqual(db.stok[p.id], { A: 2, B: 0 });
  assert.throws(() => applyOpname(db, p.id, 'A', -1));
});

test('editor: parseAngka, validateRow, rowsFromText, summarizeRows', () => {
  assert.equal(parseAngka('3.500'), 3500);
  assert.equal(parseAngka('14,000'), 14000);
  assert.equal(parseAngka('1,5', { desimal: true }), 1.5);
  assert.ok(Number.isNaN(parseAngka('abc')));
  assert.deepEqual(validateRow({ nama: 'Gula', qty: '2', harga: '14.000' }), {});
  assert.deepEqual(Object.keys(validateRow({ nama: '', qty: '', harga: 'x' })).sort(), ['harga', 'nama', 'qty']);

  const rows = rowsFromText('Indomie 5 x 3500\nGula 1 kg 15000');
  assert.deepEqual(rows[0], { nama: 'Indomie', qty: '5', harga: '3500' });
  assert.equal(rows[1].nama, 'Gula 1 kg 15000', 'baris tak terbaca tetap muncul untuk dikoreksi');
  assert.equal(rows[1].qty, '');

  const s = summarizeRows([{ nama: 'Indomie', qty: '5', harga: '3.500' }, rows[1]], '20.000');
  assert.equal(s.total, 17500);
  assert.equal(s.errors, 1);
  assert.equal(s.selisih, 2500);
});

test('fromServerState membawa clientId, revisi, total nota, dan opname', async () => {
  const { id } = await savePembelian(q, create({ totalNota: 45500 }));
  await editPembelian(q, edit(id));
  await saveOpname(q, validateOpnamePayload({ clientId: 'opn-00004', nama: 'Gula', tokoKode: 'A', qtyBaru: 1, alasan: 'rusak' }).value);
  const db = fromServerState(await getState(q));
  assert.equal(db.pembelian[0].clientId, 'beli-0001');
  assert.equal(db.pembelian[0].revisi, 1);
  assert.equal(db.opname[0].alasan, 'rusak');
  assert.equal(db.opname[0].sebelum, 2);
});
