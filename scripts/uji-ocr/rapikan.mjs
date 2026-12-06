// Rapikan gambar abu-abu mentah (.raw) memakai kode yang sama dengan aplikasi (src/lib/pra-ocr.js).
//   node scripts/uji-ocr/rapikan.mjs <folder-raw-masuk> <folder-raw-keluar>
// Nama file: <id>_<lebar>x<tinggi>.raw (dibuat oleh jalankan.sh).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rapikanAbu } from '../../src/lib/pra-ocr.js';
const [masuk, keluar] = process.argv.slice(2);
mkdirSync(keluar, { recursive: true });
for (const f of readdirSync(masuk)) {
  const m = f.match(/_(\d+)x(\d+)\.raw$/);
  if (!m) continue;
  writeFileSync(`${keluar}/${f}`, rapikanAbu(new Uint8ClampedArray(readFileSync(`${masuk}/${f}`)), +m[1], +m[2]));
}
