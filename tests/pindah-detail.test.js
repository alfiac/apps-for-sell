import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, savePindah, getState } from '../src/legacy/server/repo.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { kosongkanData } from '../src/legacy/server/master.js';
import { validatePayload, validatePindahPayload, applyPindah, emptyDb, applyPurchase, detailProduk, peringatanNota } from '../src/legacy/core.js';

async function dbBaru() {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  const tx = (stmts) => pg.transaction(async (t) => { for (const [s, p] of stmts) await t.query(s, p ?? []); });
  await migrate(q);
  return { q, tx };
}
const beli = (id, toko, items) => validatePayload({ clientId: id, tanggal: '2026-12-05', supplier: 'Grosir', tokoSimpan: toko, items }).value;
const stok = async (q) => Object.fromEntries((await getState(q)).produk.map((p) => [p.nama, [Number(p.stok_a), Number(p.stok_b)]]));

test('pindah stok A -> B: stok berubah, mutasi tercatat, kirim ulang aman', async () => {
  const { q } = await dbBaru();
  await savePembelian(q, beli('beli-p00001', 'A', [{ nama: 'Indomie', qty: 10, harga: 3500 }]));
  const v = validatePindahPayload({ clientId: 'pindah-0001', nama: 'indomie', dari: 'A', ke: 'B', qty: 4, alasan: 'stok B habis' }).value;
  assert.equal((await savePindah(q, v)).duplikat, false);
  assert.deepEqual(await stok(q), { Indomie: [6, 4] });
  assert.equal((await savePindah(q, v)).duplikat, true);
  assert.deepEqual(await stok(q), { Indomie: [6, 4] }, 'tidak dobel');
  const m = await q("SELECT toko_kode, delta::float d FROM stok_mutasi WHERE jenis = 'pindah' ORDER BY id");
  assert.deepEqual(m.map((r) => `${r.toko_kode}:${r.d}`), ['A:-4', 'B:4']);
  // buku mutasi tetap cocok dengan stok
  const beda = await q(`SELECT s.produk_id FROM stok s LEFT JOIN stok_mutasi m ON m.produk_id = s.produk_id AND m.toko_kode = s.toko_kode
    GROUP BY s.produk_id, s.toko_kode, s.qty HAVING s.qty <> COALESCE(SUM(m.delta), 0)`);
  assert.deepEqual(beda, []);
});

test('pindah: validasi dan produk tidak dikenal', async () => {
  const { q } = await dbBaru();
  assert.equal(validatePindahPayload({ clientId: 'pindah-0002', nama: 'X', dari: 'A', ke: 'A', qty: 1 }).ok, false);
  assert.equal(validatePindahPayload({ clientId: 'pindah-0002', nama: 'X', dari: 'A', ke: 'B', qty: 0 }).ok, false);
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: {} });
  const r = await h.postPindah(new Request('https://x', { method: 'POST', body: JSON.stringify({ clientId: 'pindah-0003', nama: 'Tidak Ada', dari: 'A', ke: 'B', qty: 1 }) }));
  assert.equal(r.status, 400);
});

test('kosongkan data juga mengosongkan riwayat pindah', async () => {
  const { q, tx } = await dbBaru();
  await savePembelian(q, beli('beli-p00002', 'A', [{ nama: 'Gula', qty: 3, harga: 1 }]));
  await savePindah(q, validatePindahPayload({ clientId: 'pindah-0004', nama: 'Gula', dari: 'A', ke: 'B', qty: 1 }).value);
  await kosongkanData(tx);
  assert.equal((await q('SELECT count(*)::int n FROM stok_pindah'))[0].n, 0);
});

test('applyPindah di HP', () => {
  const db = emptyDb();
  applyPurchase(db, { tokoSimpan: 'A', items: [{ nama: 'Teh', qty: 5, harga: 1 }] });
  const [p] = Object.values(db.produk);
  assert.deepEqual({ ...applyPindah(db, p.id, 'A', 'B', 2) }, { A: 3, B: 2 });
  assert.throws(() => applyPindah(db, p.id, 'A', 'A', 1));
});

test('detailProduk: riwayat terbaru dulu, harga terakhir dan rata-rata tertimbang', () => {
  const pembelian = [
    { tanggal: '2026-11-01', supplier: 'A', tokoSimpan: 'A', items: [{ produkId: 1, nama: 'Indomie', qty: 10, harga: 3000 }] },
    { tanggal: '2026-12-01', supplier: 'B', tokoSimpan: 'B', items: [{ produkId: 1, nama: 'Indomie', qty: 30, harga: 3400 }, { produkId: 2, nama: 'Gula', qty: 1, harga: 1 }] },
  ];
  const d = detailProduk(pembelian, { id: 1, key: 'indomie' });
  assert.equal(d.jumlahBeli, 2);
  assert.equal(d.riwayat[0].tanggal, '2026-12-01');
  assert.equal(d.hargaTerakhir, 3400);
  assert.equal(d.hargaRata, (10 * 3000 + 30 * 3400) / 40);
  assert.deepEqual([d.hargaMin, d.hargaMax], [3000, 3400]);
});

test('peringatanNota: tanggal mundur, masa depan, opname setelah tanggal nota', () => {
  const items = [{ nama: 'Indomie' }, { nama: 'Gula' }];
  const op = [{ nama: 'INDOMIE', tokoKode: 'A', waktu: '2026-12-03 10:00' }, { nama: 'Gula', tokoKode: 'B', waktu: '2026-12-04 10:00' }];
  const w = peringatanNota({ tanggal: '2026-11-20', toko: 'A', items }, op, '2026-12-05');
  assert.equal(w.length, 2);
  assert.match(w[0], /15 hari/);
  assert.match(w[1], /INDOMIE di Toko A .* 2026-12-03/);
  assert.deepEqual(peringatanNota({ tanggal: '2026-12-05', toko: 'A', items }, op, '2026-12-05'), []);
  assert.match(peringatanNota({ tanggal: '2026-12-09', toko: 'A', items }, [], '2026-12-05')[0], /masa depan/);
});
