// Koreksi angka OCR per supplier: dipelajari saat nota disimpan, ditawarkan lagi di nota berikutnya.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  angkaMiripSalahBaca, koreksiDariRows, saranKoreksi, pelajariKoreksi, kelompokKoreksi, bersihkanKoreksi,
  buildPayload, validatePayload, fromServerState, normKey,
} from '../src/legacy/core.js';

const baris = (qty, harga, asli = { qty, harga }, lain = {}) => ({ teks: 'X', nama: 'Gula', qty, harga, asli, ...lain });

test('angkaMiripSalahBaca: beda 1-2 digit atau satu digit hilang', () => {
  assert.equal(angkaMiripSalahBaca(11500, 17500), true, 'satu digit salah');
  assert.equal(angkaMiripSalahBaca(1750, 17500), true, 'nol hilang');
  assert.equal(angkaMiripSalahBaca(5, 6), true, 'qty satu digit');
  assert.equal(angkaMiripSalahBaca(13800, 18300), true, 'dua digit tertukar');
  assert.equal(angkaMiripSalahBaca(3500, 3500), false, 'sama');
  assert.equal(angkaMiripSalahBaca(3500, 125000), false, 'beda jauh bukan salah baca');
  assert.equal(angkaMiripSalahBaca(12345, 67890), false, 'semua digit beda');
  assert.equal(angkaMiripSalahBaca(NaN, 5), false);
  assert.equal(angkaMiripSalahBaca(0, 5), false);
});

test('koreksiDariRows: hanya angka yang diubah dari bacaan OCR dan mirip salah baca', () => {
  const rows = [
    baris('5', '17500', { qty: '5', harga: '11.500' }),   // harga dibetulkan
    baris('6', '3500', { qty: '5', harga: '3500' }),      // qty dibetulkan
    baris('2', '9000'),                                   // tidak diubah
    baris('1', '125000', { qty: '1', harga: '3500' }),    // diganti total, bukan salah baca
    { teks: 'Y', nama: 'Kopi', qty: '2', harga: '1500' }, // diketik manual (tanpa asli)
    baris('5', '17500', { qty: '5', harga: '11500' }),    // pasangan sama: cukup sekali
  ];
  assert.deepEqual(koreksiDariRows(rows), [
    { jenis: 'harga', dari: 11500, ke: 17500 },
    { jenis: 'qty', dari: 5, ke: 6 },
  ]);
});

test('koreksiDariRows: harga baris berdiskon tidak dipelajari, qty tetap', () => {
  const rows = [baris('3', '13500', { qty: '2', harga: '15000' }, { diskon: '1500' })];
  assert.deepEqual(koreksiDariRows(rows), [{ jenis: 'qty', dari: 2, ke: 3 }]);
});

test('koreksiDariRows: qty desimal', () => {
  assert.deepEqual(koreksiDariRows([baris('1,5', '14000', { qty: '7,5', harga: '14000' })]), [{ jenis: 'qty', dari: 7.5, ke: 1.5 }]);
});

test('saranKoreksi: menawarkan koreksi untuk angka yang masih sama dengan bacaan OCR', () => {
  const daftar = [
    { jenis: 'harga', dari: 11500, ke: 17500, jumlah: 3 },
    { jenis: 'harga', dari: 11500, ke: 71500, jumlah: 1 },
    { jenis: 'qty', dari: 5, ke: 6, jumlah: 1 },
  ];
  assert.deepEqual(saranKoreksi(baris('5', '11.500'), daftar), [
    { jenis: 'qty', dari: 5, ke: 6, jumlah: 1 },
    { jenis: 'harga', dari: 11500, ke: 17500, jumlah: 3 },
  ], 'pilih koreksi yang paling sering');
  assert.deepEqual(saranKoreksi(baris('5', '11500', { qty: '4', harga: '9000' }), daftar), [], 'angka sudah diubah pengguna');
  assert.deepEqual(saranKoreksi({ qty: '5', harga: '11500' }, daftar), [], 'baris diketik manual');
  assert.deepEqual(saranKoreksi(baris('2', '11500', undefined, { diskon: '500' }), daftar), [], 'harga berdiskon dilewati');
  assert.deepEqual(saranKoreksi(baris('2', '11500'), []), []);
  assert.deepEqual(saranKoreksi(null, daftar), []);
});

test('saranKoreksi: dilewati bila kebalikannya lebih sering (angka bacaan memang sering benar)', () => {
  const daftar = [
    { jenis: 'harga', dari: 11500, ke: 17500, jumlah: 1 },
    { jenis: 'harga', dari: 17500, ke: 11500, jumlah: 2 },
  ];
  assert.deepEqual(saranKoreksi(baris('1', '11500'), daftar), []);
  assert.deepEqual(saranKoreksi(baris('1', '17500'), daftar), [{ jenis: 'harga', dari: 17500, ke: 11500, jumlah: 2 }]);
});

test('pelajariKoreksi: menambah jumlah, urut paling sering, supplier kosong diabaikan', () => {
  const peta = {};
  pelajariKoreksi(peta, 'grosir makmur', [{ jenis: 'harga', dari: 11500, ke: 17500 }]);
  pelajariKoreksi(peta, 'grosir makmur', [{ jenis: 'qty', dari: 5, ke: 6 }]);
  pelajariKoreksi(peta, 'grosir makmur', [{ jenis: 'qty', dari: 5, ke: 6 }]);
  pelajariKoreksi(peta, '', [{ jenis: 'qty', dari: 1, ke: 7 }]);
  pelajariKoreksi(peta, 'toko lain', []);
  assert.deepEqual(peta, {
    'grosir makmur': [
      { jenis: 'qty', dari: 5, ke: 6, jumlah: 2 },
      { jenis: 'harga', dari: 11500, ke: 17500, jumlah: 1 },
    ],
  });
});

test('alur: koreksi di nota pertama muncul sebagai saran di nota berikutnya dari supplier yang sama', () => {
  const peta = {};
  const nota1 = [baris('5', '17500', { qty: '5', harga: '11500' })];
  pelajariKoreksi(peta, normKey(' Grosir  Makmur '), koreksiDariRows(nota1));
  const nota2 = baris('2', '11.500');
  assert.deepEqual(saranKoreksi(nota2, peta[normKey('grosir makmur')]), [{ jenis: 'harga', dari: 11500, ke: 17500, jumlah: 1 }]);
  assert.equal(peta[normKey('Toko Lain')], undefined, 'supplier lain tidak ikut');
});

test('bersihkanKoreksi dan kelompokKoreksi', () => {
  assert.deepEqual(bersihkanKoreksi([
    { jenis: 'harga', dari: 11500, ke: 17500 },
    { jenis: 'harga', dari: '5', ke: '6' },
    { jenis: 'nama', dari: 1, ke: 2 },
    { jenis: 'qty', dari: 5, ke: 5 },
    { jenis: 'qty', dari: -1, ke: 5 },
    { jenis: 'qty', dari: 'abc', ke: 5 },
    null,
  ]), [{ jenis: 'harga', dari: 11500, ke: 17500 }, { jenis: 'harga', dari: 5, ke: 6 }]);
  assert.deepEqual(bersihkanKoreksi('bukan array'), []);
  assert.equal(bersihkanKoreksi(Array.from({ length: 80 }, (_, i) => ({ jenis: 'qty', dari: i + 1, ke: i + 2 }))).length, 50);

  const peta = kelompokKoreksi([
    { supplier_key: 'a', jenis: 'harga', dari: '11500.000', ke: '17500.000', jumlah: 1 },
    { supplier_key: 'a', jenis: 'qty', dari: '5.000', ke: '6.000', jumlah: 4 },
    { supplier_key: 'b', jenis: 'qty', dari: '1', ke: '7', jumlah: '2' },
    { supplier_key: '', jenis: 'qty', dari: '1', ke: '7', jumlah: 1 },
  ]);
  assert.deepEqual(peta, {
    a: [{ jenis: 'qty', dari: 5, ke: 6, jumlah: 4 }, { jenis: 'harga', dari: 11500, ke: 17500, jumlah: 1 }],
    b: [{ jenis: 'qty', dari: 1, ke: 7, jumlah: 2 }],
  });
  assert.deepEqual(fromServerState({}).koreksi, {}, 'server lama tanpa koreksi');
});

test('payload: koreksi hanya dikirim bila ada, dan divalidasi tanpa menolak pembelian', () => {
  const dasar = { clientId: 'koreksi-0001', tanggal: '2026-12-08', supplier: 'Grosir Makmur', tokoSimpan: 'A', items: [{ nama: 'Gula', qty: 5, harga: 17500 }] };
  assert.equal('koreksi' in buildPayload(dasar), false);
  const p = buildPayload({ ...dasar, koreksi: [{ jenis: 'harga', dari: 11500, ke: 17500, jumlah: 9 }] });
  assert.deepEqual(p.koreksi, [{ jenis: 'harga', dari: 11500, ke: 17500 }]);
  const v = validatePayload({ ...p, koreksi: [...p.koreksi, { jenis: 'x', dari: 1, ke: 2 }] });
  assert.ok(v.ok);
  assert.deepEqual(v.value.koreksi, [{ jenis: 'harga', dari: 11500, ke: 17500 }]);
  assert.equal(v.value.supplierKey, 'grosir makmur');
  const lama = validatePayload(dasar);
  assert.ok(lama.ok);
  assert.deepEqual(lama.value.koreksi, [], 'antrean dari HP versi lama tetap diterima');
});
