import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, editPembelian, batalkanPembelian, getState, getLaporan } from '../src/legacy/server/repo.js';
import { listTable } from '../src/legacy/server/master.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { validatePayload, validateEditPayload, validateBatalPayload, fromServerState, applyBatal, applyPurchase, emptyDb } from '../src/legacy/core.js';

async function dbBaru() {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  await migrate(q);
  return q;
}
const beli = (id, tanggal, toko, items) => validatePayload({ clientId: id, tanggal, supplier: 'Grosir', tokoSimpan: toko, items }).value;
const batal = (pembelianId, clientId = 'batal-00001') => validateBatalPayload({ clientId, pembelianId, alasan: 'nota dobel' }).value;
const stok = async (q) => Object.fromEntries((await getState(q)).produk.map((p) => [p.nama, [Number(p.stok_a), Number(p.stok_b)]]));

test('batalkan: stok kembali, mutasi hapus, buku mutasi tetap cocok', async () => {
  const q = await dbBaru();
  await savePembelian(q, beli('bt-0000001', '2026-12-01', 'A', [{ nama: 'Indomie', qty: 10, harga: 3000 }]));
  const { id } = await savePembelian(q, beli('bt-0000002', '2026-12-04', 'A', [{ nama: 'Indomie', qty: 5, harga: 3500 }, { nama: 'Gula', qty: 2, harga: 14000 }]));
  assert.deepEqual(await stok(q), { Gula: [2, 0], Indomie: [15, 0] });
  assert.equal((await batalkanPembelian(q, batal(id))).duplikat, false);
  assert.deepEqual(await stok(q), { Gula: [0, 0], Indomie: [10, 0] });
  const m = await q("SELECT count(*)::int n FROM stok_mutasi WHERE jenis = 'hapus'");
  assert.equal(m[0].n, 2);
  const beda = await q(`SELECT s.produk_id FROM stok s LEFT JOIN stok_mutasi m ON m.produk_id = s.produk_id AND m.toko_kode = s.toko_kode
    GROUP BY s.produk_id, s.toko_kode, s.qty HAVING s.qty <> COALESCE(SUM(m.delta), 0)`);
  assert.deepEqual(beda, []);
});

test('pembelian batal tidak dihitung di riwayat, laporan, dan harga beli; tetap ada di Master', async () => {
  const q = await dbBaru();
  await savePembelian(q, beli('bt-0000003', '2026-12-01', 'A', [{ nama: 'Indomie', qty: 10, harga: 3000 }]));
  const { id } = await savePembelian(q, beli('bt-0000004', '2026-12-04', 'B', [{ nama: 'Indomie', qty: 10, harga: 9999 }]));
  await batalkanPembelian(q, batal(id));
  const st = await getState(q);
  assert.equal(st.pembelian.length, 1);
  const db = fromServerState(st);
  const [p] = Object.values(db.produk);
  assert.deepEqual(db.harga[p.id], { terakhir: 3000, rata: 3000 }, 'harga salah dari nota batal tidak dipakai');
  assert.equal((await getLaporan(q, {})).pembelian.length, 1);
  const m = await listTable(q, 'pembelian', {});
  assert.deepEqual(m.rows.map((r) => r.status).sort(), ['aktif', 'dibatalkan']);
  assert.equal(m.rows.find((r) => r.status === 'dibatalkan').alasan_batal, 'nota dobel');
});

test('kirim ulang aman; batal dari perangkat lain dianggap selesai; edit setelah batal ditolak', async () => {
  const q = await dbBaru();
  const { id } = await savePembelian(q, beli('bt-0000005', '2026-12-04', 'A', [{ nama: 'Teh', qty: 4, harga: 1 }]));
  await batalkanPembelian(q, batal(id));
  assert.equal((await batalkanPembelian(q, batal(id))).duplikat, true);
  assert.equal((await batalkanPembelian(q, batal(id, 'batal-lain1'))).duplikat, true);
  assert.deepEqual(await stok(q), { Teh: [0, 0] }, 'stok tidak dikurangi dua kali');
  const e = await editPembelian(q, validateEditPayload({ clientId: 'edit-bt001', pembelianId: id, tanggal: '2026-12-04', tokoSimpan: 'A', alasan: 'x', items: [{ nama: 'Teh', qty: 1, harga: 1 }] }).value);
  assert.equal(e.notFound, true);
  assert.equal((await batalkanPembelian(q, batal(999))).notFound, true);
});

test('handler: validasi alasan, 404, 201 lalu 200', async () => {
  const q = await dbBaru();
  const { id } = await savePembelian(q, beli('bt-0000006', '2026-12-04', 'A', [{ nama: 'Kopi', qty: 1, harga: 1 }]));
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: {} });
  const post = (b) => h.postBatal(new Request('https://x', { method: 'POST', body: JSON.stringify(b) }));
  assert.equal((await post({ clientId: 'batal-h0001', pembelianId: id, alasan: ' ' })).status, 400);
  assert.equal((await post({ clientId: 'batal-h0001', pembelianId: 999, alasan: 'x' })).status, 404);
  assert.equal((await post({ clientId: 'batal-h0002', pembelianId: id, alasan: 'x' })).status, 201);
  assert.equal((await post({ clientId: 'batal-h0002', pembelianId: id, alasan: 'x' })).status, 200);
});

test('applyBatal di HP', () => {
  const db = emptyDb();
  const rec = applyPurchase(db, { tokoSimpan: 'B', items: [{ nama: 'Gula', qty: 3, harga: 1 }] });
  applyBatal(db, rec);
  const [p] = Object.values(db.produk);
  assert.deepEqual(db.stok[p.id], { A: 0, B: 0 });
  assert.equal(db.pembelian.length, 0);
});
