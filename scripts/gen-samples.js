// Membuat foto nota simulasi di folder public/samples/ untuk mencoba OCR (butuh: npm i -D sharp).
//   node scripts/gen-samples.js
// Setiap nota digambar sebagai kertas struk, diletakkan miring di atas meja, diberi bintik dan pencahayaan tidak rata.
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';

const out = new URL('../public/samples/', import.meta.url);
await mkdir(out, { recursive: true });
const rp = (n) => n.toLocaleString('id-ID');
const pad = (l, r, w = 34) => l + ' '.repeat(Math.max(1, w - l.length - r.length)) + r;

// Isi nota: { nama, qty, satuan?, harga } -> baris teks sesuai gaya toko
const NOTA = [
  {
    file: 'nota-panjang-1.jpg',
    files: ['nota-panjang-1.jpg', 'nota-panjang-2.jpg'],
    judul: 'Nota panjang (2 foto)',
    ket: 'Struk printer panjang, difoto 2 bagian yang sedikit tumpang tindih.',
    gaya: 'satu-baris', miring: 0.8, pudar: 0.05, bintik: 0.05, cahaya: 0.2,
    // potongan kertas (proporsi tinggi) untuk tiap foto; bagian tengah terfoto dua kali
    potong: [[0, 0.6], [0.47, 1]],
    header: ['TOKO GROSIR SEJAHTERA', 'Jl. Pasar Lama 3', '', '05-12-2026  Kasir: Budi'],
    items: [
      { nama: 'INDOMIE GRG', qty: 40, harga: 3100 },
      { nama: 'MIE SEDAAP SOTO', qty: 20, harga: 3000 },
      { nama: 'KOPI KPL API', qty: 10, harga: 1500 },
      { nama: 'GULA PSR 1KG', qty: 5, harga: 17000 },
      { nama: 'TEH BOTOL 450', qty: 24, harga: 3800 },
      { nama: 'AQUA 600ML', qty: 24, harga: 3000 },
      { nama: 'SBN LIFEBUOY', qty: 12, harga: 4300 },
      { nama: 'RINSO 800G', qty: 6, harga: 21000 },
      { nama: 'KECAP BANGO 520', qty: 4, harga: 24500 },
      { nama: 'MNYK BIMOLI 2L', qty: 3, harga: 38500 },
      { nama: 'SUSU KLG FF', qty: 12, harga: 12000 },
      { nama: 'TLR AYAM 1KG', qty: 3, harga: 28000 },
      { nama: 'BRS PANDAN 5KG', qty: 2, harga: 72000 },
      { nama: 'TPG SEGITIGA 1KG', qty: 4, harga: 13000 },
    ],
  },
  {
    file: 'nota-minimarket-berkah.jpg',
    judul: 'Minimarket (2 baris)',
    ket: 'Nama di baris atas, qty x harga di bawah. Bersih.',
    gaya: 'dua-baris', miring: -1.2, pudar: 0, bintik: 0.04, cahaya: 0.15,
    header: ['MINIMARKET BERKAH', 'Jl. Kenanga No. 8', 'Telp 0812-3456-789', '', 'Tgl 05/12/2026  Kasir: Rina'],
    items: [
      { nama: 'INDOMIE GORENG', qty: 10, satuan: 'PCS', harga: 3500 },
      { nama: 'TEH BOTOL SOSRO 450', qty: 12, satuan: 'BTL', harga: 4000 },
      { nama: 'GULA PASIR GULAKU', qty: 2, satuan: 'KG', harga: 17500 },
      { nama: 'MINYAK BIMOLI 2L', qty: 1, satuan: 'PCS', harga: 38500 },
      { nama: 'SABUN LIFEBUOY 85G', qty: 6, satuan: 'PCS', harga: 4500 },
    ],
  },
  {
    file: 'nota-grosir-makmur.jpg',
    judul: 'Grosir (singkatan)',
    ket: 'Satu baris dengan subtotal, banyak singkatan. Agak miring.',
    gaya: 'satu-baris', miring: 2.4, pudar: 0.05, bintik: 0.07, cahaya: 0.25,
    header: ['TOKO GROSIR MAKMUR JAYA', 'Psr Induk Blok C-12', '', 'No.Nota 004512   05-12-2026'],
    items: [
      { nama: 'KOPI KPL API', qty: 10, harga: 1500 },
      { nama: 'SBN LIFEBUOY', qty: 12, harga: 4300 },
      { nama: 'IDM GRG', qty: 40, harga: 3150 },
      { nama: 'AQUA 600ML', qty: 24, harga: 3000 },
      { nama: 'BRS RJ LELE 5KG', qty: 2, harga: 68000 },
      { nama: 'TLR AYAM 1KG', qty: 3, harga: 28000 },
    ],
  },
  {
    file: 'nota-sumber-rejeki.jpg',
    judul: 'Toko kelontong (satuan)',
    ket: 'Satuan KG/PAK dan tanda @. Kertas agak pudar.',
    gaya: 'satuan', miring: -2.8, pudar: 0.28, bintik: 0.06, cahaya: 0.3,
    header: ['TOKO SUMBER REJEKI', 'Jl. Raya Cibubur 21', '', '05/12/2026 14:32'],
    items: [
      { nama: 'Beras Pandan Wangi', qty: 5, satuan: 'KG', harga: 15500 },
      { nama: 'Telur Ayam', qty: 2, satuan: 'KG', harga: 29000 },
      { nama: 'Kecap Bango 520ml', qty: 3, satuan: 'PCS', harga: 24500 },
      { nama: 'Rokok Sampoerna Mild', qty: 2, satuan: 'PAK', harga: 32000 },
      { nama: 'Susu Frisian Flag', qty: 6, satuan: 'KLG', harga: 12500 },
      { nama: 'Tepung Segitiga', qty: 4, satuan: 'KG', harga: 13000 },
      { nama: 'Mie Sedaap Soto', qty: 20, satuan: 'PCS', harga: 3200 },
    ],
  },
  {
    file: 'nota-warung-redup.jpg',
    judul: 'Foto redup (sulit)',
    ket: 'Cahaya tidak rata, sedikit buram. Uji koreksi per baris.',
    gaya: 'satu-baris', miring: 4.5, pudar: 0.18, bintik: 0.11, cahaya: 0.55, buram: 0.8,
    header: ['UD SINAR TERANG', 'Grosir Sembako', '', '05-12-2026'],
    items: [
      { nama: 'GULA PSR 1KG', qty: 10, harga: 17000 },
      { nama: 'MNYK SNCO 1L', qty: 6, harga: 21500 },
      { nama: 'SRDN ABC 155G', qty: 12, harga: 11000 },
      { nama: 'KRPK UDNG', qty: 5, harga: 9500 },
    ],
  },
];

function lines(n) {
  const L = [...n.header, '-'.repeat(34)];
  let total = 0;
  for (const it of n.items) {
    const sub = it.qty * it.harga;
    total += sub;
    if (n.gaya === 'dua-baris') {
      L.push(it.nama);
      L.push(pad(`  ${it.qty} ${it.satuan} x ${rp(it.harga)}`, rp(sub)));
    } else if (n.gaya === 'satuan') {
      L.push(pad(`${it.nama} ${it.qty} ${it.satuan} @ ${rp(it.harga)}`, '', 34).trimEnd());
    } else {
      L.push(pad(`${it.nama} ${it.qty} x ${rp(it.harga)}`, rp(sub)));
    }
  }
  L.push('-'.repeat(34));
  L.push(pad('TOTAL', rp(total)));
  const tunai = Math.ceil(total / 50000) * 50000;
  L.push(pad('TUNAI', rp(tunai)));
  L.push(pad('KEMBALI', rp(tunai - total)));
  L.push('', '  Terima kasih atas kunjungan Anda');
  return { L, total };
}

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

for (const n of NOTA) {
  const { L, total } = lines(n);
  const W = 620;
  const lh = 34;
  const H = 70 + L.length * lh + 40;
  const ink = Math.round(30 + n.pudar * 255 * 0.5);
  const paper = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfaf4"/><stop offset="1" stop-color="#f1efe6"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#p)"/>
    <g font-family="Consolas, 'Courier New', monospace" font-size="24" fill="rgb(${ink},${ink},${ink + 6})" xml:space="preserve">
      ${L.map((t, i) => `<text x="34" y="${70 + i * lh}">${xml(t)}</text>`).join('\n')}
    </g>
  </svg>`;
  let receipt = sharp(Buffer.from(paper));
  if (n.buram) receipt = receipt.blur(n.buram);
  const recPenuh = await receipt.png().toBuffer();
  const bagian = n.potong ?? [[0, 1]];
  for (const [bi, [dari, sampai]] of bagian.entries()) {
  const top = Math.round(H * dari);
  const rec = bagian.length > 1
    ? await sharp(recPenuh).extract({ left: 0, top, width: W, height: Math.round(H * sampai) - top }).png().toBuffer()
    : recPenuh;
  const namaFile = n.files ? n.files[bi] : n.file;
  const rotated = await sharp(rec).rotate(n.miring, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const meta = await sharp(rotated).metadata();

  const BW = meta.width + 260;
  const BH = meta.height + 260;
  // meja kayu gelap + cahaya miring
  const bg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${BW}" height="${BH}">
    <defs>
      <linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b4636"/><stop offset="1" stop-color="#3a2c22"/></linearGradient>
    </defs>
    <rect width="${BW}" height="${BH}" fill="url(#m)"/>
    ${Array.from({ length: 14 }, (_, i) => `<rect x="0" y="${i * BH / 14}" width="${BW}" height="2" fill="#000" opacity="0.08"/>`).join('')}
  </svg>`;
  const light = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${BW}" height="${BH}">
    <defs><radialGradient id="l" cx="0.25" cy="0.15" r="1.1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${n.cahaya}"/></radialGradient></defs>
    <rect width="${BW}" height="${BH}" fill="url(#l)"/>
  </svg>`;
  // bintik / grain
  const noise = Buffer.alloc(BW * BH * 4);
  for (let i = 0; i < BW * BH; i++) {
    const v = Math.random() < n.bintik ? (Math.random() < 0.5 ? 0 : 255) : 128;
    noise[i * 4] = noise[i * 4 + 1] = noise[i * 4 + 2] = v;
    noise[i * 4 + 3] = v === 128 ? 0 : 40;
  }
  // catatan: di sharp, resize dijalankan sebelum composite, jadi digabung dulu baru diperkecil
  const composed = await sharp(Buffer.from(bg))
    .composite([
      { input: rotated, top: 130, left: 130 },
      { input: Buffer.from(light) },
      { input: noise, raw: { width: BW, height: BH, channels: 4 } },
    ])
    .png()
    .toBuffer();
  const img = await sharp(composed).resize({ width: 1100 }).jpeg({ quality: 82 }).toBuffer();
  await writeFile(new URL(namaFile, out), img);
  console.log(`${namaFile}: total ${rp(total)}, ${(img.length / 1024).toFixed(0)} KB`);
  }
  n.total = total;
}

await writeFile(new URL('index.json', out), JSON.stringify(NOTA.map(({ file, files, judul, ket, total, items }) => ({
  file, ...(files ? { files } : {}), judul, ket, total, jumlah_barang: items.length,
})), null, 2) + '\n');
console.log('public/samples/index.json diperbarui');
