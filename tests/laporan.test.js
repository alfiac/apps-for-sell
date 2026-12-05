import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, getLaporan } from '../src/legacy/server/repo.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { validatePayload, rekapPengeluaran, rentangPeriode } from '../src/legacy/core.js';

const nota = (clientId, tanggal, supplier, toko, items) =>
  validatePayload({ clientId, tanggal, supplier, tokoSimpan: toko, items }).value;

test('rekapPengeluaran: total, per supplier, per toko, produk, perubahan harga', () => {
  const data = [
    { tanggal: '2026-11-03', supplier: 'Grosir A', tokoSimpan: 'A', total: 35000, items: [{ nama: 'Indomie', qty: 10, harga: 3500 }] },
    { tanggal: '2026-12-01', supplier: 'Grosir A', tokoSimpan: 'B', total: 38000, items: [{ nama: 'indomie', qty: 10, harga: 3800 }] },
    { tanggal: '2026-12-02', supplier: 'Toko B', tokoSimpan: 'A', total: 28000, items: [{ nama: 'Gula', qty: 2, harga: 14000 }] },
  ];
  const r = rekapPengeluaran(data, '2026-11-01', '2026-12-31');
  assert.equal(r.total, 101000);
  assert.equal(r.jumlahNota, 3);
  assert.deepEqual(r.perToko, { A: 63000, B: 38000 });
  assert.deepEqual(r.perSupplier.map((s) => [s.nama, s.total, s.nota]), [['Grosir A', 73000, 2], ['Toko B', 28000, 1]]);
  assert.deepEqual(r.perBulan.map((b) => [b.bulan, b.total]), [['2026-11', 35000], ['2026-12', 66000]]);
  assert.equal(r.produkTerbesar[0].total, 73000, 'Indomie digabung walau beda kapital');
  assert.equal(r.perubahanHarga[0].awal, 3500);
  assert.equal(r.perubahanHarga[0].akhir, 3800);
  assert.equal(Math.round(r.perubahanHarga[0].persen), 9);
  const des = rekapPengeluaran(data, '2026-12-01', '2026-12-31');
  assert.equal(des.total, 66000);
});

test('rentangPeriode', () => {
  assert.deepEqual(rentangPeriode('bulan-ini', '2026-12-05'), { dari: '2026-12-01', sampai: '2026-12-05' });
  assert.deepEqual(rentangPeriode('bulan-lalu', '2026-12-05'), { dari: '2026-11-01', sampai: '2026-11-30' });
  assert.deepEqual(rentangPeriode('bulan-lalu', '2026-01-10'), { dari: '2025-12-01', sampai: '2025-12-31' });
  assert.deepEqual(rentangPeriode('3-bulan', '2026-02-10'), { dari: '2025-12-01', sampai: '2026-02-10' });
  assert.deepEqual(rentangPeriode('7-hari', '2026-03-02'), { dari: '2026-02-24', sampai: '2026-03-02' });
  assert.deepEqual(rentangPeriode('tahun-ini', '2026-12-05'), { dari: '2026-01-01', sampai: '2026-12-05' });
});

test('getLaporan + handler: rentang tanggal dan nama produk terkini', async () => {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  await migrate(q);
  await savePembelian(q, nota('lap-000001', '2026-11-20', 'Grosir A', 'A', [{ nama: 'Indomie', qty: 10, harga: 3500 }]));
  await savePembelian(q, nota('lap-000002', '2026-12-02', 'Grosir A', 'B', [{ nama: 'Gula', qty: 2, harga: 14000 }]));
  const r = await getLaporan(q, { dari: '2026-12-01', sampai: '2026-12-31' });
  assert.equal(r.pembelian.length, 1);
  assert.equal(r.pembelian[0].items[0].nama, 'Gula');
  const semua = await getLaporan(q, {});
  assert.equal(semua.pembelian.length, 2);
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: { APP_TOKEN: 't' } });
  assert.equal((await h.getLaporanHandler(new Request('https://x/api/laporan'))).status, 401);
  const ok = await h.getLaporanHandler(new Request('https://x/api/laporan?dari=2026-11-01&sampai=salah', { headers: { 'x-app-token': 't' } }));
  assert.equal((await ok.json()).pembelian.length, 2, 'tanggal tidak valid diabaikan');
});
