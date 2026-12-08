import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, saveKeluar, getState } from '../src/legacy/server/repo.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { kosongkanData, mergeProduk } from '../src/legacy/server/master.js';
import { validatePayload, validateKeluarPayload, applyKeluar, emptyDb, applyPurchase, buildKeluarPayload } from '../src/legacy/core.js';

async function dbBaru() {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  const tx = (stmts) => pg.transaction(async (t) => { for (const [s, p] of stmts) await t.query(s, p ?? []); });
  await migrate(q);
  return { q, tx };
}
const beli = (id, toko, items) => validatePayload({ clientId: id, tanggal: '2026-12-05', supplier: 'Grosir', tokoSimpan: toko, items }).value;
const stok = async (q) => Object.fromEntries((await getState(q)).produk.map((p) => [p.nama, [Number(p.stok_a), Number(p.stok_b)]]));

test('barang rusak: stok toko itu berkurang, mutasi tercatat, kirim ulang aman', async () => {
  const { q } = await dbBaru();
  await savePembelian(q, beli('beli-k00001', 'A', [{ nama: 'Telur', qty: 30, harga: 2000 }]));
  const v = validateKeluarPayload({ clientId: 'keluar-0001', nama: 'telur', tokoKode: 'A', qty: 3, sebab: 'rusak', alasan: 'pecah' }).value;
  assert.equal((await saveKeluar(q, v)).duplikat, false);
  assert.deepEqual(await stok(q), { Telur: [27, 0] });
  assert.equal((await saveKeluar(q, v)).duplikat, true);
  assert.deepEqual(await stok(q), { Telur: [27, 0] }, 'tidak dobel');
  const m = await q("SELECT toko_kode, delta::float d FROM stok_mutasi WHERE jenis = 'keluar'");
  assert.deepEqual(m.map((r) => `${r.toko_kode}:${r.d}`), ['A:-3']);
  const beda = await q(`SELECT s.produk_id FROM stok s LEFT JOIN stok_mutasi m ON m.produk_id = s.produk_id AND m.toko_kode = s.toko_kode
    GROUP BY s.produk_id, s.toko_kode, s.qty HAVING s.qty <> COALESCE(SUM(m.delta), 0)`);
  assert.deepEqual(beda, [], 'buku mutasi tetap cocok dengan stok');
});

test('barang keluar: validasi, produk tidak dikenal, dan lewat endpoint', async () => {
  const { q } = await dbBaru();
  const dasar = { clientId: 'keluar-0002', nama: 'X', tokoKode: 'A', qty: 1, sebab: 'rusak' };
  assert.equal(validateKeluarPayload({ ...dasar, qty: 0 }).ok, false);
  assert.equal(validateKeluarPayload({ ...dasar, sebab: 'dicuri' }).ok, false);
  assert.equal(validateKeluarPayload({ ...dasar, tokoKode: 'toko salah!' }).ok, false);
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: {} });
  const r = await h.postKeluar(new Request('https://x', { method: 'POST', body: JSON.stringify({ ...dasar, clientId: 'keluar-0003', nama: 'Tidak Ada' }) }));
  assert.equal(r.status, 400);
});

test('gabung produk memindahkan riwayat keluar, kosongkan data menghapusnya', async () => {
  const { q, tx } = await dbBaru();
  await savePembelian(q, beli('beli-k00002', 'A', [{ nama: 'Gula', qty: 10, harga: 1 }, { nama: 'Gula Pasir', qty: 5, harga: 1 }]));
  await saveKeluar(q, validateKeluarPayload({ clientId: 'keluar-0004', nama: 'Gula', tokoKode: 'A', qty: 2, sebab: 'hilang' }).value);
  const id = async (n) => Number((await q('SELECT id FROM produk WHERE nama = $1', [n]))[0].id);
  await mergeProduk(q, tx, await id('Gula'), await id('Gula Pasir'));
  assert.equal((await q('SELECT count(*)::int n FROM stok_keluar'))[0].n, 1);
  await kosongkanData(tx);
  assert.equal((await q('SELECT count(*)::int n FROM stok_keluar'))[0].n, 0);
});

test('applyKeluar di HP mengurangi stok toko itu saja', () => {
  const db = emptyDb();
  applyPurchase(db, { tanggal: '2026-12-05', supplier: '', tokoSimpan: 'B', items: [{ nama: 'Susu', teks: 'Susu', qty: 6, harga: 100 }] });
  const id = Number(Object.keys(db.produk)[0]);
  applyKeluar(db, id, 'B', 2);
  assert.deepEqual([db.stok[id].A, db.stok[id].B], [0, 4]);
  assert.throws(() => applyKeluar(db, id, 'B', 0));
  assert.equal(buildKeluarPayload({ clientId: 'k', nama: ' Susu ', tokoKode: 'B', qty: 2, sebab: 'rusak', alasan: ' x ' }).alasan, 'x');
});
