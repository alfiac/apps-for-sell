import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, savePindah, saveKeluar, saveOpname, getKartuStok } from '../src/legacy/server/repo.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { validatePayload, validatePindahPayload, validateKeluarPayload, validateOpnamePayload, kartuStok } from '../src/legacy/core.js';

async function dbBaru() {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  await migrate(q);
  return q;
}

test('kartu stok: urut waktu, ada keterangan, saldo berjalan cocok dengan stok', async () => {
  const q = await dbBaru();
  await savePembelian(q, validatePayload({ clientId: 'beli-ks0001', tanggal: '2026-12-05', supplier: 'Grosir Makmur', tokoSimpan: 'A', items: [{ nama: 'Telur', qty: 30, harga: 2000 }] }).value);
  await savePindah(q, validatePindahPayload({ clientId: 'pindah-ks01', nama: 'Telur', dari: 'A', ke: 'B', qty: 10, alasan: 'B habis' }).value);
  await saveKeluar(q, validateKeluarPayload({ clientId: 'keluar-ks01', nama: 'Telur', tokoKode: 'B', qty: 2, sebab: 'rusak', alasan: 'pecah' }).value);
  await saveOpname(q, validateOpnamePayload({ clientId: 'opname-ks01', nama: 'Telur', tokoKode: 'A', qtyBaru: 18, alasan: 'hitung ulang' }).value);

  const r = await getKartuStok(q, { key: 'telur' });
  assert.equal(r.produk.nama, 'Telur');
  const k = kartuStok(r.mutasi);
  assert.deepEqual(k.map((m) => m.jenis), ['pembelian', 'pindah', 'pindah', 'keluar', 'opname']);
  assert.match(k[0].ket, /Grosir Makmur/);
  assert.match(k[3].ket, /Rusak · pecah/);
  assert.match(k[4].ket, /hitung ulang/);
  const akhir = k.at(-1);
  assert.deepEqual([akhir.saldoA, akhir.saldoB, akhir.saldo], [18, 8, 26]);
  const st = (await q("SELECT toko_kode, qty::float AS qty FROM stok s JOIN produk p ON p.id = s.produk_id WHERE p.key = 'telur' ORDER BY toko_kode")).map((x) => x.qty);
  assert.deepEqual(st, [akhir.saldoA, akhir.saldoB], 'saldo kartu = stok sekarang');
});

test('kartu stok: endpoint, produk tidak dikenal, dan nama kosong', async () => {
  const q = await dbBaru();
  await savePembelian(q, validatePayload({ clientId: 'beli-ks0002', tanggal: '2026-12-05', supplier: '', tokoSimpan: 'B', items: [{ nama: 'Gula', qty: 5, harga: 1 }] }).value);
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: {} });
  const get = (u) => h.getKartuStokHandler(new Request(`https://x/api/kartu-stok${u}`));
  assert.equal((await get('?nama=gula')).status, 200);
  assert.equal((await get('?nama=Tidak%20Ada')).status, 404);
  assert.equal((await get('')).status, 400);
});

test('kartuStok: saldo berjalan per toko', () => {
  const k = kartuStok([{ toko: 'A', delta: 5 }, { toko: 'B', delta: 3 }, { toko: 'A', delta: -2 }]);
  assert.deepEqual(k.map((m) => [m.saldoA, m.saldoB, m.saldo]), [[5, 0, 5], [5, 3, 8], [3, 3, 6]]);
});
