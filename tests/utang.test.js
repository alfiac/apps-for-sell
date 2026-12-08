// Status pembayaran nota dan utang supplier di server (PGlite).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, batalkanPembelian, simpanBayar, getState } from '../src/legacy/server/repo.js';
import { listTable } from '../src/legacy/server/master.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { buatRouter } from '../src/server/router.js';
import { validatePayload, validateBatalPayload, validateBayarPayload, fromServerState, daftarUtang } from '../src/legacy/core.js';

async function dbBaru() {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  await migrate(q);
  return q;
}
const beli = (id, tanggal, extra = {}) => validatePayload({
  clientId: id, tanggal, supplier: 'Grosir Jaya', tokoSimpan: 'A', items: [{ nama: 'Indomie', qty: 10, harga: 3000 }], ...extra,
}).value;
const bayar = (clientId, pembelianId, b, jatuhTempo, catatan) => validateBayarPayload({ clientId, pembelianId, bayar: b, jatuhTempo, catatan }).value;

test('nota tempo tersimpan dengan jatuh tempo dan muncul di daftar utang; nota lama default lunas', async () => {
  const q = await dbBaru();
  await savePembelian(q, beli('ut-0000001', '2026-12-01'));
  const { id } = await savePembelian(q, beli('ut-0000002', '2026-12-02', { bayar: 'tempo', jatuhTempo: '2026-12-16' }));
  const st = await getState(q);
  assert.deepEqual(st.pembelian.map((p) => [p.bayar, p.jatuh_tempo]).sort(), [['lunas', null], ['tempo', '2026-12-16']]);
  assert.equal(st.utang.length, 1);
  assert.equal(Number(st.utang[0].id), id);
  assert.equal(Number(st.utang[0].total), 30000);
  const u = daftarUtang(fromServerState(st), '2026-12-17');
  assert.deepEqual(u.telat, { jumlah: 1, total: 30000 });
});

test('tandai lunas: keluar dari utang, tercatat, kirim ulang aman; jadikan tempo lagi', async () => {
  const q = await dbBaru();
  const { id } = await savePembelian(q, beli('ut-0000003', '2026-12-02', { bayar: 'tempo', jatuhTempo: '2026-12-16' }));
  const r = await simpanBayar(q, bayar('bayar-00001', id, 'lunas', null, 'transfer BCA'));
  assert.deepEqual(r, { id, bayar: 'lunas', duplikat: false });
  assert.equal((await simpanBayar(q, bayar('bayar-00001', id, 'lunas'))).duplikat, true, 'client_id sama tidak dicatat dua kali');
  let st = await getState(q);
  assert.equal(st.utang.length, 0);
  assert.equal(st.pembelian[0].bayar, 'lunas');
  assert.equal(st.pembelian[0].jatuh_tempo, '2026-12-16', 'jatuh tempo lama tetap sebagai jejak');
  assert.ok(st.pembelian[0].lunas_pada);
  assert.equal((await q('SELECT count(*)::int n FROM pembelian_bayar'))[0].n, 1);

  await simpanBayar(q, bayar('bayar-00002', id, 'tempo', '2026-12-30'));
  st = await getState(q);
  assert.equal(st.utang.length, 1);
  assert.equal(st.utang[0].jatuh_tempo, '2026-12-30');
  assert.equal(st.pembelian[0].lunas_pada, null);

  const m = await listTable(q, 'pembelian_bayar', {});
  assert.deepEqual(m.rows.map((x) => [x.bayar, x.catatan]), [['tempo', ''], ['lunas', 'transfer BCA']]);
});

test('nota batal tidak dihitung utang dan tidak bisa diubah pembayarannya', async () => {
  const q = await dbBaru();
  const { id } = await savePembelian(q, beli('ut-0000004', '2026-12-02', { bayar: 'tempo', jatuhTempo: '2026-12-16' }));
  await batalkanPembelian(q, validateBatalPayload({ clientId: 'batal-ut01', pembelianId: id, alasan: 'nota dobel' }).value);
  assert.equal((await getState(q)).utang.length, 0);
  assert.equal((await simpanBayar(q, bayar('bayar-00003', id, 'lunas'))).notFound, true);
  assert.equal((await simpanBayar(q, bayar('bayar-00004', 999, 'lunas'))).notFound, true);
});

test('endpoint pembelian-bayar (path lama dan modul operasional)', async () => {
  const q = await dbBaru();
  const { id } = await savePembelian(q, beli('ut-0000005', '2026-12-02', { bayar: 'tempo', jatuhTempo: '2026-12-16' }));
  const h = makeHandlers({ getQuery: () => q, env: { APP_TOKEN: 'tok-uji' } });
  const route = buatRouter(h);
  const post = (path, body) => route(new Request(`http://x/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-token': 'tok-uji' }, body: JSON.stringify(body) }));
  assert.equal((await post('pembelian-bayar', { clientId: 'bayar-00005', pembelianId: id, bayar: 'tempo' })).status, 400);
  assert.equal((await post('pembelian-bayar', { clientId: 'bayar-00005', pembelianId: id, bayar: 'tempo', jatuhTempo: '2026-12-20' })).status, 201);
  assert.equal((await post('operasional/pembelian/bayar', { clientId: 'bayar-00006', pembelianId: id, bayar: 'lunas' })).status, 201);
  assert.equal((await post('operasional/pembelian/bayar', { clientId: 'bayar-00006', pembelianId: id, bayar: 'lunas' })).status, 200);
  assert.equal((await post('pembelian-bayar', { clientId: 'bayar-00007', pembelianId: 999, bayar: 'lunas' })).status, 404);
  const tanpaToken = await route(new Request('http://x/api/pembelian-bayar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }));
  assert.equal(tanpaToken.status, 401);
});

test('pembelian tempo dengan jatuh tempo sebelum tanggal nota ditolak', () => {
  const v = validatePayload({ clientId: 'ut-0000006', tanggal: '2026-12-10', tokoSimpan: 'A', items: [{ nama: 'Teh', qty: 1, harga: 1 }], bayar: 'tempo', jatuhTempo: '2026-12-09' });
  assert.equal(v.ok, false);
});
