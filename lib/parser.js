// Parser teks nota (tanpa DOM, tanpa database) — dipakai di browser dan server.

// Parse satu baris koreksi teks, contoh yang didukung:
//   "Indomie Goreng 5 x 3500"
//   "Indomie Goreng 5 3500"
//   "Indomie Goreng 5 * 3.500"
export function parseLine(line) {
  const s = String(line ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return null;

  // Pemisah qty–harga wajib spasi atau tanda x/*, supaya "15000" tidak terpecah jadi "1500" + "0".
  const m = s.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)(?:\s*(?:x|X|\*)\s*|\s+)(\d[\d.,]*)$/);
  if (!m) {
    return { raw: s, nama: s, qty: null, harga: null, error: 'format tidak dikenali (contoh: "Nama 5 x 3500")' };
  }

  const nama = m[1].trim();
  const qty = Number(m[2].replace(',', '.'));
  const harga = Number(m[3].replace(/[.,]/g, ''));

  if (!nama) return { raw: s, nama: s, qty: null, harga: null, error: 'nama produk kosong' };
  if (!Number.isFinite(qty) || qty <= 0) return { raw: s, nama, qty: null, harga, error: 'qty harus > 0' };
  if (!Number.isFinite(harga) || harga < 0) return { raw: s, nama, qty, harga: null, error: 'harga tidak valid' };

  return { raw: s, nama, qty, harga, error: null };
}

export function parseText(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map(parseLine)
    .filter(Boolean);
}

// Kunci pencocokan nama: huruf kecil, spasi ganda dirapikan.
export function normKey(nama) {
  return String(nama ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}
