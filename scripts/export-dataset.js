// Ekspor dataset OCR dari nota yang sudah dikoreksi.
//
//   npm run export-dataset            -> folder ./dataset
//   npm run export-dataset -- out/ds  -> folder lain
//
// Sumber data: DATABASE_URL (Neon) bila di-set di .env, kalau tidak: database lokal dev (.data/pg).
// Hentikan `npm run dev` dulu bila memakai database lokal.
//
// Hasil:
//   dataset/images/<id>.jpg      foto nota
//   dataset/manifest.jsonl       satu baris per nota: posisi setiap baris, teks OCR, teks koreksi (gt)
//   dataset/tesstrain/*.png+.gt.txt  potongan per baris untuk melatih tesseract (butuh: npm i -D sharp)
//   ringkasan CER: seberapa jauh OCR saat ini dari teks yang benar
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const outDir = resolve(process.argv[2] ?? 'dataset');

async function getQuery() {
  if (process.env.DATABASE_URL) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(process.env.DATABASE_URL);
    console.log('Sumber: Neon (DATABASE_URL)');
    return (t, p = []) => sql.query(t, p);
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite(join(root, '.data', 'pg'));
  console.log('Sumber: database lokal .data/pg');
  return async (t, p = []) => (await pg.query(t, p)).rows;
}

async function loadSharp() {
  try {
    return (await import('sharp')).default;
  } catch {
    return null;
  }
}

async function fetchImage(url) {
  if (url.startsWith('/dev-foto/')) return readFile(join(root, '.data', 'foto', url.slice('/dev-foto/'.length)));
  if (url.startsWith('/api/foto-lihat')) {
    // foto di Blob private: unduh dengan token Blob dari .env
    const asli = new URL(url, 'http://x').searchParams.get('u');
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) throw new Error('foto private butuh BLOB_READ_WRITE_TOKEN di .env (Storage → store → .env.local)');
    const { get } = await import('@vercel/blob');
    const r = await get(asli, { access: 'private', token });
    if (!r || r.statusCode !== 200) throw new Error('foto tidak ditemukan');
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`gagal unduh ${url}: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

function levenshtein(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

const q = await getQuery();
const sharp = await loadSharp();
const rows = await q(`
  SELECT id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal, supplier, foto_url, foto_urls, ocr, ocr_gt
  FROM pembelian
  WHERE ocr IS NOT NULL AND ocr_gt IS NOT NULL AND foto_url IS NOT NULL
  ORDER BY id
`);

await mkdir(join(outDir, 'images'), { recursive: true });
if (sharp) await mkdir(join(outDir, 'tesstrain'), { recursive: true });

const manifest = [];
let crops = 0;
let chars = 0;
let edits = 0;
let lineCount = 0;

for (const r of rows) {
  // satu foto (format lama) atau beberapa foto per nota (ocr.halaman, foto_urls)
  const fotoList = Array.isArray(r.foto_urls) && r.foto_urls.length ? r.foto_urls : [r.foto_url];
  const pages = Array.isArray(r.ocr.halaman)
    ? r.ocr.halaman.map((h, i) => ({ ocr: h, gt: r.ocr_gt[i] ?? [], foto: h.foto ?? i }))
    : [{ ocr: r.ocr, gt: r.ocr_gt, foto: 0 }];

  for (const [pi, page] of pages.entries()) {
    const url = fotoList[page.foto];
    if (!url) continue;
    let img;
    try {
      img = await fetchImage(url);
    } catch (err) {
      console.warn(`Lewati nota ${r.id} foto ${page.foto + 1}: ${err.message}`);
      continue;
    }
    const nama = pages.length > 1 ? `${r.id}_${pi + 1}` : String(r.id);
    const imagePath = `images/${nama}.jpg`;
    await writeFile(join(outDir, imagePath), img);

    const lines = page.ocr.lines.map((l, i) => ({
      bbox: l.bbox,
      ocr: l.text,
      conf: l.conf ?? null,
      gt: page.gt[i]?.text ?? '',
      abaikan: !!page.gt[i]?.abaikan,
    }));
    manifest.push({
      pembelian_id: Number(r.id), halaman: pi + 1, tanggal: r.tanggal, supplier: r.supplier, image: imagePath,
      width: page.ocr.width, height: page.ocr.height, engine: r.ocr.engine, lang: r.ocr.lang, lines,
    });

    for (const [i, l] of lines.entries()) {
      if (l.abaikan || !l.gt.trim()) continue;
      lineCount++;
      chars += l.gt.length;
      edits += levenshtein(l.ocr, l.gt);
      if (!sharp) continue;
      const [x0, y0, x1, y1] = l.bbox;
      const pad = 4;
      const left = Math.max(0, x0 - pad);
      const top = Math.max(0, y0 - pad);
      const width = Math.min(page.ocr.width - left, x1 - x0 + pad * 2);
      const height = Math.min(page.ocr.height - top, y1 - y0 + pad * 2);
      if (width < 2 || height < 2) continue;
      const base = join(outDir, 'tesstrain', `nota${nama}_${String(i).padStart(3, '0')}`);
      await sharp(img).extract({ left, top, width, height }).greyscale().png().toFile(base + '.png');
      await writeFile(base + '.gt.txt', l.gt + '\n');
      crops++;
    }
  }
}

await writeFile(join(outDir, 'manifest.jsonl'), manifest.map((m) => JSON.stringify(m)).join('\n') + (manifest.length ? '\n' : ''));

console.log(`Nota diekspor : ${manifest.length}`);
console.log(`Baris berlabel: ${lineCount}`);
if (lineCount) console.log(`CER OCR saat ini: ${((edits / Math.max(1, chars)) * 100).toFixed(1)}% (makin kecil makin akurat)`);
console.log(sharp ? `Potongan tesstrain: ${crops}` : 'Potongan tesstrain dilewati. Jalankan `npm i -D sharp` untuk membuatnya.');
console.log(`Folder: ${outDir}`);
process.exit(0);
