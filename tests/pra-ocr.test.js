import { test } from 'vitest';
import assert from 'node:assert/strict';
import { rataYakin, keAbu, median3, rapikanAbu, BATAS_YAKIN } from '../src/lib/pra-ocr.js';

test('rataYakin: ditimbang panjang teks, baris kosong diabaikan', () => {
  assert.equal(rataYakin([]), 0);
  assert.equal(rataYakin([{ text: 'INDOMIE 5 x 3.500', conf: 90 }, { text: '', conf: 0 }]), 90);
  assert.equal(Math.round(rataYakin([{ text: 'AAAA', conf: 90 }, { text: 'BB', conf: 30 }])), 70);
  assert.ok(BATAS_YAKIN > 50 && BATAS_YAKIN < 100);
});

test('keAbu dan median3: bintik tunggal hilang', () => {
  assert.deepEqual([...keAbu(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]))], [255, 0]);
  const w = 5, h = 5;
  const g = new Uint8ClampedArray(w * h).fill(200);
  g[12] = 0; // bintik di tengah
  assert.equal(median3(g, w, h)[12], 200);
});

test('rapikanAbu: foto redup dengan cahaya miring jadi kontras', () => {
  // latar 90..170 (redup, makin terang ke kanan), "tulisan" garis gelap tipis yang kontrasnya rendah
  const w = 120, h = 60;
  const g = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const latar = 90 + (80 * x) / w;
    const tulisan = y >= 28 && y <= 31 && x % 10 < 6;
    g[y * w + x] = tulisan ? latar - 35 : latar;
  }
  const r = rapikanAbu(g, w, h);
  const tulisanKiri = r[29 * w + 12], tulisanKanan = r[29 * w + 102];
  const latarKiri = r[10 * w + 12], latarKanan = r[10 * w + 102];
  // latar kiri dan kanan jadi hampir sama terang, tulisan jauh lebih gelap dari latar
  assert.ok(Math.abs(latarKiri - latarKanan) < 30, `latar ${latarKiri} vs ${latarKanan}`);
  assert.ok(latarKiri - tulisanKiri > 100 && latarKanan - tulisanKanan > 100, `kontras ${latarKiri - tulisanKiri}, ${latarKanan - tulisanKanan}`);
});
