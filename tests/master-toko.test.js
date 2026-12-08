import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, editPembelian, batalkanPembelian, getState, setBatas } from '../src/legacy/server/repo.js';
import { tambahToko, ubahToko } from '../src/legacy/server/master.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import {
  validatePayload, validateEditPayload, validateBatalPayload, validateBatasPayload, fromServerState,
  applyPurchase, applyEdit, applyBatal, emptyDb, rapikanAlokasi, perluKulak, kartuStok,
} from '../src/legacy/core.js';

async function dbBaru() {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  const tx = (stmts) => pg.transaction(async (t) => { for (const [s, p] of stmts) await t.query(s, p ?? []); });
  await migrate(q);
  return { q, tx };
}
const beli = (id, toko, items, tanggal = '2026-12-04') => {
  const r = validatePayload({ clientId: id, tanggal, supplier: 'Grosir', tokoSimpan: toko, items });
  assert.ok(r.ok, r.error);
  return r.value;
};
const stokDari = async (q) => Object.fromEntries((await getState(q)).produk.map((p) => [p.nama, Object.fromEntries(Object.entries(p.stok).map(([k, v]) => [k, Number(v)]))]));
const selisihBuku = (q) => q(`SELECT s.produk_id FROM stok s LEFT JOIN stok_mutasi m ON m.produk_id = s.produk_id AND m.toko_kode = s.toko_kode
  GROUP BY s.produk_id, s.toko_kode, s.qty HAVING s.qty <> COALESCE(SUM(m.delta), 0)`);

test('master toko: tambah, nama kembar ditolak, ubah nama, arsip', async () => {
  const { q, tx } = await dbBaru();
  const c = await tambahToko(q, tx, 'Toko Cabang');
  assert.equal(c.kode, 'C');
  await assert.rejects(tambahToko(q, tx, 'toko cabang'), /sudah dipakai/);
  await ubahToko(q, tx, 'C', { nama: 'Cabang Pasar' });
  const toko = (await getState(q)).toko;
  assert.deepEqual(toko.map((t) => [t.kode, t.nama, t.aktif]), [['A', 'Toko A', true], ['B', 'Toko B', true], ['C', 'Cabang Pasar', true]]);
  await ubahToko(q, tx, 'C', { aktif: false });
  assert.equal((await getState(q)).toko[2].aktif, false);
  await ubahToko(q, tx, 'A', { nama: 'Toko Depan' });
  assert.equal((await getState(q)).toko[0].nama, 'Toko Depan');
});

test('arsip toko ditolak bila masih ada stok, dan harus tersisa satu toko aktif', async () => {
  const { q, tx } = await dbBaru();
  await savePembelian(q, beli('mt-0000001', 'A', [{ nama: 'Gula', qty: 3, harga: 14000 }]));
  await assert.rejects(ubahToko(q, tx, 'A', { aktif: false }), /masih punya stok/);
  await ubahToko(q, tx, 'B', { aktif: false });
  await assert.rejects(ubahToko(q, tx, 'A', { aktif: false }), /satu toko aktif|masih punya stok/);
});

test('alokasi: satu barang dibagi ke A, B, dan toko baru; edit dan batal membalikkan persis', async () => {
  const { q, tx } = await dbBaru();
  await tambahToko(q, tx, 'Cabang');
  const r = await savePembelian(q, beli('mt-0000002', 'A', [
    { nama: 'Indomie', qty: 10, harga: 3000, alokasi: { A: 6, B: 3, C: 1 } },
    { nama: 'Gula', qty: 2, harga: 14000 },
  ]));
  assert.deepEqual(await stokDari(q), { Indomie: { A: 6, B: 3, C: 1 }, Gula: { A: 2, B: 0, C: 0 } });
  assert.deepEqual(await selisihBuku(q), []);

  const e = validateEditPayload({ clientId: 'edit-00001', pembelianId: r.id, alasan: 'koreksi', tanggal: '2026-12-04', supplier: 'Grosir', tokoSimpan: 'A',
    items: [{ nama: 'Indomie', qty: 10, harga: 3000, alokasi: { A: 2, B: 8 } }, { nama: 'Gula', qty: 2, harga: 14000 }] });
  assert.ok(e.ok, e.error);
  await editPembelian(q, e.value);
  const s1 = await stokDari(q);
  assert.deepEqual({ A: Number(s1.Indomie.A), B: Number(s1.Indomie.B), C: Number(s1.Indomie.C) }, { A: 2, B: 8, C: 0 });
  assert.deepEqual(await selisihBuku(q), []);

  await batalkanPembelian(q, validateBatalPayload({ clientId: 'batal-00001', pembelianId: r.id, alasan: 'dobel' }).value);
  const s2 = await stokDari(q);
  for (const p of Object.values(s2)) for (const n of Object.values(p)) assert.equal(Number(n), 0);
  assert.deepEqual(await selisihBuku(q), []);
});

test('alokasi tidak pas jumlahnya ditolak; kode toko tak dikenal ditolak handler', async () => {
  const { q, tx } = await dbBaru();
  assert.equal(validatePayload({ clientId: 'mt-0000003', tanggal: '2026-12-04', tokoSimpan: 'A', items: [{ nama: 'X', qty: 5, harga: 1, alokasi: { A: 2, B: 2 } }] }).ok, false);
  assert.throws(() => rapikanAlokasi({ A: 1 }, 2, 'A'), /harus 2/);
  assert.equal(rapikanAlokasi({ A: 5 }, 5, 'A'), null, 'semua ke toko utama = tanpa alokasi');
  const h = makeHandlers({ getQuery: () => q, getTx: () => tx, putBlob: async () => ({}), env: {} });
  const kirim = (body) => h.postPembelian(new Request('https://x', { method: 'POST', body: JSON.stringify(body) }));
  const salah = await kirim({ clientId: 'mt-0000004', tanggal: '2026-12-04', tokoSimpan: 'Z', items: [{ nama: 'X', qty: 1, harga: 1 }] });
  assert.equal(salah.status, 400);
  const ok = await kirim({ clientId: 'mt-0000005', tanggal: '2026-12-04', tokoSimpan: 'A', items: [{ nama: 'X', qty: 1, harga: 1 }] });
  assert.equal(ok.status, 201);
  await ubahToko(q, tx, 'B', { aktif: false });
  const arsip = await kirim({ clientId: 'mt-0000006', tanggal: '2026-12-04', tokoSimpan: 'B', items: [{ nama: 'X', qty: 1, harga: 1 }] });
  assert.equal(arsip.status, 400);
});

test('batas minimum per toko dinamis dan perluKulak mengikuti toko aktif', async () => {
  const { q, tx } = await dbBaru();
  await tambahToko(q, tx, 'Cabang');
  await savePembelian(q, beli('mt-0000007', 'A', [{ nama: 'Teh', qty: 3, harga: 5000, alokasi: { A: 1, C: 2 } }]));
  await setBatas(q, validateBatasPayload({ clientId: 'batas-00009', nama: 'Teh', min: { A: 2, C: 5, ZZ: 1 } }).value);
  const db = fromServerState(await getState(q));
  const [p] = Object.values(db.produk);
  assert.deepEqual([db.batas[p.id].A, db.batas[p.id].C, db.batas[p.id].B], [2, 5, null]);
  assert.deepEqual(perluKulak(db).map((x) => [x.toko, x.kurang]).sort(), [['A', 1], ['C', 3]]);
});

test('lokal: applyPurchase/Edit/Batal dengan alokasi sama dengan server', () => {
  fromServerState({ produk: [], toko: [{ kode: 'A', nama: 'A' }, { kode: 'B', nama: 'B' }, { kode: 'C', nama: 'C' }] });
  const db = emptyDb();
  const rec = applyPurchase(db, { tanggal: '2026-12-04', supplier: 'G', tokoSimpan: 'A', items: [{ nama: 'Kopi', qty: 10, harga: 1000, alokasi: { A: 4, C: 6 } }] });
  const id = rec.items[0].produkId;
  assert.deepEqual([db.stok[id].A, db.stok[id].B, db.stok[id].C], [4, 0, 6]);
  applyEdit(db, rec, { tanggal: '2026-12-04', supplier: 'G', tokoSimpan: 'B', items: [{ nama: 'Kopi', qty: 10, harga: 1000 }] });
  assert.deepEqual([db.stok[id].A, db.stok[id].B, db.stok[id].C], [0, 10, 0]);
  applyBatal(db, rec);
  assert.deepEqual([db.stok[id].A, db.stok[id].B, db.stok[id].C], [0, 0, 0]);
  assert.throws(() => applyPurchase(db, { tanggal: '2026-12-04', supplier: 'G', tokoSimpan: 'A', items: [{ nama: 'X', qty: 3, harga: 1, alokasi: { A: 1 } }] }), /harus 3/);
  assert.equal(kartuStok([{ toko: 'C', delta: 2 }, { toko: 'A', delta: 1 }])[1].saldo, 3);
});
