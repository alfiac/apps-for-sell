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

function checkItems(tokoSimpan, items) {
  if (!TOKO_KODE.includes(tokoSimpan)) throw new Error('Pilih toko A atau toko B.');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Tidak ada item untuk disimpan.');
  const bad = items.find((it) => it.error || !it.nama || !(it.qty > 0) || !(it.harga >= 0));
  if (bad) throw new Error(`Ada baris tidak valid: "${bad.raw ?? bad.nama}" — ${bad.error ?? 'periksa data'}`);
}

// Edit pembelian yang sudah ada: stok lama dikembalikan, stok baru diterapkan (toko boleh berubah).
export function applyEdit(db, rec, { tanggal, supplier, tokoSimpan, items }) {
  checkItems(tokoSimpan, items);
  for (const it of rec.items) {
    ensureStok(db, it.produkId);
    db.stok[it.produkId][rec.tokoSimpan] -= it.qty;
  }
  const recItems = [];
  let total = 0;
  for (const it of items) {
    const produk = findOrCreateProduk(db, it.nama);
    db.stok[produk.id][tokoSimpan] += it.qty;
    recItems.push({ produkId: produk.id, nama: produk.nama, qty: it.qty, harga: it.harga });
    total += it.qty * it.harga;
  }
  Object.assign(rec, {
    tanggal: tanggal || rec.tanggal,
    supplier: String(supplier ?? '').trim(),
    tokoSimpan,
    total,
    items: recItems,
    revisi: (rec.revisi ?? 0) + 1,
  });
  return rec;
}

// Stock opname: set stok satu produk di satu toko ke angka hasil hitung fisik.
export function applyOpname(db, produkId, tokoKode, qtyBaru) {
  if (!TOKO_KODE.includes(tokoKode)) throw new Error('Pilih toko A atau toko B.');
  if (!Number.isFinite(qtyBaru) || qtyBaru < 0) throw new Error('Stok baru harus angka 0 atau lebih.');
  const row = ensureStok(db, produkId);
  const sebelum = row[tokoKode];
  row[tokoKode] = qtyBaru;
  return { sebelum, sesudah: qtyBaru };
}

// ---------- Tabel nota (editor) ----------

// Ubah teks angka dari input: "3.500" -> 3500, "1,5" -> 1.5 (qty), "" -> NaN
export function parseAngka(str, { desimal = false } = {}) {
  const s = String(str ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  if (desimal) {
    // qty: koma atau titik dianggap desimal ("1,5" / "1.5")
    if (!/^\d+([.,]\d+)?$/.test(s)) return NaN;
    return Number(s.replace(',', '.'));
  }
  // harga: titik/koma dianggap pemisah ribuan
  if (!/^\d[\d.,]*$/.test(s)) return NaN;
  return Number(s.replace(/[.,]/g, ''));
}

// Baris editor berisi teks mentah dari input: { nama, qty, harga }
export function validateRow(row) {
  const err = {};
  const nama = String(row.nama ?? '').trim();
  if (!nama) err.nama = 'Nama kosong';
  else if (nama.length > 200) err.nama = 'Nama terlalu panjang';
  const qty = parseAngka(row.qty, { desimal: true });
  if (!Number.isFinite(qty)) err.qty = 'Qty belum diisi';
  else if (qty <= 0) err.qty = 'Qty harus > 0';
  const harga = parseAngka(row.harga);
  if (!Number.isFinite(harga)) err.harga = 'Harga belum diisi';
  return err;
}

export function rowToItem(row) {
  return { nama: String(row.nama).trim(), qty: parseAngka(row.qty, { desimal: true }), harga: parseAngka(row.harga) };
}

// Teks hasil OCR/koreksi -> baris editor. Baris yang tidak terbaca tetap muncul (nama = teks aslinya).
export function rowsFromText(text) {
  return parseText(text).map((p) => ({
    nama: p.nama ?? p.raw,
    qty: p.qty == null ? '' : String(p.qty),
    harga: p.harga == null ? '' : String(p.harga),
  }));
}

export function rowsFromItems(items) {
  return items.map((it) => ({ nama: it.nama, qty: String(it.qty), harga: String(it.harga) }));
}

// Ringkasan editor: total hitungan, jumlah baris error, selisih dengan total di nota.
export function summarizeRows(rows, totalNotaStr) {
  let total = 0;
  let errors = 0;
  for (const r of rows) {
    const e = validateRow(r);
    if (Object.keys(e).length) errors++;
    else {
      const it = rowToItem(r);
      total += it.qty * it.harga;
    }
  }
  const totalNota = parseAngka(totalNotaStr);
  const selisih = Number.isFinite(totalNota) ? totalNota - total : null;
  return { total, errors, totalNota: Number.isFinite(totalNota) ? totalNota : null, selisih };
}

// ---------- Sinkron ke server ----------

// Payload POST /api/pembelian. Dibuat di perangkat saat pembelian disimpan.
export function buildPayload({ clientId, tanggal, supplier, tokoSimpan, items, rawText, fotoId, totalNota }) {
  return {
    type: 'pembelian',
    clientId,
    tanggal,
    supplier: String(supplier ?? '').trim(),
    tokoSimpan,
    rawText: rawText ?? '',
    totalNota: totalNota ?? null,
    fotoId: fotoId ?? null,
    fotoUrl: null,
    items: items.map((it) => ({ nama: String(it.nama).trim(), qty: it.qty, harga: it.harga })),
  };
}

// Payload POST /api/pembelian-edit.
export function buildEditPayload({ clientId, pembelianId, tanggal, supplier, tokoSimpan, items, alasan, totalNota }) {
  return {
    type: 'edit',
    clientId,
    pembelianId,
    tanggal,
    supplier: String(supplier ?? '').trim(),
    tokoSimpan,
    alasan: String(alasan ?? '').trim(),
    totalNota: totalNota ?? null,
    items: items.map((it) => ({ nama: String(it.nama).trim(), qty: it.qty, harga: it.harga })),
  };
}

// Payload POST /api/opname. Produk dikenali lewat nama, supaya produk yang belum tersinkron tetap bisa.
export function buildOpnamePayload({ clientId, nama, tokoKode, qtyBaru, alasan }) {
  return { type: 'opname', clientId, nama: String(nama).trim(), tokoKode, qtyBaru, alasan: String(alasan ?? '').trim() };
}

const fail = (error) => ({ ok: false, error });

function validateCommon(body) {
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId, tanggal, supplier, tokoSimpan, items, totalNota } = body;
  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  if (typeof tanggal !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return fail('tanggal harus YYYY-MM-DD.');
  if (!TOKO_KODE.includes(tokoSimpan)) return fail('tokoSimpan harus A atau B.');
  if (!Array.isArray(items) || items.length === 0 || items.length > 500) return fail('items kosong atau terlalu banyak.');
  if (totalNota != null && !(Number.isFinite(Number(totalNota)) && Number(totalNota) >= 0)) return fail('totalNota tidak valid.');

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
  return {
    ok: true,
    value: {
      clientId,
      tanggal,
      supplier: String(supplier ?? '').trim().slice(0, 200),
      tokoSimpan,
      totalNota: totalNota == null ? null : Number(totalNota),
      total: clean.reduce((s, it) => s + it.qty * it.harga, 0),
      items: clean,
    },
  };
}

// Validasi di server untuk pembelian baru.
export function validatePayload(body) {
  const v = validateCommon(body);
  if (!v.ok) return v;
  const { fotoUrl, rawText } = body;
  if (fotoUrl != null && (typeof fotoUrl !== 'string' || !/^(https:\/\/|\/dev-foto\/)/.test(fotoUrl))) return fail('fotoUrl tidak valid.');
  v.value.fotoUrl = fotoUrl ?? null;
  v.value.rawText = String(rawText ?? '').slice(0, 20000);
  return v;
}

// Validasi di server untuk edit pembelian.
export function validateEditPayload(body) {
  const v = validateCommon(body);
  if (!v.ok) return v;
  const id = Number(body.pembelianId);
  if (!Number.isInteger(id) || id <= 0) return fail('pembelianId tidak valid.');
  const alasan = String(body.alasan ?? '').trim();
  if (!alasan) return fail('Alasan edit wajib diisi.');
  v.value.pembelianId = id;
  v.value.alasan = alasan.slice(0, 500);
  return v;
}

export function validateOpnamePayload(body) {
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId, nama, tokoKode, qtyBaru, alasan } = body;
  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  const n = String(nama ?? '').trim();
  if (!n || n.length > 200) return fail('Nama produk tidak valid.');
  if (!TOKO_KODE.includes(tokoKode)) return fail('tokoKode harus A atau B.');
  const q = Number(qtyBaru);
  if (!Number.isFinite(q) || q < 0) return fail('Stok baru harus angka 0 atau lebih.');
  const a = String(alasan ?? '').trim();
  if (!a) return fail('Alasan penyesuaian wajib diisi.');
  return { ok: true, value: { clientId, nama: n, key: normKey(n), tokoKode, qtyBaru: q, alasan: a.slice(0, 500) } };
}

// Ubah respons GET /api/state menjadi bentuk db lokal (outbox dipertahankan oleh pemanggil).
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
      clientId: r.client_id ?? null,
      tanggal: String(r.tanggal).slice(0, 10),
      supplier: r.supplier ?? '',
      tokoSimpan: r.toko_kode,
      total: Number(r.total),
      totalNota: r.total_nota == null ? null : Number(r.total_nota),
      fotoUrl: r.foto_url ?? null,
      revisi: Number(r.jumlah_revisi ?? 0),
      items: (r.items ?? []).map((it) => ({
        produkId: Number(it.produk_id), nama: it.nama, qty: Number(it.qty), harga: Number(it.harga),
      })),
    });
    maxId = Math.max(maxId, id);
  }
  db.pembelian.sort((a, b) => (a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : a.id - b.id));
  db.opname = (state.opname ?? []).map((o) => ({
    nama: o.nama, tokoKode: o.toko_kode, sebelum: Number(o.qty_sebelum), sesudah: Number(o.qty_sesudah),
    alasan: o.alasan, waktu: o.dibuat_pada,
  }));
  db.nextId = maxId + 1;
  return db;
}
