// node scripts/uji-ocr/nilai.mjs <fixtures.json> [folder-ocr] [akhiran]: bandingkan hasil parser dengan harapan.
// Tanpa folder-ocr: teks bersih dari fixtures. Dengan folder-ocr: baca <id><akhiran>.txt hasil tesseract.
import { readFileSync, existsSync } from 'node:fs';
import { rowsFromLines, detectTotal, parseAngka, normKey } from '../../src/legacy/core.js';
const fx = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const ocrDir = process.argv[3];
const suffix = process.argv[4] || '';
let tot = { item: 0, ok: 0, total: 0, totalOk: 0, extra: 0, ketuk: 0 };
for (const f of fx) {
  let lines = f.lines;
  if (ocrDir) { const p = `${ocrDir}/${f.id}${suffix}.txt`; if (!existsSync(p)) continue; lines = readFileSync(p, 'utf8').split(/\r?\n/); }
  const rows = rowsFromLines(lines);
  const total = detectTotal(lines);
  let ok = 0; const det = [];
  const used = new Set();
  for (const [nama, qty, harga, net] of f.items) {
    // cari baris dengan qty & harga sama (urutan bebas); terima harga atau saranHarga
    const k = rows.findIndex((r, i) => !used.has(i) && parseAngka(r.qty, { desimal: true }) === qty && (parseAngka(r.harga) === harga || Number(r.saranHarga) === harga));
    const netOk = k >= 0 && (net == null || Number(rows[k].saranHarga) === net);
    if (k >= 0 && netOk) { ok++; used.add(k); if (parseAngka(rows[k].harga) !== harga) tot.ketuk++; } else det.push(`${nama} ${qty}x${harga}`);
  }
  const extra = rows.length - used.size;
  tot.item += f.items.length; tot.ok += ok; tot.total++; tot.totalOk += total === f.total ? 1 : 0; tot.extra += Math.max(0, extra);
  const mark = ok === f.items.length && total === f.total && extra === 0 ? 'OK ' : 'XX ';
  console.log(`${mark}${f.id.padEnd(22)} barang ${ok}/${f.items.length} total ${total === f.total ? 'ok' : `${total}≠${f.total}`}${extra ? ` +${extra} baris lebih` : ''}${det.length ? ` | gagal: ${det.join('; ')}` : ''}`);
}
console.log(`RINGKAS barang ${tot.ok}/${tot.item} (${Math.round(tot.ok / tot.item * 100)}%), ${tot.ketuk} lewat tombol saran harga · total ${tot.totalOk}/${tot.total} · baris lebih ${tot.extra}`);
