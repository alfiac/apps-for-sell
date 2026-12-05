import { test, beforeEach } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, editPembelian, saveOpname, getState } from '../src/legacy/server/repo.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { makeMasterToken, verifyMasterToken, checkPassword, listTable, mergeProduk, TABLES } from '../src/legacy/server/master.js';
import { validatePayload, validateEditPayload, validateOpnamePayload } from '../src/legacy/core.js';

let pg, q, tx;
beforeEach(async () => {
  pg = new PGlite();
  q = async (t, p = []) => (await pg.query(t, p)).rows;
  tx = (stmts) => pg.transaction(async (t) => { for (const [s, p] of stmts) await t.query(s, p ?? []); });
  await migrate(q);
});

const beli = (over = {}) => validatePayload({
  clientId: `beli-${Math.random().toString(36).slice(2, 10)}`, tanggal: '2026-12-05', supplier: 'Grosir Makmur', tokoSimpan: 'A',
  items: [{ nama: 'Indomie', qty: 5, harga: 3500 }], ...over,
}).value;

// stok harus selalu sama dengan jumlah buku mutasi
async function cekBukuMutasi() {
  const beda = await q(`
    SELECT s.produk_id, s.toko_kode, s.qty, COALESCE(SUM(m.delta), 0) AS jumlah
    FROM stok s LEFT JOIN stok_mutasi m ON m.produk_id = s.produk_id AND m.toko_kode = s.toko_kode
    GROUP BY s.produk_id, s.toko_kode, s.qty
    HAVING s.qty <> COALESCE(SUM(m.delta), 0)`);
  assert.deepEqual(beda, [], 'stok sama dengan jumlah mutasi');
}

test('buku mutasi: pembelian, edit, dan opname tercatat dan selalu cocok dengan stok', async () => {
  const { id } = await savePembelian(q, beli());
  await editPembelian(q, validateEditPayload({
    clientId: 'edit-00001', pembelianId: id, tanggal: '2026-12-05', supplier: 'Grosir Makmur', tokoSimpan: 'B',
    alasan: 'pindah toko', items: [{ nama: 'Indomie', qty: 3, harga: 3500 }],
  }).value);
  await saveOpname(q, validateOpnamePayload({ clientId: 'opn-000001', nama: 'Indomie', tokoKode: 'B', qtyBaru: 2, alasan: 'hitung' }).value);
  const m = await q('SELECT jenis, toko_kode, delta::float AS delta FROM stok_mutasi ORDER BY id');
  assert.deepEqual(m.map((r) => `${r.jenis}:${r.toko_kode}:${r.delta}`), ['pembelian:A:5', 'edit:A:-5', 'edit:B:3', 'opname:B:-1']);
  await cekBukuMutasi();
});

test('kirim ulang pembelian tidak menulis mutasi dua kali', async () => {
  const p = beli({ clientId: 'beli-sama-01' });
  await savePembelian(q, p);
  await savePembelian(q, p);
  assert.equal((await q('SELECT count(*)::int n FROM stok_mutasi'))[0].n, 1);
  await cekBukuMutasi();
});

test('supplier dicatat sebagai tabel dan muncul di state', async () => {
  await savePembelian(q, beli({ supplier: 'Grosir Makmur' }));
  await savePembelian(q, beli({ supplier: '  grosir   makmur ' }));
  await savePembelian(q, beli({ supplier: 'Toko Sumber Rejeki' }));
  const s = await q('SELECT nama FROM supplier ORDER BY id');
  assert.equal(s.length, 2, 'nama sama (beda spasi/kapital) satu supplier');
  const st = await getState(q);
  assert.equal(st.supplier.length, 2);
  const linked = await q('SELECT count(*)::int n FROM pembelian WHERE supplier_id IS NOT NULL');
  assert.equal(linked[0].n, 3);
});

test('migrasi mengisi supplier dan saldo awal dari data lama', async () => {
  const old = new PGlite();
  const oq = async (t, p = []) => (await old.query(t, p)).rows;
  const { SCHEMA_SQL } = await import('../src/legacy/server/schema.js');
  await old.exec(SCHEMA_SQL.slice(0, SCHEMA_SQL.indexOf('-- ---------- v0.5')));
  await oq("INSERT INTO produk (nama, key) VALUES ('Gula', 'gula')");
  await oq("INSERT INTO stok (produk_id, toko_kode, qty) VALUES (1, 'A', 7), (1, 'B', 0)");
  await oq("INSERT INTO pembelian (client_id, tanggal, supplier, toko_kode, total) VALUES ('lama-0001', '2026-12-01', 'Grosir Lama', 'A', 1)");
  await migrate(oq);
  const sa = await oq("SELECT jenis, delta::float AS d FROM stok_mutasi");
  assert.deepEqual(sa, [{ jenis: 'saldo_awal', d: 7 }]);
  assert.equal((await oq('SELECT supplier_id FROM pembelian'))[0].supplier_id != null, true);
});

test('token master: berlaku, ditolak bila diubah atau kedaluwarsa', () => {
  const t = makeMasterToken('rahasia', 1000);
  assert.equal(verifyMasterToken(t, 'rahasia', 2000), true);
  assert.equal(verifyMasterToken(t, 'lain', 2000), false);
  assert.equal(verifyMasterToken(t + 'x', 'rahasia', 2000), false);
  assert.equal(verifyMasterToken(t, 'rahasia', 1000 + 13 * 3600 * 1000), false);
  assert.equal(checkPassword('rahasia', 'rahasia'), true);
  assert.equal(checkPassword('Rahasia', 'rahasia'), false);
  assert.equal(checkPassword('x', ''), false);
});

test('listTable: semua tabel bisa dibaca, cari dan halaman bekerja', async () => {
  for (let i = 0; i < 3; i++) await savePembelian(q, beli({ items: [{ nama: `Produk ${i}`, qty: 1, harga: 100 }] }));
  for (const name of Object.keys(TABLES)) {
    const r = await listTable(q, name, {});
    assert.ok(Array.isArray(r.rows), name);
  }
  const all = await listTable(q, 'produk', { limit: 2, page: 1 });
  assert.equal(all.total, 3);
  assert.equal(all.rows.length, 2);
  const p2 = await listTable(q, 'produk', { limit: 2, page: 2 });
  assert.equal(p2.rows.length, 1);
  const cari = await listTable(q, 'produk', { cari: 'produk 1' });
  assert.deepEqual(cari.rows.map((r) => r.nama), ['Produk 1']);
  const persen = await listTable(q, 'produk', { cari: '%' });
  assert.equal(persen.total, 0, 'karakter % dicari apa adanya');
  await assert.rejects(listTable(q, 'pg_user', {}), /Tabel tidak dikenal/);
});

test('gabung produk: item, alias, stok, mutasi pindah; nama lama jadi alias', async () => {
  await savePembelian(q, beli({ items: [{ nama: 'Kopi Kpl Api', qty: 10, harga: 1500 }] }));
  await savePembelian(q, beli({ tokoSimpan: 'B', items: [{ nama: 'Kopi Kapal Api', qty: 4, harga: 1500 }] }));
  const ids = Object.fromEntries((await q('SELECT id, nama FROM produk')).map((r) => [r.nama, Number(r.id)]));
  const r = await mergeProduk(q, tx, ids['Kopi Kpl Api'], ids['Kopi Kapal Api']);
  assert.equal(r.ke, 'Kopi Kapal Api');
  const st = await getState(q);
  assert.deepEqual(st.produk.map((p) => [p.nama, Number(p.stok_a), Number(p.stok_b)]), [['Kopi Kapal Api', 10, 4]]);
  assert.deepEqual(st.alias.map((a) => [a.alias_key, a.nama]), [['kopi kpl api', 'Kopi Kapal Api']]);
  assert.equal((await q('SELECT count(*)::int n FROM pembelian_item WHERE produk_id = $1', [ids['Kopi Kapal Api']]))[0].n, 2);
  assert.equal((await q("SELECT aksi FROM master_log"))[0].aksi, 'gabung_produk');
  await cekBukuMutasi();
  await assert.rejects(mergeProduk(q, tx, ids['Kopi Kapal Api'], ids['Kopi Kapal Api']), /berbeda/);
});

test('handler master: tanpa password env 403, password salah 401, alur lengkap', async () => {
  const off = makeHandlers({ getQuery: () => q, getTx: () => tx, putBlob: async () => ({}), env: {} });
  assert.equal((await off.postMasterLogin(new Request('https://t/x', { method: 'POST', body: '{"password":"a"}' }))).status, 403);

  const h = makeHandlers({ getQuery: () => q, getTx: () => tx, putBlob: async () => ({}), env: { MASTER_PASSWORD: 'kunci-panjang-123' }, loginDelayMs: 0 });
  const login = (pw) => h.postMasterLogin(new Request('https://t/x', { method: 'POST', body: JSON.stringify({ password: pw }) }));
  assert.equal((await login('salah')).status, 401);
  const ok = await login('kunci-panjang-123');
  assert.equal(ok.status, 200);
  const { token, tabel } = await ok.json();
  assert.ok(tabel.some((t) => t.id === 'stok_mutasi'));

  assert.equal((await h.getMasterTable(new Request('https://t/api/master-table?tabel=produk'))).status, 401);
  await savePembelian(q, beli());
  const r = await h.getMasterTable(new Request('https://t/api/master-table?tabel=produk', { headers: { 'x-master-token': token } }));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).rows[0].nama, 'Indomie');

  const pid = Number((await q('SELECT id FROM produk'))[0].id);
  const act = (b) => h.postMasterAction(new Request('https://t/x', { method: 'POST', body: JSON.stringify(b), headers: { 'x-master-token': token } }));
  assert.equal((await act({ aksi: 'arsip', id: pid })).status, 200);
  assert.equal((await getState(q)).produk[0].aktif, false);
  assert.equal((await act({ aksi: 'aktifkan', id: pid })).status, 200);
  assert.equal((await act({ aksi: 'hapus-semua' })).status, 400);
});
