// Satuan dan isi per kemasan di server (PGlite): simpan, ulang kirim, state, rute baru dan lama.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, setSatuan, getState } from '../src/legacy/server/repo.js';
import { listTable } from '../src/legacy/server/master.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { buatRouter } from '../src/server/router.js';
import { validatePayload, validateSatuanPayload, fromServerState, formatKemasan } from '../src/legacy/core.js';

async function dbBaru() {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  await migrate(q);
  return q;
}
const beli = (id) => validatePayload({ clientId: id, tanggal: '2026-12-08', supplier: 'Grosir Jaya', tokoSimpan: 'A', items: [{ nama: 'Indomie Goreng', qty: 85, harga: 2500 }] }).value;
const sat = (body) => validateSatuanPayload({ clientId: 'satuan-0001', nama: 'Indomie Goreng', ...body }).value;

test('simpan satuan dan kemasan: muncul di state dan master, kirim ulang aman, stok tidak berubah', async () => {
  const q = await dbBaru();
  await savePembelian(q, beli('sat-beli-0001'));
  const r = await setSatuan(q, sat({ satuan: 'bks', kemasan: 'dus', isi: 40 }));
  assert.equal(r.ok, true);
  assert.equal((await setSatuan(q, sat({ satuan: 'bks', kemasan: 'dus', isi: 40 }))).ok, true, 'kiriman ulang dari antrean tidak error');
  const st = await getState(q);
  assert.deepEqual([st.produk[0].satuan, st.produk[0].kemasan, Number(st.produk[0].isi)], ['bks', 'dus', 40]);
  assert.equal(Number(st.produk[0].stok_a), 85);
  const db = fromServerState(st);
  const p = Object.values(db.produk)[0];
  assert.equal(formatKemasan(db.stok[p.id].A, p), '85 bks (2 dus + 5 bks)');
  const m = await listTable(q, 'produk');
  assert.equal(m.rows[0].kemasan, 'dus');
  assert.equal((await q('SELECT count(*)::int n FROM stok_mutasi'))[0].n, 1, 'mengatur satuan tidak menulis mutasi stok');
});

test('hapus kemasan: isi ikut kosong; produk belum ada → notFound; isi <= 1 ditolak database', async () => {
  const q = await dbBaru();
  await savePembelian(q, beli('sat-beli-0002'));
  await setSatuan(q, sat({ satuan: 'bks', kemasan: 'dus', isi: 40 }));
  await setSatuan(q, { ...sat({ satuan: 'bks' }), isi: 40 });
  const st = await getState(q);
  assert.deepEqual([st.produk[0].kemasan, st.produk[0].isi], [null, null]);
  assert.deepEqual(await setSatuan(q, validateSatuanPayload({ clientId: 'satuan-0002', nama: 'Tidak Ada', satuan: 'pcs' }).value), { notFound: true });
  await assert.rejects(() => q("UPDATE produk SET kemasan = 'dus', isi = 1"));
});

test('rute POST /api/operasional/satuan dan path lama /api/satuan', async () => {
  const q = await dbBaru();
  await savePembelian(q, beli('sat-beli-0003'));
  const h = makeHandlers({ getQuery: () => q, env: {} });
  const route = buatRouter(h);
  const kirim = (url, body) => route(new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  let r = await kirim('http://x/api/operasional/satuan', { clientId: 'satuan-0003', nama: 'Indomie Goreng', satuan: 'bks', kemasan: 'dus', isi: 40 });
  assert.equal(r.status, 200);
  r = await kirim('http://x/api/satuan', { clientId: 'satuan-0004', nama: 'indomie goreng', satuan: 'bks', kemasan: 'krt', isi: 24 });
  assert.equal(r.status, 200);
  assert.equal((await getState(q)).produk[0].kemasan, 'krt');
  r = await kirim('http://x/api/satuan', { clientId: 'satuan-0005', nama: 'Indomie Goreng', kemasan: 'dus' });
  assert.equal(r.status, 400);
  r = await kirim('http://x/api/satuan', { clientId: 'satuan-0006', nama: 'Belum Ada', satuan: 'pcs' });
  assert.equal(r.status, 400);
});
