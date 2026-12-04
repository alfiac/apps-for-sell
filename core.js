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

// ---------- Sinkron ke server ----------

// Payload yang dikirim ke POST /api/pembelian. Dibuat di perangkat saat pembelian disimpan.
export function buildPayload({ clientId, tanggal, supplier, tokoSimpan, items, rawText, fotoId }) {
  return {
    clientId,
    tanggal,
    supplier: String(supplier ?? '').trim(),
    tokoSimpan,
    rawText: rawText ?? '',
    fotoId: fotoId ?? null,
    fotoUrl: null,
    items: items.map((it) => ({ nama: String(it.nama).trim(), qty: it.qty, harga: it.harga })),
  };
}

// Validasi di server. Mengembalikan { ok, error, value } — value sudah dirapikan dan berisi key produk.
export function validatePayload(body) {
  const fail = (error) => ({ ok: false, error });
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId, tanggal, supplier, tokoSimpan, items, rawText, fotoUrl } = body;

  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  if (typeof tanggal !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return fail('tanggal harus YYYY-MM-DD.');
  if (!TOKO_KODE.includes(tokoSimpan)) return fail('tokoSimpan harus A atau B.');
  if (!Array.isArray(items) || items.length === 0 || items.length > 500) return fail('items kosong atau terlalu banyak.');
  if (fotoUrl != null && (typeof fotoUrl !== 'string' || !/^(https:\/\/|\/dev-foto\/)/.test(fotoUrl))) return fail('fotoUrl tidak valid.');

  const clean = [];
  for (const [i, it] of items.entries()) {
    const nama = String(it?.nama ?? '').trim();
    const qty = Number(it?.qty);
    const harga = Number(it?.harga);
    if (!nama || nama.length > 200) return fail(`Item ${i + 1}: nama tidak valid.`);
    if (!Number.isFinite(qty) || qty <= 0) return fail(`Item ${i + 1}: qty harus > 0.`);
    if (!Number.isFinite(harga) || harga < 0) return fail(`Item ${i + 1}: harga tidak valid.`);
    clean.push({ nama, key: normKey(nama), qty, harga });
  }

  const total = clean.reduce((s, it) => s + it.qty * it.harga, 0);
  return {
    ok: true,
    value: {
      clientId,
      tanggal,
      supplier: String(supplier ?? '').trim().slice(0, 200),
      tokoSimpan,
      rawText: String(rawText ?? '').slice(0, 20000),
      fotoUrl: fotoUrl ?? null,
      total,
      items: clean,
    },
  };
}

// Ubah respons GET /api/state menjadi bentuk db lokal (outbox tetap dipertahankan oleh pemanggil).
export function fromServerState(state) {
  const db = emptyDb();
  let maxId = 0;
  for (const p of state.produk ?? []) {
    const id = Number(p.id);
    db.produk[id] = { id, nama: p.nama, key: normKey(p.nama) };
    db.stok[id] = { A: Number(p.stok_a ?? 0), B: Number(p.stok_b ?? 0) };
    maxId = Math.max(maxId, id);
  }
  for (const r of state.pembelian ?? []) {
    const id = Number(r.id);
    db.pembelian.push({
      id,
      tanggal: String(r.tanggal).slice(0, 10),
      supplier: r.supplier ?? '',
      tokoSimpan: r.toko_kode,
      total: Number(r.total),
      fotoUrl: r.foto_url ?? null,
      items: (r.items ?? []).map((it) => ({
        produkId: Number(it.produk_id), nama: it.nama, qty: Number(it.qty), harga: Number(it.harga),
      })),
    });
    maxId = Math.max(maxId, id);
  }
  db.pembelian.sort((a, b) => (a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : a.id - b.id));
  db.nextId = maxId + 1;
  return db;
}
