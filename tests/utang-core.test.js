// Status pembayaran nota (lunas / tempo) dan daftar utang supplier: logika di HP (tanpa database).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  buildPayload, validatePayload, buildBayarPayload, validateBayarPayload, applyBayar, daftarUtang, fromServerState,
  tambahHari, selisihHari, emptyDb, applyPurchase,
} from '../src/legacy/core.js';

const item = [{ nama: 'Indomie', qty: 10, harga: 3000 }];

test('tambahHari dan selisihHari melewati akhir bulan dan tahun', () => {
  assert.equal(tambahHari('2026-12-25', 14), '2027-01-08');
  assert.equal(tambahHari('2026-02-20', 10), '2026-03-02');
  assert.equal(selisihHari('2026-12-08', '2026-12-01'), -7);
  assert.equal(selisihHari('2026-12-31', '2027-01-01'), 1);
});

test('payload pembelian: tempo wajib jatuh tempo, tidak boleh sebelum tanggal nota; versi lama dianggap lunas', () => {
  const dasar = { clientId: 'utang-0001', tanggal: '2026-12-08', supplier: 'Grosir Jaya', tokoSimpan: 'A', items: item };
  const p = buildPayload({ ...dasar, bayar: 'tempo', jatuhTempo: '2026-12-22' });
  assert.equal(p.bayar, 'tempo');
  assert.equal(p.jatuhTempo, '2026-12-22');
  const v = validatePayload(p);
  assert.equal(v.ok, true);
  assert.equal(v.value.bayar, 'tempo');
  assert.equal(v.value.jatuhTempo, '2026-12-22');

  // lunas: jatuh tempo dibuang
  assert.equal(buildPayload({ ...dasar, bayar: 'lunas', jatuhTempo: '2026-12-22' }).jatuhTempo, null);
  // antrean dari versi lama (tanpa field bayar)
  const lama = validatePayload(dasar);
  assert.equal(lama.ok, true);
  assert.equal(lama.value.bayar, 'lunas');
  assert.equal(lama.value.jatuhTempo, null);

  assert.match(validatePayload({ ...dasar, bayar: 'tempo' }).error, /jatuh tempo/);
  assert.match(validatePayload({ ...dasar, bayar: 'tempo', jatuhTempo: '2026-12-01' }).error, /sebelum tanggal nota/);
  assert.match(validatePayload({ ...dasar, bayar: 'tempo', jatuhTempo: '2026-02-30' }).error, /jatuh tempo/);
  assert.match(validatePayload({ ...dasar, bayar: 'cicil' }).error, /lunas atau tempo/);
});

test('payload ubah pembayaran', () => {
  const ok = validateBayarPayload(buildBayarPayload({ clientId: 'bayar-0001', pembelianId: 7, bayar: 'lunas', jatuhTempo: '2026-12-22', catatan: ' transfer ' }));
  assert.deepEqual(ok, { ok: true, value: { clientId: 'bayar-0001', pembelianId: 7, bayar: 'lunas', jatuhTempo: null, catatan: 'transfer' } });
  const tempo = validateBayarPayload({ clientId: 'bayar-0002', pembelianId: '8', bayar: 'tempo', jatuhTempo: '2027-01-05' });
  assert.equal(tempo.ok, true);
  assert.equal(tempo.value.pembelianId, 8);
  assert.equal(validateBayarPayload({ clientId: 'bayar-0003', pembelianId: 8, bayar: 'tempo' }).ok, false);
  assert.equal(validateBayarPayload({ clientId: 'x', pembelianId: 8, bayar: 'lunas' }).ok, false);
  assert.equal(validateBayarPayload({ clientId: 'bayar-0004', pembelianId: 0, bayar: 'lunas' }).ok, false);
  assert.equal(validateBayarPayload(null).ok, false);
});

test('daftarUtang: gabung riwayat HP dan utang lama dari server, status telat/segera, per supplier', () => {
  const db = fromServerState({
    toko: [{ kode: 'A', nama: 'Toko A', aktif: true }, { kode: 'B', nama: 'Toko B', aktif: true }],
    produk: [],
    pembelian: [
      { id: 10, client_id: 'c10', tanggal: '2026-12-01', supplier: 'Grosir Jaya', toko_kode: 'A', total: '300000', bayar: 'tempo', jatuh_tempo: '2026-12-05', items: [] },
      { id: 11, client_id: 'c11', tanggal: '2026-12-06', supplier: 'grosir  jaya', toko_kode: 'B', total: '200000', bayar: 'tempo', jatuh_tempo: '2026-12-10', items: [] },
      { id: 12, client_id: 'c12', tanggal: '2026-12-07', supplier: 'Toko Makmur', toko_kode: 'A', total: '50000', bayar: 'lunas', jatuh_tempo: null, items: [] },
    ],
    utang: [
      // sama dengan riwayat (tidak dihitung dua kali)
      { id: 10, client_id: 'c10', tanggal: '2026-12-01', supplier: 'Grosir Jaya', toko_kode: 'A', total: '300000', jatuh_tempo: '2026-12-05' },
      { id: 11, client_id: 'c11', tanggal: '2026-12-06', supplier: 'grosir  jaya', toko_kode: 'B', total: '200000', jatuh_tempo: '2026-12-10' },
      // nota lama di luar 200 riwayat terakhir
      { id: 3, client_id: 'c3', tanggal: '2026-10-01', supplier: 'Toko Makmur', toko_kode: 'A', total: '125000', jatuh_tempo: '2026-12-31' },
    ],
  });
  assert.equal(db.pembelian.find((p) => p.id === 10).bayar, 'tempo');
  assert.equal(db.pembelian.find((p) => p.id === 12).bayar, 'lunas');
  assert.ok(db.nextId > 12);

  const u = daftarUtang(db, '2026-12-08');
  assert.deepEqual(u.nota.map((n) => [n.id, n.status, n.sisaHari]), [[10, 'telat', -3], [11, 'segera', 2], [3, 'nanti', 23]]);
  assert.equal(u.total, 625000);
  assert.deepEqual(u.telat, { jumlah: 1, total: 300000 });
  assert.deepEqual(u.segera, { jumlah: 1, total: 200000 });
  // supplier dengan penulisan beda (huruf besar, spasi) digabung
  assert.deepEqual(u.perSupplier.map((s) => [s.supplier, s.total, s.jumlah, s.telat, s.terdekat]), [
    ['Grosir Jaya', 500000, 2, 1, '2026-12-05'],
    ['Toko Makmur', 125000, 1, 0, '2026-12-31'],
  ]);
});

test('applyBayar: lunas keluar dari utang, tempo ubah jatuh tempo, juga untuk nota yang hanya ada di daftar utang', () => {
  const db = emptyDb();
  db.utang = [{ id: 3, clientId: 'c3', tanggal: '2026-10-01', supplier: 'Makmur', tokoSimpan: 'A', total: 125000, jatuhTempo: '2026-11-01' }];
  const rec = applyPurchase(db, { tanggal: '2026-12-08', supplier: 'Jaya', tokoSimpan: 'A', items: item });
  Object.assign(rec, { bayar: 'tempo', jatuhTempo: '2026-12-22', lokal: true });
  assert.deepEqual(daftarUtang(db, '2026-12-08').nota.map((n) => [n.id, n.lokal]), [[3, false], [rec.id, true]]);

  applyBayar(db, 3, { bayar: 'tempo', jatuhTempo: '2027-01-15' });
  assert.equal(db.utang[0].jatuhTempo, '2027-01-15');
  assert.equal(daftarUtang(db, '2026-12-08').telat.jumlah, 0);

  applyBayar(db, rec.id, { bayar: 'lunas' }, '2026-12-09T03:00:00Z');
  assert.equal(rec.bayar, 'lunas');
  assert.equal(rec.lunasPada, '2026-12-09T03:00:00Z');
  assert.equal(rec.jatuhTempo, '2026-12-22', 'jatuh tempo lama tetap sebagai jejak');
  applyBayar(db, 3, { bayar: 'lunas' });
  const u = daftarUtang(db, '2026-12-08');
  assert.equal(u.nota.length, 0);
  assert.equal(u.total, 0);
  assert.deepEqual(u.perSupplier, []);

  // nota lunas dijadikan tempo (salah pilih saat simpan)
  applyBayar(db, rec.id, { bayar: 'tempo', jatuhTempo: '2026-12-20' });
  assert.equal(rec.lunasPada, null);
  assert.deepEqual(daftarUtang(db, '2026-12-08').nota.map((n) => n.id), [rec.id]);
});

test('daftarUtang aman untuk db lama tanpa utang dan tanpa field bayar', () => {
  const db = emptyDb();
  applyPurchase(db, { tanggal: '2026-12-08', supplier: 'Jaya', tokoSimpan: 'A', items: item });
  const u = daftarUtang(db, '2026-12-08');
  assert.equal(u.nota.length, 0);
  assert.equal(u.total, 0);
});
