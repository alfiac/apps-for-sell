// Satuan dan isi per kemasan: logika di HP (tanpa server).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  emptyDb, findOrCreateProduk, fromServerState, rapikanSatuan, buildSatuanPayload, validateSatuanPayload, applySatuan,
  formatKemasan, kemasanDiTeks, konversiKemasan, validateRow, summarizeRows,
} from '../src/legacy/core.js';

const cid = 'satuan-0001';

test('rapikanSatuan: huruf kecil, titik dibuang, kosong = null', () => {
  assert.equal(rapikanSatuan(' DUS. '), 'dus');
  assert.equal(rapikanSatuan('Bks'), 'bks');
  assert.equal(rapikanSatuan(''), null);
  assert.equal(rapikanSatuan(null), null);
});

test('validasi satuan: kemasan butuh isi > 1, isi butuh kemasan, kemasan beda dengan satuan', () => {
  const ok = validateSatuanPayload(buildSatuanPayload({ clientId: cid, nama: ' Indomie Goreng ', satuan: 'BKS', kemasan: 'Dus', isi: '40' }));
  assert.deepEqual(ok, { ok: true, value: { clientId: cid, nama: 'Indomie Goreng', key: 'indomie goreng', satuan: 'bks', kemasan: 'dus', isi: 40 } });
  assert.equal(validateSatuanPayload({ clientId: cid, nama: 'X', kemasan: 'dus' }).ok, false);
  assert.equal(validateSatuanPayload({ clientId: cid, nama: 'X', isi: 40 }).ok, false);
  assert.equal(validateSatuanPayload({ clientId: cid, nama: 'X', kemasan: 'dus', isi: 1 }).ok, false);
  assert.equal(validateSatuanPayload({ clientId: cid, nama: 'X', kemasan: 'dus', isi: 'abc' }).ok, false);
  assert.equal(validateSatuanPayload({ clientId: cid, nama: 'X', satuan: 'dus', kemasan: 'dus', isi: 10 }).ok, false);
  assert.equal(validateSatuanPayload({ clientId: 'pendek', nama: 'X' }).ok, false);
  // hanya satuan dasar, tanpa kemasan: boleh; semua kosong = hapus pengaturan
  assert.deepEqual(validateSatuanPayload({ clientId: cid, nama: 'Gula', satuan: 'kg' }).value, { clientId: cid, nama: 'Gula', key: 'gula', satuan: 'kg', kemasan: null, isi: null });
  assert.equal(validateSatuanPayload({ clientId: cid, nama: 'Gula' }).ok, true);
});

test('applySatuan menyimpan ke produk di HP; tanpa kemasan isi ikut dihapus', () => {
  const db = emptyDb();
  const p = findOrCreateProduk(db, 'Indomie Goreng');
  applySatuan(db, p.id, { satuan: 'bks', kemasan: 'dus', isi: 40 });
  assert.deepEqual([db.produk[p.id].satuan, db.produk[p.id].kemasan, db.produk[p.id].isi], ['bks', 'dus', 40]);
  applySatuan(db, p.id, { satuan: 'bks', kemasan: null, isi: 40 });
  assert.deepEqual([db.produk[p.id].kemasan, db.produk[p.id].isi], [null, null]);
  assert.throws(() => applySatuan(db, 999, { satuan: 'x' }));
});

test('formatKemasan: stok dalam satuan dasar dipecah ke kemasan', () => {
  const p = { satuan: 'bks', kemasan: 'dus', isi: 40 };
  assert.equal(formatKemasan(85, p), '85 bks (2 dus + 5 bks)');
  assert.equal(formatKemasan(80, p), '80 bks (2 dus)');
  assert.equal(formatKemasan(39, p), '39 bks');
  assert.equal(formatKemasan(-3, p), '-3 bks');
  assert.equal(formatKemasan(1200, p), '1.200 bks (30 dus)');
  assert.equal(formatKemasan(12, { satuan: 'kg' }), '12 kg');
  assert.equal(formatKemasan(12, null), '12');
  assert.equal(formatKemasan(2.5, { satuan: 'kg' }), '2,5 kg');
  assert.equal(formatKemasan(25, { satuan: 'pcs', kemasan: 'lsn', isi: 12 }), '25 pcs (2 lsn + 1 pcs)');
});

test('kemasanDiTeks: kenali kata kemasan di teks nota tanpa salah kena nama lain', () => {
  assert.equal(kemasanDiTeks('INDOMIE GRG 2 DUS x 95.000', 'dus'), true);
  assert.equal(kemasanDiTeks('Aqua 1 Dus.', 'dus'), true);
  assert.equal(kemasanDiTeks('INDOMIE KRT', 'krt'), true);
  assert.equal(kemasanDiTeks('DUSTER kain lap', 'dus'), false);
  assert.equal(kemasanDiTeks('Indomie Goreng', 'dus'), false);
  assert.equal(kemasanDiTeks('Indomie', null), false);
});

test('konversiKemasan: qty × isi, harga ÷ isi, pembagian toko ikut dikali', () => {
  assert.deepEqual(konversiKemasan({ qty: '2', harga: '100.000' }, 40), { qty: '80', harga: '2500', pas: true, selisih: 0 });
  assert.deepEqual(konversiKemasan({ qty: '1,5', harga: '96000' }, 40), { qty: '60', harga: '2400', pas: true, selisih: 0 });
  const bagi = konversiKemasan({ qty: '3', harga: '120000', alokasi: { A: '2', B: '1' } }, 40);
  assert.deepEqual(bagi.alokasi, { A: '80', B: '40' });
  // harga tidak habis dibagi: dibulatkan ke rupiah, selisih subtotal dilaporkan
  const bulat = konversiKemasan({ qty: '1', harga: '10000' }, 3);
  assert.deepEqual(bulat, { qty: '3', harga: '3333', pas: false, selisih: -1 });
  assert.equal(konversiKemasan({ qty: '', harga: '1000' }, 40), null);
  assert.equal(konversiKemasan({ qty: '2', harga: '1000' }, 1), null);
});

test('baris hasil konversi tetap valid dan total nota tetap sama', () => {
  const asal = [{ nama: 'Indomie Goreng', qty: '2', harga: '100.000' }, { nama: 'Gula', qty: '1', harga: '15000' }];
  const k = konversiKemasan(asal[0], 40);
  const baru = [{ ...asal[0], qty: k.qty, harga: k.harga }, asal[1]];
  assert.deepEqual(validateRow(baru[0]), {});
  assert.equal(summarizeRows(baru, '215.000').selisih, 0);
  const bagi = { nama: 'Indomie', qty: '3', harga: '120000', alokasi: { A: '2', B: '1' } };
  const kb = konversiKemasan(bagi, 40);
  assert.deepEqual(validateRow({ ...bagi, qty: kb.qty, harga: kb.harga, alokasi: kb.alokasi }), {}, 'jumlah pembagian = qty baru');
});

test('fromServerState membawa satuan, kemasan, isi; produk tanpa satuan tetap ringkas', () => {
  const db = fromServerState({
    produk: [
      { id: 1, nama: 'Indomie Goreng', aktif: true, satuan: 'bks', kemasan: 'dus', isi: '40.000', stok: { A: 85 } },
      { id: 2, nama: 'Gula', aktif: true, satuan: null, kemasan: null, isi: null, stok: { A: 1 } },
    ],
  });
  assert.deepEqual([db.produk[1].satuan, db.produk[1].kemasan, db.produk[1].isi], ['bks', 'dus', 40]);
  assert.equal('satuan' in db.produk[2], false);
  assert.equal(formatKemasan(db.stok[1].A, db.produk[1]), '85 bks (2 dus + 5 bks)');
});
