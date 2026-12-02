// Logika inti (tanpa DOM) — mudah diuji dengan `node --test`.

export const TOKO_KODE = ['A', 'B'];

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

export function normKey(nama) {
  return String(nama).toLowerCase().replace(/\s+/g, ' ').trim();
}

// Struktur data:
// {
//   nextId: number,
//   produk:    { [id]: { id, nama, key } },
//   stok:      { [produkId]: { A: number, B: number } },   // selalu terisi untuk toko A dan B
//   pembelian: [ { id, tanggal, supplier, tokoSimpan, total, items: [{produkId, nama, qty, harga}] } ]
// }
export function emptyDb() {
  return { nextId: 1, produk: {}, stok: {}, pembelian: [] };
}

// Pastikan setiap produk punya nilai stok saat ini untuk toko A DAN toko B (minimal 0).
export function ensureStok(db, produkId) {
  const row = db.stok[produkId] ?? {};
  for (const kode of TOKO_KODE) {
    if (typeof row[kode] !== 'number' || Number.isNaN(row[kode])) row[kode] = 0;
  }
  db.stok[produkId] = row;
  return row;
}

export function findOrCreateProduk(db, nama) {
  const key = normKey(nama);
  const existing = Object.values(db.produk).find((p) => p.key === key);
  if (existing) {
    ensureStok(db, existing.id);
    return existing;
  }
  const id = db.nextId++;
  const produk = { id, nama: String(nama).trim(), key };
  db.produk[id] = produk;
  ensureStok(db, id);
  return produk;
}

// Terapkan satu pembelian: buat produk jika belum ada, tambah stok di toko yang dipilih.
// Mengembalikan record pembelian. Melempar error jika data tidak valid (db tidak berubah).
export function applyPurchase(db, { tanggal, supplier, tokoSimpan, items }) {
  if (!TOKO_KODE.includes(tokoSimpan)) throw new Error('Pilih toko A atau toko B.');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Tidak ada item untuk disimpan.');

  const bad = items.find((it) => it.error || !it.nama || !(it.qty > 0) || !(it.harga >= 0));
  if (bad) throw new Error(`Ada baris tidak valid: "${bad.raw ?? bad.nama}" — ${bad.error ?? 'periksa data'}`);

  const tgl = tanggal || new Date().toISOString().slice(0, 10);
  const pembelianId = db.nextId++;
  const recItems = [];
  let total = 0;

  for (const it of items) {
    const produk = findOrCreateProduk(db, it.nama);
    db.stok[produk.id][tokoSimpan] += it.qty;
    recItems.push({ produkId: produk.id, nama: produk.nama, qty: it.qty, harga: it.harga });
    total += it.qty * it.harga;
  }

  const rec = {
    id: pembelianId,
    tanggal: tgl,
    supplier: String(supplier ?? '').trim(),
    tokoSimpan,
    total,
    items: recItems,
  };
  db.pembelian.push(rec);
  return rec;
}
