// Variasi nota yang mungkin terjadi (tests/fixtures/nota-variasi.json): teks hasil baca nota → tabel.
// Setiap variasi harus terbaca lengkap: nama, qty, harga satuan (atau saran harga bersih bila ada diskon),
// total nota, dan tidak ada baris sampah (alamat, tanggal, kasir, pembayaran).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rowsFromLines, detectTotal, parseAngka } from '../src/legacy/core.js';

const VARIASI = JSON.parse(readFileSync(new URL('./fixtures/nota-variasi.json', import.meta.url), 'utf8'));

for (const v of VARIASI) {
  test(`variasi ${v.id}: ${v.judul}`, () => {
    const rows = rowsFromLines(v.lines);
    assert.equal(rows.length, v.items.length, `jumlah baris: ${rows.map((r) => r.nama).join(' | ')}`);
    v.items.forEach(([nama, qty, harga, hargaBersih], i) => {
      const r = rows[i];
      assert.equal(r.nama.trim(), nama, `nama baris ${i + 1}`);
      assert.equal(parseAngka(r.qty, { desimal: true }), qty, `qty ${nama}`);
      assert.equal(parseAngka(r.harga), harga, `harga ${nama}`);
      if (hargaBersih != null) assert.equal(Number(r.saranHarga), hargaBersih, `harga bersih ${nama}`);
    });
    assert.equal(detectTotal(v.lines), v.total, 'total nota');
  });
}

test('baris tanggal tertulis tidak masuk tabel', () => {
  assert.deepEqual(rowsFromLines(['12 Desember 2026', '06 Des 26', '6-Des-2026']), []);
});

test('qty di depan dengan jumlah tidak habis dibagi: tetap muncul dengan peringatan', () => {
  const [r] = rowsFromLines(['3 KOPI SACHET 10.000']);
  assert.equal(r.qty, '3');
  assert.equal(r.harga, '3333');
  assert.ok(r.peringatan);
});
