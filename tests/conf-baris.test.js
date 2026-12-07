import { test } from 'vitest';
import assert from 'node:assert/strict';
import { BATAS_CONF_BARIS, barisRagu, confBarisPakai, daftarRagu, rowsFromLines } from '../src/legacy/core.js';

test('conf: baris satu-baris membawa keyakinan baris teksnya', () => {
  const rows = rowsFromLines(['TOKO BERKAH', 'INDOMIE GORENG 5 x 3.500', 'GULA PASIR 2 x 17.500'], {}, { conf: [95, 91, 62] });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].conf, 91);
  assert.equal(rows[1].conf, 62);
});

test('conf: nota dua baris memakai keyakinan terendah dari nama dan baris qty/harga', () => {
  const rows = rowsFromLines(['GULA PASIR', '2 KG x 17.500 35.000', 'KECAP BANGO', '1 x 12.000'], {}, { conf: [93, 58, 71, 96] });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].conf, 58);
  assert.equal(rows[1].conf, 71);
});

test('conf: baris diskon di bawah barang ikut menurunkan keyakinan barang itu', () => {
  const rows = rowsFromLines(['MINYAK BIMOLI 2 x 38.000 76.000', 'DISKON 4.000'], {}, { conf: [92, 55] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].diskon, '4000');
  assert.equal(rows[0].conf, 55);
});

test('conf: baris yatim (opsi yatim) juga membawa keyakinan', () => {
  const rows = rowsFromLines(['INDOMIE GORENG 5 x 3.500', 'KECAP BANGO', 'TOTAL 17.500'], {}, { yatim: true, conf: [90, 40, 88] });
  assert.equal(rows.length, 2);
  assert.equal(rows[1].nama, 'KECAP BANGO');
  assert.equal(rows[1].conf, 40);
});

test('conf: tanpa opsi conf (ketik manual) baris tidak punya conf dan tidak ditandai', () => {
  const rows = rowsFromLines(['INDOMIE GORENG 5 x 3.500']);
  assert.equal('conf' in rows[0], false);
  assert.equal(barisRagu(rows[0]), false);
  // nilai conf yang bukan angka diabaikan
  const r2 = rowsFromLines(['INDOMIE GORENG 5 x 3.500'], {}, { conf: [null] });
  assert.equal('conf' in r2[0], false);
});

test('conf: tabel tidak berubah selain field conf (parser lama tetap sama)', () => {
  const baris = ['TOKO BERKAH', 'GULA PASIR', '2 KG x 17.500 35.000', 'INDOMIE GORENG 5 x 3.500', 'DISC 10%', 'TOTAL 66.250'];
  const tanpa = rowsFromLines(baris);
  const dengan = rowsFromLines(baris, {}, { conf: baris.map(() => 70) }).map(({ conf, ...r }) => r);
  assert.deepEqual(dengan, tanpa);
});

test('barisRagu dan daftarRagu: urut dari keyakinan terendah, batas bisa diganti', () => {
  assert.equal(BATAS_CONF_BARIS, 80);
  const rows = [{ conf: 95 }, { conf: 60 }, {}, { conf: 79 }, { conf: 80 }, { conf: 30 }];
  assert.equal(barisRagu(rows[0]), false);
  assert.equal(barisRagu(rows[1]), true);
  assert.equal(barisRagu(rows[2]), false);
  assert.equal(barisRagu(rows[4]), false); // tepat di batas tidak ditandai
  assert.deepEqual(daftarRagu(rows), [5, 1, 3]);
  assert.deepEqual(daftarRagu(rows, 65), [5, 1]);
  assert.equal(barisRagu(null), false);
});

test('confBarisPakai: keyakinan terendah, teks yang sudah dibetulkan pengguna dianggap yakin', () => {
  assert.equal(confBarisPakai([{ teks: 'GULA', asli: 'GULA', conf: 88 }]), 88);
  assert.equal(confBarisPakai([{ teks: 'GULA', asli: 'GULA', conf: 88 }, { teks: '2 x 17.500', asli: '2 x 17.500', conf: 61 }]), 61);
  // baris qty dibetulkan (17.5OO → 17.500): tidak lagi menurunkan keyakinan
  assert.equal(confBarisPakai([{ teks: 'GULA', asli: 'GULA', conf: 88 }, { teks: '2 x 17.500', asli: '2 x 17.5OO', conf: 41 }]), 88);
  assert.equal(confBarisPakai([]), null);
});
