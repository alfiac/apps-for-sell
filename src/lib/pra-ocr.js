// @ts-check
// Merapikan foto nota sebelum OCR, untuk foto redup / cahaya tidak rata / berbintik. Semuanya jalan di HP
// (tanpa internet). Hasil uji (docs/UJI-NOTA.md): foto redup naik dari 0% ke 95% barang terbaca,
// sementara foto yang sudah bagus tidak dipakai versi rapinya (dipilih yang keyakinan OCR-nya tertinggi).
//
// Langkah (sengaja TANPA mengubah jadi hitam-putih, karena itu justru menurunkan hasil di uji):
//   1. median 3×3: hapus bintik / noise
//   2. ratakan cahaya: bagi setiap piksel dengan rata-rata sekitarnya (latar kertas)
//   3. regang kontras: persentil 2%..98% → 0..255

/** Batas keyakinan OCR (0-100). Di bawah ini foto dirapikan lalu dibaca ulang. */
export const BATAS_YAKIN = 80;

/**
 * Rata-rata keyakinan baris OCR (0-100), ditimbang panjang teks.
 * @param {{ text: string; conf: number }[]} lines
 */
export function rataYakin(lines) {
  let n = 0;
  let s = 0;
  for (const l of lines ?? []) {
    const w = String(l.text ?? '').trim().length;
    if (!w) continue;
    n += w;
    s += w * (Number(l.conf) || 0);
  }
  return n ? s / n : 0;
}

/**
 * RGBA → abu-abu.
 * @param {Uint8ClampedArray | Uint8Array} rgba
 */
export function keAbu(rgba) {
  const out = new Uint8ClampedArray(rgba.length / 4);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
  return out;
}

/**
 * Median 3×3 (tepi memakai piksel terdekat).
 * @param {Uint8ClampedArray} g @param {number} w @param {number} h
 */
export function median3(g, w, h) {
  const out = new Uint8ClampedArray(g.length);
  const v = new Array(9);
  for (let y = 0; y < h; y++) {
    const y0 = y > 0 ? y - 1 : 0;
    const y2 = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const x0 = x > 0 ? x - 1 : 0;
      const x2 = x < w - 1 ? x + 1 : w - 1;
      let k = 0;
      for (const yy of [y0, y, y2]) for (const xx of [x0, x, x2]) v[k++] = g[yy * w + xx];
      v.sort((a, b) => a - b);
      out[y * w + x] = v[4];
    }
  }
  return out;
}

/**
 * Rapikan gambar abu-abu: median, ratakan cahaya, regang kontras.
 * @param {Uint8ClampedArray} gray @param {number} w @param {number} h
 * @returns {Uint8ClampedArray}
 */
export function rapikanAbu(gray, w, h) {
  const g = median3(gray, w, h);
  // citra integral untuk rata-rata kotak (latar kertas)
  const W = w + 1;
  const ii = new Float64Array(W * (h + 1));
  for (let y = 1; y <= h; y++) {
    let baris = 0;
    for (let x = 1; x <= w; x++) {
      baris += g[(y - 1) * w + (x - 1)];
      ii[y * W + x] = ii[(y - 1) * W + x] + baris;
    }
  }
  const r = Math.max(15, Math.floor(w / 25));
  const n = new Float32Array(g.length);
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - r);
    const yb = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r);
      const xb = Math.min(w, x + r + 1);
      const jumlah = ii[yb * W + xb] - ii[ya * W + xb] - ii[yb * W + xa] + ii[ya * W + xa];
      const latar = jumlah / ((yb - ya) * (xb - xa));
      n[y * w + x] = Math.min(255, (g[y * w + x] / Math.max(latar, 1)) * 255);
    }
  }
  // persentil 2% dan 98% dari histogram
  const hist = new Uint32Array(256);
  for (let i = 0; i < n.length; i++) hist[n[i] | 0]++;
  const cari = (/** @type {number} */ p) => {
    let c = 0;
    const target = n.length * p;
    for (let i = 0; i < 256; i++) { c += hist[i]; if (c >= target) return i; }
    return 255;
  };
  const lo = cari(0.02);
  const hi = cari(0.98);
  const skala = 255 / Math.max(hi - lo, 1);
  const out = new Uint8ClampedArray(n.length);
  for (let i = 0; i < n.length; i++) out[i] = (n[i] - lo) * skala;
  return out;
}

/**
 * Rapikan foto (Blob) untuk OCR. Hanya di browser (memakai canvas). Sisi terpanjang dibatasi supaya cepat di HP.
 * @param {Blob} blob @param {number} [maxSisi]
 * @returns {Promise<{ blob: Blob; skala: number }>} skala = ukuran hasil ÷ ukuran asli (untuk bbox OCR)
 */
export async function rapikanFoto(blob, maxSisi = 2000) {
  const bmp = await createImageBitmap(blob);
  try {
    const skala = Math.min(1, maxSisi / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * skala);
    const h = Math.round(bmp.height * skala);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }));
    ctx.drawImage(bmp, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const rapi = rapikanAbu(keAbu(img.data), w, h);
    for (let i = 0, j = 0; j < rapi.length; i += 4, j++) {
      img.data[i] = img.data[i + 1] = img.data[i + 2] = rapi[j];
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const hasil = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal merapikan foto.'))), 'image/png'));
    return { blob: /** @type {Blob} */ (hasil), skala };
  } finally {
    bmp.close?.();
  }
}
