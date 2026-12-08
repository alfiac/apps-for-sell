// Logika inti (tanpa DOM) — mudah diuji dengan `node --test`.

// Daftar kode toko. Diisi ulang dari server lewat setDaftarToko (master toko); isi awal A dan B.
export const TOKO_KODE = ['A', 'B'];
export function setDaftarToko(kodes) {
  const baru = [...new Set((kodes ?? []).map(String).filter(Boolean))];
  if (baru.length) TOKO_KODE.splice(0, TOKO_KODE.length, ...baru);
}
// Kode toko di payload: bentuknya saja yang dicek; keberadaan toko dicek server lewat kunci asing.
export const kodeTokoValid = (k) => typeof k === 'string' && /^[A-Za-z0-9_-]{1,10}$/.test(k);

// Alokasi qty satu barang ke beberapa toko: { A: 6, B: 4 }. Total harus sama dengan qty barang.
// null/kosong = semua ke toko utama. Mengembalikan objek bersih, atau null bila semua ke toko utama.
export function rapikanAlokasi(alokasi, qty, tokoUtama) {
  if (alokasi == null) return null;
  if (typeof alokasi !== 'object' || Array.isArray(alokasi)) throw new Error('Alokasi tidak valid.');
  const out = {};
  let jumlah = 0;
  for (const [kode, v] of Object.entries(alokasi)) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new Error('Qty alokasi harus 0 atau lebih.');
    if (n === 0) continue;
    out[kode] = n;
    jumlah += n;
  }
  if (Math.abs(jumlah - qty) > 0.0005) throw new Error(`Pembagian toko berjumlah ${jumlah}, harus ${qty}.`);
  const kunci = Object.keys(out);
  if (kunci.length === 1 && kunci[0] === tokoUtama) return null;
  return out;
}
// Pecah qty barang per toko (alokasi, atau semua ke toko utama).
export const bagiToko = (it, tokoUtama) => it.alokasi && Object.keys(it.alokasi).length ? it.alokasi : { [tokoUtama]: it.qty };

// ---------- Parser baris nota ----------
// Format yang dikenali (huruf besar/kecil bebas):
//   "Indomie Goreng 5 x 3500"            "Indomie Goreng 5 3500"
//   "Indomie Goreng 5 * 3.500"           "Indomie Goreng 5 @ 3.500"
//   "Gula Pasir 2 KG x 14.000"           (satuan sebelum tanda x/@)
//   "Indomie 5 x 3.500 17.500"           (subtotal di akhir, dicek: qty × harga = subtotal)
//   "Indomie 5 3.500 17.500"             (tanpa x: hanya diterima bila qty × harga = subtotal)
//   "Rp" di depan harga boleh.
// Format dua baris (nama di baris atas, "5 x 3.500 17.500" di baris bawah) ditangani di rowsFromLines.
const NUM = '(\\d+(?:[.,]\\d+)?)';
const PRICE = '(?:rp\\.?\\s*)?(\\d[\\d.,]*)';
const UNIT = '(?:pcs|pc|bks|bk|btl|dus|pak|pck|kg|gr|g|ltr|lt|l|sak|ikat|lsn|rtg|renteng|bal|krt|box|sct|sachet|kaleng|klg)\\.?';
const SEP = '(?:x|@|\\*)';
const RE_SEP = new RegExp(`^(.+?)\\s+${NUM}\\s*(?:${UNIT}\\s*)?${SEP}\\s*${PRICE}(?:\\s+=?\\s*${PRICE})?$`, 'i');
const RE_TRIPLE = new RegExp(`^(.+?)\\s+${NUM}\\s+${PRICE}\\s+${PRICE}$`, 'i');
const RE_PAIR = new RegExp(`^(.+?)\\s+${NUM}\\s+${PRICE}$`, 'i');
const RE_QTY_LINE = new RegExp(`^${NUM}\\s*(?:${UNIT}\\s*)?${SEP}\\s*${PRICE}(?:\\s+=?\\s*${PRICE})?$`, 'i');

// nama "KG" / "PCS" saja: itu satuan dari baris qty ("2 KG x 17.500"), bukan nama barang
const RE_UNIT_SAJA = new RegExp(`^${UNIT}x?$`, 'i'); // diuji pada huruf saja: "KG x." menjadi "KGx"
const toQty = (s) => Number(String(s).replace(',', '.'));
const toPrice = (s) => Number(String(s).replace(/[.,]/g, ''));
// qty × harga dibanding subtotal di nota. Qty bulat: harus persis (selisih apa pun = salah baca).
// Qty pecahan (mis. 1,5 kg): boleh selisih pembulatan kecil.
const close = (prod, sub, qty = 1) => Math.abs(prod - sub) <= (Number.isInteger(qty) ? 1 : Math.max(1, sub * 0.005));

function build(raw, nama, qty, harga, subtotal) {
  nama = String(nama).trim().replace(/^\d{1,3}[.)]\s+(?=\S)/, '');
  if (!nama) return { raw, nama: raw, qty: null, harga: null, error: 'nama produk kosong' };
  if (!Number.isFinite(qty) || qty <= 0) return { raw, nama, qty: null, harga, error: 'qty harus > 0' };
  if (!Number.isFinite(harga) || harga < 0) return { raw, nama, qty, harga: null, error: 'harga tidak valid' };
  if (subtotal != null && !close(qty * harga, subtotal, qty)) {
    return { raw, nama, qty, harga, subtotal, error: `qty × harga (${qty * harga}) ≠ subtotal di nota (${subtotal})` };
  }
  return { raw, nama, qty, harga, ...(subtotal != null ? { subtotal } : {}), error: null };
}

// qty × harga ≠ subtotal, tapi hanya beda satu digit: hampir pasti OCR salah baca (0 terbaca 9, dst.).
// Baris tetap dipakai dengan peringatan + saran harga, bukan dibuang.
function miripSalahBaca(qty, harga, sub) {
  if (!(qty > 0) || !(harga >= 100) || !(sub >= 100)) return false;
  const h = sub / qty;
  return (Number.isInteger(h) && jarakDigit(h, harga) <= 1) || jarakDigit(Math.round(qty * harga), sub) <= 1;
}

// Rapikan angka yang salah baca OCR sebelum diparse. Sengaja hati-hati supaya nama barang tidak rusak:
// - tanda kali "×" → "x"
// - akhiran ",-" atau "=-" pada harga ("3.500,-") dibuang
// - sen ",00"/".00" di belakang harga ("3.500,00", "3,500.00") dibuang
// - huruf O/o → 0 dan l/I/| → 1 HANYA di dalam token berbentuk angka: ada pemisah ribuan
//   ("l7.5OO" → "17.500") atau diawali angka ("35OO" → "3500"). Token seperti "B29" atau "SOS" tidak diubah.
const RE_TOKEN_RIBUAN = /^[\dOolI|]{1,3}(?:[.,][\dOolI|]{3})+$/;
const RE_TOKEN_DIGIT_O = /^\d[\dOo]+$/;
const gantiHurufAngka = (t) => t.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1');
export function rapikanAngka(line) {
  return String(line ?? '')
    .replace(/×/g, ' x ')
    .replace(/(^|\s)[|\]\[](?=\s|$)/g, ' ') // garis tepi nota terbaca "|"
    .replace(/(\d)[)\]|](?=\s|$)/g, '$1') // "3.100)" → "3.100"
    .replace(/(^|\s)R[nmo]\.?(?=\s*\d)/g, '$1Rp') // "Rn 29.000" → "Rp 29.000"
    .replace(/(^|\s)(\d{1,3})\/(\d{3})(?=\s|$)/g, '$1$2.$3') // "36/000" → "36.000"
    .replace(/(\d)\s*[,=]\s*-(?=\s|$)/g, '$1')
    .replace(/(\d{1,3}(?:[.,]\d{3})+|\d{3,})[.,]00(?=\s|$)/g, '$1')
    .split(/(\s+)/)
    .map((t) => {
      const inti = t.replace(/^(rp\.?)/i, '');
      const awal = t.slice(0, t.length - inti.length);
      if (!/\d/.test(inti)) return t;
      if (RE_TOKEN_RIBUAN.test(inti)) return awal + gantiHurufAngka(inti);
      if (RE_TOKEN_DIGIT_O.test(inti)) return awal + gantiHurufAngka(inti);
      return t;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

// Angka berbentuk ribuan ("3.100", "17,500"): hampir pasti harga, bukan qty.
const bentukRibuan = (t) => /^\d{1,3}(?:[.,]\d{3})+$/.test(String(t));
// "3.100 x 40" (harga dulu, lalu qty): tukar bila angka pertama berbentuk ribuan dan kedua qty wajar,
// atau bila hanya urutan tertukar yang cocok dengan subtotal.
function tukarHargaQty(a, b, sub) {
  const qtyB = toQty(b);
  const hargaA = toPrice(a);
  if (!(qtyB > 0) || !(hargaA > 0)) return false;
  if (sub != null) return !close(toQty(a) * toPrice(b), sub, toQty(a)) && close(qtyB * hargaA, sub, qtyB);
  return bentukRibuan(a) && !bentukRibuan(b) && qtyB <= 1000;
}

// "2 GULA PASIR 1KG 34.000": qty di depan, angka terakhir = jumlah. Harga satuan = jumlah ÷ qty.
const BULAN = /^(jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*\b/i;
const RE_QTY_DEPAN = /^(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:x\s+)?([a-z][^]*?)\s+(?:rp\.?\s*)?(\d[\d.,]*)$/i;

export function parseLine(line) {
  const s = rapikanAngka(String(line ?? '').replace(/\s+/g, ' ').trim());
  if (!s) return null;

  let m = s.match(RE_SEP);
  if (m) {
    const sub = m[4] != null ? toPrice(m[4]) : null;
    if (tukarHargaQty(m[2], m[3], sub)) return build(s, m[1], toQty(m[3]), toPrice(m[2]), sub);
    return build(s, m[1], toQty(m[2]), toPrice(m[3]), sub);
  }

  m = s.match(RE_TRIPLE);
  if (m) {
    const qty = toQty(m[2]);
    const harga = toPrice(m[3]);
    const sub = toPrice(m[4]);
    if (close(qty * harga, sub, qty)) return build(s, m[1], qty, harga, sub);
    if (miripSalahBaca(qty, harga, sub)) return build(s, m[1], qty, harga, sub); // error subtotal → peringatan
    return { raw: s, nama: s, qty: null, harga: null, error: 'format tidak dikenali (contoh: "Nama 5 x 3500")' };
  }

  // "1 MINYAK BIMOLI 21 38.500": qty di depan lebih masuk akal daripada nama yang diawali angka
  const depan = s.match(RE_QTY_DEPAN);
  m = s.match(RE_PAIR);
  if (m && !(depan && /^\d{1,4}\s+[a-z]/i.test(m[1]))) return build(s, m[1], toQty(m[2]), toPrice(m[3]), null);

  m = depan;
  if (m && !isNonItemLine(s) && !BULAN.test(m[2])) {
    const qty = toQty(m[1]);
    const sub = toPrice(m[3]);
    if (qty > 0 && sub >= 100 && sub >= qty) {
      const harga = sub / qty;
      if (Number.isInteger(harga)) return build(s, m[2], qty, harga, sub);
      return { raw: s, nama: m[2].trim(), qty, harga: Math.round(harga), subtotal: sub, error: `jumlah ${sub} ÷ qty ${qty} tidak bulat` };
    }
  }

  return { raw: s, nama: s, qty: null, harga: null, error: 'format tidak dikenali (contoh: "Nama 5 x 3500")' };
}

// Rapikan salah baca OCR umum di baris qty: tanda kutip nyasar ("KG’"), titik setelah qty ("2. KG"),
// titik setelah tanda x ("x.17.500"), dan @ yang menempel pada angka ("1@").
export function rapikanQtyLine(line) {
  return rapikanAngka(line)
    .replace(/[’‘'`´"]/g, ' ')
    .replace(/(\d)\.(?=\s*[a-z])/gi, '$1 ')
    .replace(/([x@*])\.\s*(?=\d)/gi, '$1 ')
    .replace(/(\d)@/g, '$1 @ ')
    .replace(/\s+/g, ' ')
    .trim();
}

const RE_QTY_TRIPLE = new RegExp(`^${NUM}\\s*(?:${UNIT}\\s*)?\\s+${PRICE}\\s+${PRICE}$`, 'i');

// Baris tanpa nama berisi qty dan harga, mis. "5 x 3.500 17.500", "2 KG @ 14.000", atau "5 3.500 17.500"
// (tanpa x: hanya diterima bila qty × harga = subtotal).
export function parseQtyLine(line) {
  const s = rapikanQtyLine(line);
  let m = s.match(RE_QTY_LINE);
  if (m) {
    const sub = m[3] != null ? toPrice(m[3]) : null;
    if (tukarHargaQty(m[1], m[2], sub)) return { qty: toQty(m[2]), harga: toPrice(m[1]), subtotal: sub };
    return { qty: toQty(m[1]), harga: toPrice(m[2]), subtotal: sub };
  }
  m = s.match(RE_QTY_TRIPLE);
  if (m) {
    const qty = toQty(m[1]);
    const harga = toPrice(m[2]);
    const sub = toPrice(m[3]);
    if (close(qty * harga, sub, qty) || miripSalahBaca(qty, harga, sub)) return { qty, harga, subtotal: sub };
  }
  return null;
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
  return { nextId: 1, produk: {}, stok: {}, pembelian: [], batas: {}, harga: {} };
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
  if (!TOKO_KODE.includes(tokoSimpan)) throw new Error('Pilih toko yang masih aktif.');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Tidak ada item untuk disimpan.');

  const bad = items.find((it) => it.error || !it.nama || !(it.qty > 0) || !(it.harga >= 0));
  if (bad) throw new Error(`Ada baris tidak valid: "${bad.raw ?? bad.nama}" — ${bad.error ?? 'periksa data'}`);

  const tgl = tanggal || new Date().toISOString().slice(0, 10);
  const pembelianId = db.nextId++;
  const recItems = [];
  let total = 0;

  for (const it of items) {
    const produk = findOrCreateProduk(db, it.nama);
    const alokasi = rapikanAlokasi(it.alokasi, it.qty, tokoSimpan);
    for (const [k, n] of Object.entries(bagiToko({ qty: it.qty, alokasi }, tokoSimpan))) db.stok[produk.id][k] = (db.stok[produk.id][k] ?? 0) + n;
    recItems.push({ produkId: produk.id, nama: produk.nama, qty: it.qty, harga: it.harga, alokasi });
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
  if (!TOKO_KODE.includes(tokoSimpan)) throw new Error('Pilih toko yang masih aktif.');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Tidak ada item untuk disimpan.');
  const bad = items.find((it) => it.error || !it.nama || !(it.qty > 0) || !(it.harga >= 0));
  if (bad) throw new Error(`Ada baris tidak valid: "${bad.raw ?? bad.nama}" — ${bad.error ?? 'periksa data'}`);
}

// Edit pembelian yang sudah ada: stok lama dikembalikan, stok baru diterapkan (toko boleh berubah).
export function applyEdit(db, rec, { tanggal, supplier, tokoSimpan, items }) {
  checkItems(tokoSimpan, items);
  for (const it of rec.items) {
    ensureStok(db, it.produkId);
    for (const [k, n] of Object.entries(bagiToko(it, rec.tokoSimpan))) db.stok[it.produkId][k] = (db.stok[it.produkId][k] ?? 0) - n;
  }
  const recItems = [];
  let total = 0;
  for (const it of items) {
    const produk = findOrCreateProduk(db, it.nama);
    const alokasi = rapikanAlokasi(it.alokasi, it.qty, tokoSimpan);
    for (const [k, n] of Object.entries(bagiToko({ qty: it.qty, alokasi }, tokoSimpan))) db.stok[produk.id][k] = (db.stok[produk.id][k] ?? 0) + n;
    recItems.push({ produkId: produk.id, nama: produk.nama, qty: it.qty, harga: it.harga, alokasi });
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
  if (!TOKO_KODE.includes(tokoKode)) throw new Error('Pilih toko yang masih aktif.');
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
  if (row.alokasi && !err.qty) {
    const jumlah = Object.values(row.alokasi).reduce((a, v) => a + (parseAngka(v, { desimal: true }) || 0), 0);
    if (Math.abs(jumlah - qty) > 0.0005) err.qty = `Pembagian toko berjumlah ${jumlah}, harus ${qty}`;
  }
  return err;
}

export function rowToItem(row) {
  const item = { nama: String(row.nama).trim(), qty: parseAngka(row.qty, { desimal: true }), harga: parseAngka(row.harga) };
  if (row.alokasi) {
    const a = {};
    for (const [k, v] of Object.entries(row.alokasi)) { const n = parseAngka(v, { desimal: true }); if (n > 0) a[k] = n; }
    if (Object.keys(a).length) item.alokasi = a;
  }
  return item;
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
export function buildPayload({ clientId, tanggal, supplier, tokoSimpan, items, rawText, fotoId, fotoIds, totalNota, ocr, ocrGt, bayar, jatuhTempo }) {
  const tempo = bayar === 'tempo';
  return {
    type: 'pembelian',
    bayar: tempo ? 'tempo' : 'lunas',
    jatuhTempo: tempo ? jatuhTempo ?? null : null,
    ocr: ocr ?? null,
    ocrGt: ocrGt ?? null,
    clientId,
    tanggal,
    supplier: String(supplier ?? '').trim(),
    tokoSimpan,
    rawText: rawText ?? '',
    totalNota: totalNota ?? null,
    fotoIds: fotoIds ?? (fotoId ? [fotoId] : []),
    fotoUrls: [],
    items: items.map((it) => ({ nama: String(it.nama).trim(), teks: String(it.teks ?? it.nama).trim(), qty: it.qty, harga: it.harga, alokasi: it.alokasi ?? null })),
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
    items: items.map((it) => ({ nama: String(it.nama).trim(), teks: String(it.teks ?? it.nama).trim(), qty: it.qty, harga: it.harga, alokasi: it.alokasi ?? null })),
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
  if (!kodeTokoValid(tokoSimpan)) return fail('tokoSimpan tidak valid.');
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
    const teks = String(it?.teks ?? '').trim().slice(0, 200) || nama;
    let alokasi = null;
    try {
      alokasi = rapikanAlokasi(it?.alokasi, qty, tokoSimpan);
      for (const k of Object.keys(alokasi ?? {})) if (!kodeTokoValid(k)) throw new Error('Kode toko alokasi tidak valid.');
    } catch (e) { return fail(`Item ${i + 1}: ${e.message}`); }
    clean.push({ nama, key: normKey(nama), qty, harga, teks, teksKey: normKey(teks), alokasi });
  }
  return {
    ok: true,
    value: {
      clientId,
      tanggal,
      supplier: String(supplier ?? '').trim().slice(0, 200),
      supplierKey: normKey(String(supplier ?? '').slice(0, 200)),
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
  // beberapa foto per nota (nota panjang); fotoUrl tunggal tetap diterima dari versi lama
  const fotoUrls = Array.isArray(body.fotoUrls) && body.fotoUrls.length ? body.fotoUrls : fotoUrl ? [fotoUrl] : [];
  if (fotoUrls.length > 5) return fail('Maksimal 5 foto per nota.');
  if (fotoUrls.some((u) => typeof u !== 'string' || !/^(https:\/\/|\/dev-foto\/|\/api\/foto-lihat\?u=)/.test(u))) return fail('fotoUrl tidak valid.');
  v.value.fotoUrls = fotoUrls;
  v.value.fotoUrl = fotoUrls[0] ?? null;
  v.value.rawText = String(rawText ?? '').slice(0, 20000);
  const ocrErr = checkOcr(body.ocr ?? null, body.ocrGt ?? null);
  if (ocrErr) return fail(ocrErr);
  v.value.ocr = body.ocr ?? null;
  v.value.ocrGt = body.ocrGt ?? null;
  // status pembayaran: antrean dari versi lama tidak mengirim bayar, dianggap lunas
  const b = cekBayar(body.bayar ?? 'lunas', body.jatuhTempo, v.value.tanggal);
  if (!b.ok) return b;
  v.value.bayar = b.value.bayar;
  v.value.jatuhTempo = b.value.jatuhTempo;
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
  if (!kodeTokoValid(tokoKode)) return fail('tokoKode tidak valid.');
  const q = Number(qtyBaru);
  if (!Number.isFinite(q) || q < 0) return fail('Stok baru harus angka 0 atau lebih.');
  const a = String(alasan ?? '').trim();
  if (!a) return fail('Alasan penyesuaian wajib diisi.');
  return { ok: true, value: { clientId, nama: n, key: normKey(n), tokoKode, qtyBaru: q, alasan: a.slice(0, 500) } };
}

// Ubah respons GET /api/state menjadi bentuk db lokal (outbox dipertahankan oleh pemanggil).
export function fromServerState(state) {
  if (Array.isArray(state.toko)) setDaftarToko(state.toko.filter((t) => t.aktif !== false).map((t) => t.kode));
  const db = emptyDb();
  db.toko = Array.isArray(state.toko) ? state.toko.map((t) => ({ kode: t.kode, nama: t.nama, aktif: t.aktif !== false })) : [{ kode: 'A', nama: 'Toko A', aktif: true }, { kode: 'B', nama: 'Toko B', aktif: true }];
  let maxId = 0;
  for (const p of state.produk ?? []) {
    const id = Number(p.id);
    db.produk[id] = { id, nama: p.nama, key: normKey(p.nama), aktif: p.aktif !== false };
    if (p.satuan || p.kemasan) Object.assign(db.produk[id], { satuan: p.satuan ?? null, kemasan: p.kemasan ?? null, isi: p.isi == null ? null : Number(p.isi) });
    const angka = (v) => (v == null ? null : Number(v));
    const st = p.stok && typeof p.stok === 'object' ? p.stok : { A: p.stok_a ?? 0, B: p.stok_b ?? 0 };
    const mn = p.min && typeof p.min === 'object' ? p.min : { A: p.min_a, B: p.min_b };
    db.stok[id] = {};
    db.batas[id] = {};
    for (const k of TOKO_KODE) { db.stok[id][k] = Number(st[k] ?? 0); db.batas[id][k] = angka(mn[k]); }
    for (const k of Object.keys(st)) if (!(k in db.stok[id])) db.stok[id][k] = Number(st[k]);
    db.harga[id] = { terakhir: angka(p.harga_terakhir), rata: angka(p.harga_rata) };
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
      fotoUrls: Array.isArray(r.foto_urls) && r.foto_urls.length ? r.foto_urls : r.foto_url ? [r.foto_url] : [],
      fotoUrl: (Array.isArray(r.foto_urls) && r.foto_urls[0]) || r.foto_url || null,
      revisi: Number(r.jumlah_revisi ?? 0),
      bayar: r.bayar === 'tempo' ? 'tempo' : 'lunas',
      jatuhTempo: r.jatuh_tempo ? String(r.jatuh_tempo).slice(0, 10) : null,
      lunasPada: r.lunas_pada ?? null,
      items: (r.items ?? []).map((it) => ({
        produkId: Number(it.produk_id), nama: it.nama, teks: it.teks_nota ?? it.nama, qty: Number(it.qty), harga: Number(it.harga),
        alokasi: it.alokasi && typeof it.alokasi === 'object' ? Object.fromEntries(Object.entries(it.alokasi).map(([k, v]) => [k, Number(v)])) : null,
      })),
    });
    maxId = Math.max(maxId, id);
  }
  db.pembelian.sort((a, b) => (a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : a.id - b.id));
  db.opname = (state.opname ?? []).map((o) => ({
    nama: o.nama, tokoKode: o.toko_kode, sebelum: Number(o.qty_sebelum), sesudah: Number(o.qty_sesudah),
    alasan: o.alasan, waktu: o.dibuat_pada,
  }));
  // semua nota tempo yang belum lunas (juga yang lebih lama dari daftar pembelian di atas)
  db.utang = (state.utang ?? []).map((u) => {
    const id = Number(u.id);
    maxId = Math.max(maxId, id);
    return {
      id, clientId: u.client_id ?? null, tanggal: String(u.tanggal).slice(0, 10), supplier: u.supplier ?? '', tokoSimpan: u.toko_kode,
      total: Number(u.total), jatuhTempo: u.jatuh_tempo ? String(u.jatuh_tempo).slice(0, 10) : null,
    };
  });
  db.supplier = state.supplier ?? [];
  db.alias = Object.fromEntries((state.alias ?? []).map((a) => [a.alias_key, a.nama]));
  db.nextId = maxId + 1;
  return db;
}

// ---------- v0.4: baris nota, alias, kemiripan, dataset ----------

// Baris yang bukan barang (total, pembayaran, kasir, dsb.)
const NON_ITEM = /\b(sub\s*t[o0]ta[l1i|]|grand\s*t[o0]ta[l1i|]|t[o0]ta[l1i|]|potongan|jumlah|jml|member|poin|point|qris|debit|edc|tunai|cash|kembali(an)?|bayar|ppn|pajak|diskon|disc|kasir|tanggal|tgl|jam|terima\s*kasih|npwp|telp|hp|wa|struk|no\.?\s*nota|jl|jln|jalan|alamat)\b/i;

// Tanggal tertulis: "12 Desember 2026", "06 Des 26", "6-Des-2026"
const TANGGAL = /\b\d{1,2}[\s/-]+(jan|feb|mar|apr|mei|jun|jul|agu|agt|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?[\s/-]+\d{2,4}\b/i;

export function isNonItemLine(line) {
  const s = String(line ?? '');
  return NON_ITEM.test(s) || TANGGAL.test(s);
}

// Total di nota: baris "TOTAL ..." / "GRAND TOTAL ..." (bukan subtotal), angka terakhir di baris itu.
export function detectTotal(lines) {
  let found = null;
  for (const raw of lines) {
    const s = rapikanAngka(raw);
    // "TOTAL" sering salah baca: T0TAL, TOTAI, TOTA1. "JUMLAH" juga dipakai sebagai total di faktur.
    if (!/\b((grand\s*)?t[o0]ta[l1i|](?![a-z])|jumlah|jml)/i.test(s) || /\bsub\s*t[o0]ta[l1i|]/i.test(s)) continue;
    if (/t[o0]ta[l1i|]\s*(item|qty|barang|jenis)/i.test(s)) continue; // "TOTAL ITEM 2" bukan uang
    const nums = s.match(/\d[\d.,]*/g);
    if (!nums) continue;
    const n = parseAngka(nums[nums.length - 1]);
    if (Number.isFinite(n) && n > 0) found = n;
  }
  return found;
}

// Kemiripan 0..1 berbasis jarak Levenshtein pada key.
export function similarity(a, b) {
  const s = normKey(a);
  const t = normKey(b);
  if (!s.length && !t.length) return 1;
  if (s === t) return 1;
  const prev = Array.from({ length: t.length + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (s[i - 1] === t[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return 1 - prev[t.length] / Math.max(s.length, t.length);
}

// Produk paling mirip (selain yang persis sama). null jika tidak ada yang cukup mirip.
export function bestMatch(nama, produkList, min = 0.7) {
  const key = normKey(nama);
  let best = null;
  for (const p of produkList) {
    if (p.key === key) return null; // sudah produk yang ada
    const score = similarity(nama, p.nama);
    if (score >= min && (!best || score > best.score)) best = { nama: p.nama, score };
  }
  return best;
}

// Baris diskon satu barang, mis. "DISKON -1.000", "DISC 10%", "POT. 500", "HEMAT Rp 2.000".
// Hasil: { rupiah } atau { persen }, selain itu null.
const RE_DISKON = /^(?:diskon|disc|dis|potongan|pot|hemat|promo)\b\.?[^\d%-]*-?\s*(?:rp\.?\s*)?(\d[\d.,]*)\s*(%)?\s*-?$/i;
export function parseDiskon(line) {
  const m = rapikanAngka(line).match(RE_DISKON);
  if (!m) return null;
  if (m[2]) {
    const persen = Number(m[1].replace(',', '.'));
    return persen > 0 && persen < 100 ? { persen } : null;
  }
  const rupiah = toPrice(m[1]);
  return rupiah > 0 ? { rupiah } : null;
}

// Baris teks nota -> baris tabel. Baris bukan barang dilewati.
// alias: { [aliasKey]: namaProduk } — nama di nota yang sudah pernah dipetakan ke produk.
// Saran yang ikut di baris (ditampilkan sebagai tombol, tidak diterapkan otomatis):
//   saranHarga  subtotal ÷ qty bila qty × harga ≠ subtotal, atau harga bersih setelah diskon
//   saranQty    subtotal ÷ harga bila hasilnya bulat (qty yang salah baca, mis. 6 terbaca 5)
//   diskon      potongan rupiah untuk barang ini (dari baris DISKON tepat di bawahnya)
// Versi dengan status pasangan per baris (dipakai layar foto nota). Status tiap indeks baris:
//   { jenis: 'satu' }                        barang lengkap dalam satu baris
//   { jenis: 'nama', pasang: j }             nama barang, pasangannya baris qty/harga j
//   { jenis: 'qty', pasang: i }              baris qty/harga, pasangannya baris nama i
//   { jenis: 'yatim-nama' }                  ada nama tetapi tidak ada baris qty/harga sesudahnya
//   { jenis: 'yatim-qty' }                   ada qty/harga tetapi tidak ada nama sebelumnya
//   { jenis: 'diskon' } | { jenis: 'lain' }  diskon barang / baris bukan barang (toko, total, alamat)
// opsi.yatim: baris yatim tetap dimasukkan ke tabel (nama atau qty/harga kosong, bertanda merah) supaya
// bisa dibetulkan di tabel nota. Nama yatim hanya disimpan setelah barang pertama, jadi kepala nota (nama toko) tidak ikut.
export function rowsFromLinesDetail(lines, alias = {}, opsi = {}) {
  const rows = [];
  const status = new Array(lines.length).fill(null);
  const list = lines.map((l) => String(l ?? ''));
  const bulat = (n) => Number.isFinite(n) && n > 0 && Math.abs(n - Math.round(n)) < 1e-9;
  let barisTerakhir = -1; // indeks baris teks terakhir yang menjadi barang (untuk menempelkan diskon)
  const push = (teks, qty, harga, peringatan, sub) => {
    const mapped = alias[normKey(teks)];
    const row = {
      teks,
      nama: mapped ?? teks,
      qty: qty == null ? '' : String(qty),
      harga: harga == null ? '' : String(harga),
    };
    if (peringatan) {
      row.peringatan = peringatan;
      if (sub != null && qty > 0 && bulat(sub / qty) && sub / qty !== harga) row.saranHarga = String(sub / qty);
      if (sub != null && harga > 0 && bulat(sub / harga) && sub / harga !== qty) row.saranQty = String(sub / harga);
    }
    rows.push(row);
  };
  for (let i = 0; i < list.length; i++) {
    // diskon tepat di bawah sebuah barang (boleh dipisah baris kosong): tempelkan ke barang itu
    const dis = parseDiskon(list[i]);
    if (dis) {
      status[i] = { jenis: 'diskon' };
      const row = rows.at(-1);
      const antara = list.slice(barisTerakhir + 1, i).every((l) => !l.trim());
      if (row && barisTerakhir >= 0 && antara) {
        const qty = parseAngka(row.qty, { desimal: true });
        const harga = parseAngka(row.harga);
        if (Number.isFinite(qty) && Number.isFinite(harga) && qty > 0) {
          const kotor = qty * harga;
          const rp = dis.rupiah ?? Math.round((kotor * dis.persen) / 100);
          if (rp < kotor) {
            row.diskon = String(rp);
            row.peringatan = `diskon Rp ${rp.toLocaleString('id-ID')} di nota${dis.persen ? ` (${dis.persen}%)` : ''}`;
            const bersih = (kotor - rp) / qty;
            row.saranHarga = String(bulat(bersih) ? bersih : Math.round(bersih));
          }
        }
        barisTerakhir = i;
      }
      continue;
    }
    let p = parseLine(list[i]);
    if (!p) continue;
    // "4 x 12.000" bisa terbaca sebagai barang bernama "x": itu baris qty/harga tanpa nama
    if (!p.error && (p.nama.replace(/[^a-z]/gi, '').length < 2 || RE_UNIT_SAJA.test(p.nama.replace(/[^a-z]/gi, ''))) && parseQtyLine(p.raw)) p = { raw: p.raw, nama: p.raw, qty: null, harga: null, error: 'qty tanpa nama' };
    if (isNonItemLine(p.raw)) { status[i] = { jenis: 'lain' }; continue; }
    const sebelum = rows.length;

    // format dua baris: nama di baris ini, "5 x 3.500 17.500" di baris berikutnya
    // (baris yang sendirinya baris qty/harga, mis. "2 KG x 14.000", bukan nama)
    if (p.error && /[a-z]/i.test(p.raw) && !parseQtyLine(p.raw)) {
      let j = i + 1;
      while (j < list.length && !list[j].trim()) j++; // lewati baris kosong
      const next = parseQtyLine(list[j]);
      if (next) {
        const nama = p.raw.trim();
        const beda = next.subtotal != null && !close(next.qty * next.harga, next.subtotal, next.qty);
        push(nama, next.qty, next.harga, beda ? `qty × harga ≠ subtotal di nota (${next.subtotal})` : null, next.subtotal);
        status[i] = { jenis: 'nama', pasang: j };
        status[j] = { jenis: 'qty', pasang: i };
        i = j;
        barisTerakhir = j;
        continue;
      }
    }
    // qty dan harga terbaca tetapi subtotal di nota tidak cocok: tampilkan sebagai peringatan
    if (p.error && p.qty != null && p.harga != null) {
      push(p.nama, p.qty, p.harga, `qty × harga ≠ subtotal di nota (${p.subtotal})`, p.subtotal);
      status[i] = { jenis: 'satu' };
      barisTerakhir = i;
      continue;
    }
    // baris qty/harga tanpa nama di atasnya
    if (p.error && parseQtyLine(p.raw)) {
      const q = parseQtyLine(p.raw);
      status[i] = { jenis: 'yatim-qty' };
      if (opsi.yatim) {
        const beda = q.subtotal != null && !close(q.qty * q.harga, q.subtotal, q.qty);
        rows.push({ teks: p.raw.trim(), nama: '', qty: String(q.qty), harga: String(q.harga), peringatan: beda ? `qty × harga ≠ subtotal di nota (${q.subtotal})` : 'qty dan harga ini belum punya nama barang' });
        barisTerakhir = i;
      }
      continue;
    }
    // baris tak terbaca tetap ditampilkan bila mirip barang: ada huruf, minimal dua angka (qty dan harga),
    // dan salah satunya mirip harga (>= 100). Baris alamat seperti "31. Raya Cibubur 21" tidak lolos.
    if (p.error) {
      const angka = (p.raw.match(/\d[\d.,]*/g) ?? []).map(toPrice);
      if (!(/[a-z]/i.test(p.raw) && angka.length >= 2 && angka.some((n) => n >= 100))) {
        // hanya huruf (nama barang tanpa qty/harga di bawahnya)?
        if (/[a-z]/i.test(p.raw) && !angka.length && p.raw.replace(/[^a-z]/gi, '').length >= 3) {
          // sebelum barang pertama dianggap kepala nota (nama toko), bukan barang
          if (rows.length > 0) {
            status[i] = { jenis: 'yatim-nama' };
            if (opsi.yatim) {
              push(p.raw.trim(), null, null, 'nama ini belum punya qty dan harga');
              barisTerakhir = i;
            }
          } else status[i] = { jenis: 'lain' };
        } else status[i] = { jenis: 'lain' };
        continue;
      }
    }
    status[i] = { jenis: 'satu' };
    if (p.error) push(p.raw, null, null);
    else push(p.nama, p.qty, p.harga);
    if (rows.length > sebelum) barisTerakhir = i;
  }
  return { rows, status };
}

export function rowsFromLines(lines, alias = {}, opsi = {}) {
  return rowsFromLinesDetail(lines, alias, opsi).rows;
}

// Perbandingan item sebelum vs sesudah edit, untuk tampilan revisi.
// Dicocokkan lewat nama (key). Hasil: [{ status: 'sama'|'ubah'|'tambah'|'hapus', sebelum, sesudah }]
export function diffItems(before = [], after = []) {
  const left = before.map((it) => ({ ...it, _k: normKey(it.nama), _used: false }));
  const out = [];
  for (const b of after) {
    const k = normKey(b.nama);
    const tk = b.teks ? normKey(b.teks) : null;
    // cocokkan lewat nama produk; bila nama diganti, cocokkan lewat teks yang sama di nota
    const a = left.find((x) => !x._used && x._k === k)
      ?? (tk ? left.find((x) => !x._used && x.teks && normKey(x.teks) === tk) : undefined);
    if (!a) { out.push({ status: 'tambah', sebelum: null, sesudah: b }); continue; }
    a._used = true;
    const same = Number(a.qty) === Number(b.qty) && Number(a.harga) === Number(b.harga) && a.nama === b.nama;
    out.push({ status: same ? 'sama' : 'ubah', sebelum: strip(a), sesudah: b });
  }
  for (const a of left) if (!a._used) out.push({ status: 'hapus', sebelum: strip(a), sesudah: null });
  return out;
}
function strip({ _k, _used, ...rest }) { return rest; }

// Validasi data OCR untuk dataset. Mengembalikan pesan error atau null.
export function checkOcr(ocr, gt) {
  if (ocr == null && gt == null) return null;
  // format beberapa foto: { halaman: [{ width, height, lines }] } dengan gt = [[...], [...]]
  if (ocr && Array.isArray(ocr.halaman)) {
    if (ocr.halaman.length === 0 || ocr.halaman.length > 5) return 'ocr: jumlah halaman tidak valid.';
    if (gt != null && (!Array.isArray(gt) || gt.length !== ocr.halaman.length)) return 'ocr_gt harus sejajar dengan halaman OCR.';
    for (const [i, h] of ocr.halaman.entries()) {
      const e = checkOcr(h, gt == null ? null : gt[i]);
      if (e) return `halaman ${i + 1}: ${e}`;
    }
    return null;
  }
  if (!ocr || typeof ocr !== 'object' || !Array.isArray(ocr.lines)) return 'ocr tidak valid.';
  if (ocr.lines.length > 400) return 'ocr terlalu banyak baris.';
  for (const l of ocr.lines) {
    if (typeof l?.text !== 'string' || l.text.length > 500) return 'ocr: teks baris tidak valid.';
    if (!Array.isArray(l.bbox) || l.bbox.length !== 4 || !l.bbox.every(Number.isFinite)) return 'ocr: bbox tidak valid.';
  }
  if (gt != null) {
    if (!Array.isArray(gt) || gt.length !== ocr.lines.length) return 'ocr_gt harus sejajar dengan baris OCR.';
    for (const g of gt) if (typeof g?.text !== 'string' || g.text.length > 500) return 'ocr_gt: teks tidak valid.';
  }
  return null;
}

// ---------- Laporan pengeluaran ----------
// pembelian: [{ tanggal, supplier, tokoSimpan|toko, total, items: [{ nama, qty, harga }] }]
// dari/sampai: 'YYYY-MM-DD' (inklusif)
export function rekapPengeluaran(pembelian, dari, sampai) {
  const list = (pembelian ?? [])
    .map((p) => ({ ...p, tanggal: String(p.tanggal).slice(0, 10), toko: p.tokoSimpan ?? p.toko, total: Number(p.total) }))
    .filter((p) => (!dari || p.tanggal >= dari) && (!sampai || p.tanggal <= sampai))
    .sort((a, b) => (a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : 0));

  const tambah = (map, key, nilai, extra = {}) => {
    const cur = map.get(key) ?? { total: 0, nota: 0, ...extra };
    cur.total += nilai;
    cur.nota += 1;
    map.set(key, cur);
  };
  const perHari = new Map();
  const perBulan = new Map();
  const perSupplier = new Map();
  const perToko = { A: 0, B: 0 };
  const produk = new Map(); // key -> { nama, total, qty, harga: [{tanggal, harga}] }

  for (const p of list) {
    tambah(perHari, p.tanggal, p.total);
    tambah(perBulan, p.tanggal.slice(0, 7), p.total);
    tambah(perSupplier, (p.supplier || '').trim() || '(tanpa nama)', p.total);
    for (const it of p.items ?? []) {
      // pengeluaran per toko mengikuti pembagian barang (alokasi), bukan toko utama nota
      for (const [k, n] of Object.entries(bagiToko(it, p.toko))) perToko[k] = (perToko[k] ?? 0) + Number(n) * Number(it.harga);
    }
    for (const it of p.items ?? []) {
      const k = normKey(it.nama);
      const cur = produk.get(k) ?? { nama: it.nama, total: 0, qty: 0, harga: [] };
      cur.total += Number(it.qty) * Number(it.harga);
      cur.qty += Number(it.qty);
      cur.harga.push({ tanggal: p.tanggal, harga: Number(it.harga) });
      produk.set(k, cur);
    }
  }

  const total = list.reduce((s, p) => s + p.total, 0);
  const urut = (map, keyName) => [...map.entries()].map(([k, v]) => ({ [keyName]: k, ...v }));
  const produkList = [...produk.values()];
  const perubahanHarga = produkList
    .filter((p) => p.harga.length >= 2)
    .map((p) => {
      const awal = p.harga[0].harga;
      const akhir = p.harga[p.harga.length - 1].harga;
      return { nama: p.nama, awal, akhir, selisih: akhir - awal, persen: awal ? ((akhir - awal) / awal) * 100 : 0 };
    })
    .filter((p) => p.selisih !== 0)
    .sort((a, b) => Math.abs(b.persen) - Math.abs(a.persen));

  return {
    dari, sampai, total,
    jumlahNota: list.length,
    rataPerNota: list.length ? total / list.length : 0,
    perHari: urut(perHari, 'tanggal'),
    perBulan: urut(perBulan, 'bulan'),
    perSupplier: urut(perSupplier, 'nama').sort((a, b) => b.total - a.total),
    perToko,
    produkTerbesar: produkList.map(({ harga, ...p }) => p).sort((a, b) => b.total - a.total),
    perubahanHarga,
  };
}

// Rentang tanggal untuk pilihan periode laporan. hariIni: 'YYYY-MM-DD'
export function rentangPeriode(periode, hariIni) {
  const [y, m] = hariIni.split('-').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  const akhirBulan = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const geser = (yy, mm, d) => { const t = new Date(Date.UTC(yy, mm - 1 + d, 1)); return [t.getUTCFullYear(), t.getUTCMonth() + 1]; };
  if (periode === 'bulan-ini') return { dari: `${y}-${pad(m)}-01`, sampai: hariIni };
  if (periode === 'bulan-lalu') { const [yy, mm] = geser(y, m, -1); return { dari: `${yy}-${pad(mm)}-01`, sampai: `${yy}-${pad(mm)}-${pad(akhirBulan(yy, mm))}` }; }
  if (periode === '3-bulan') { const [yy, mm] = geser(y, m, -2); return { dari: `${yy}-${pad(mm)}-01`, sampai: hariIni }; }
  if (periode === 'tahun-ini') return { dari: `${y}-01-01`, sampai: hariIni };
  if (periode === '7-hari') {
    const t = new Date(`${hariIni}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - 6);
    return { dari: t.toISOString().slice(0, 10), sampai: hariIni };
  }
  return { dari: null, sampai: null }; // semua
}

// ---------- Beberapa foto per nota ----------
const kunciBaris = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Foto lanjutan biasanya mengulang beberapa baris terakhir foto sebelumnya.
// Kembalikan jumlah baris di awal 'berikut' yang sama dengan akhir 'sebelum' (maks 6, dicocokkan longgar).
export function barisTumpangTindih(sebelum, berikut, maks = 6) {
  const a = sebelum.map(kunciBaris).filter(Boolean);
  const b = berikut.map(kunciBaris);
  for (let m = Math.min(maks, a.length, b.length); m >= 1; m--) {
    let cocok = true;
    for (let i = 0; i < m; i++) {
      const x = a[a.length - m + i];
      const y = b[i];
      if (!y || (x !== y && similarity(x, y) < 0.8)) { cocok = false; break; }
    }
    if (cocok) return m;
  }
  return 0;
}

// ---------- Pindah stok antar toko ----------
export function buildPindahPayload({ clientId, nama, dari, ke, qty, alasan }) {
  return { type: 'pindah', clientId, nama: String(nama).trim(), dari, ke, qty, alasan: String(alasan ?? '').trim() };
}

export function validatePindahPayload(body) {
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId, nama, dari, ke, qty, alasan } = body;
  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  const n = String(nama ?? '').trim();
  if (!n || n.length > 200) return fail('Nama produk tidak valid.');
  if (!kodeTokoValid(dari) || !kodeTokoValid(ke) || dari === ke) return fail('Pilih toko asal dan tujuan yang berbeda.');
  const q = Number(qty);
  if (!Number.isFinite(q) || q <= 0) return fail('Jumlah pindah harus lebih dari 0.');
  return { ok: true, value: { clientId, nama: n, key: normKey(n), dari, ke, qty: q, alasan: String(alasan ?? '').trim().slice(0, 500) } };
}

// Terapkan di HP: kurangi toko asal, tambah toko tujuan.
export function applyPindah(db, produkId, dari, ke, qty) {
  if (!TOKO_KODE.includes(dari) || !TOKO_KODE.includes(ke) || dari === ke) throw new Error('Pilih toko asal dan tujuan yang berbeda.');
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('Jumlah pindah harus lebih dari 0.');
  const row = ensureStok(db, produkId);
  row[dari] -= qty;
  row[ke] += qty;
  return row;
}

// ---------- Kartu stok ----------
// Tambahkan saldo berjalan per toko dan total ke mutasi yang sudah urut waktu.
export function kartuStok(mutasi) {
  const saldo = { A: 0, B: 0 };
  return (mutasi ?? []).map((m) => {
    const d = Number(m.delta);
    saldo[m.toko] = (saldo[m.toko] ?? 0) + d;
    const total = Object.values(saldo).reduce((a, b) => a + b, 0);
    return { ...m, delta: d, saldoA: saldo.A, saldoB: saldo.B, saldoToko: { ...saldo }, saldo: total };
  });
}

// ---------- Barang rusak / hilang ----------
export const SEBAB_KELUAR = ['rusak', 'hilang', 'lainnya'];

export function buildKeluarPayload({ clientId, nama, tokoKode, qty, sebab, alasan }) {
  return { type: 'keluar', clientId, nama: String(nama).trim(), tokoKode, qty, sebab, alasan: String(alasan ?? '').trim() };
}

export function validateKeluarPayload(body) {
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId, nama, tokoKode, qty, sebab, alasan } = body;
  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  const n = String(nama ?? '').trim();
  if (!n || n.length > 200) return fail('Nama produk tidak valid.');
  if (!kodeTokoValid(tokoKode)) return fail('Toko tidak valid.');
  const q = Number(qty);
  if (!Number.isFinite(q) || q <= 0) return fail('Jumlah harus lebih dari 0.');
  if (!SEBAB_KELUAR.includes(sebab)) return fail('Sebab harus rusak, hilang, atau lainnya.');
  return { ok: true, value: { clientId, nama: n, key: normKey(n), tokoKode, qty: q, sebab, alasan: String(alasan ?? '').trim().slice(0, 500) } };
}

// Terapkan di HP: kurangi stok toko itu.
export function applyKeluar(db, produkId, tokoKode, qty) {
  if (!TOKO_KODE.includes(tokoKode)) throw new Error('Pilih toko yang masih aktif.');
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('Jumlah harus lebih dari 0.');
  const row = ensureStok(db, produkId);
  row[tokoKode] -= qty;
  return row;
}

// ---------- Peringatan harga beli naik ----------
// Bandingkan harga di nota dengan harga beli terakhir produk itu. batasPersen 0 = mati.
// kecualiId: pembelian yang sedang diedit tidak dihitung sebagai pembanding.
// Hasil: { dari, persen } bila naik >= batasPersen, selain itu null.
export function kenaikanHarga(pembelian, produk, harga, batasPersen, kecualiId = null) {
  if (!produk || !(batasPersen > 0) || !Number.isFinite(harga) || harga <= 0) return null;
  const daftar = kecualiId == null ? pembelian : (pembelian ?? []).filter((p) => p.id !== kecualiId);
  const dari = detailProduk(daftar, produk).hargaTerakhir;
  if (!dari || dari <= 0) return null;
  const persen = ((harga - dari) / dari) * 100;
  return persen >= batasPersen ? { dari, persen: Math.round(persen * 10) / 10 } : null;
}

// ---------- Cek harga satu baris nota ----------
// Bandingkan harga di nota dengan riwayat beli produk itu. Hasil:
//   terakhir   harga beli terakhir (null bila belum pernah beli)
//   termurah   { harga, supplier, tanggal } harga terendah dalam riwayat (paling baru bila sama)
//   naik/turun { dari, persen } bila berubah >= batasPersen dari harga terakhir
//   salahBaca  { saran } bila harga 5× lebih besar / kecil dari terakhir: kemungkinan OCR salah
//              baca nol (15.000 terbaca 150.000 / 1.500). saran = harga × 10^k yang paling dekat.
// batasPersen 0 = naik/turun dimatikan (salahBaca tetap dicek). kecualiId: pembelian yang sedang diedit.
export function cekHarga(pembelian, produk, harga, { batasPersen = 10, kecualiId = null } = {}) {
  const hasil = { terakhir: null, termurah: null, naik: null, turun: null, salahBaca: null };
  if (!produk) return hasil;
  const daftar = kecualiId == null ? pembelian : (pembelian ?? []).filter((p) => p.id !== kecualiId);
  const d = detailProduk(daftar, produk);
  if (!d.riwayat.length) return hasil;
  hasil.terakhir = d.hargaTerakhir;
  for (const r of d.riwayat) {
    // riwayat terurut terbaru dulu: pakai < supaya yang paling baru menang bila harganya sama
    if (r.harga > 0 && (!hasil.termurah || r.harga < hasil.termurah.harga)) hasil.termurah = { harga: r.harga, supplier: r.supplier, tanggal: r.tanggal };
  }
  const dari = hasil.terakhir;
  if (!Number.isFinite(harga) || harga <= 0 || !(dari > 0)) return hasil;
  const rasio = harga / dari;
  if (rasio >= 5 || rasio <= 0.2) {
    let saran = null;
    for (const k of [-3, -2, -1, 1, 2, 3]) {
      const c = harga * 10 ** k;
      if (!Number.isInteger(c) || c <= 0) continue;
      const jarak = Math.abs(Math.log(c / dari));
      if (jarak <= Math.log(2) && (!saran || jarak < saran.jarak)) saran = { harga: c, jarak };
    }
    hasil.salahBaca = { saran: saran ? saran.harga : null };
    return hasil;
  }
  const persen = Math.round(((harga - dari) / dari) * 1000) / 10;
  if (batasPersen > 0 && persen >= batasPersen) hasil.naik = { dari, persen };
  if (batasPersen > 0 && persen <= -batasPersen) hasil.turun = { dari, persen: -persen };
  return hasil;
}

// Jarak edit dua teks angka (Levenshtein), untuk mengenali satu digit salah baca.
function jarakDigit(a, b) {
  const s = String(a);
  const t = String(b);
  const prev = Array.from({ length: t.length + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (s[i - 1] === t[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[t.length];
}

// ---------- Lacak selisih total nota ----------
// rows: baris editor { nama, qty, harga } (teks). selisih = total di nota − total hitungan.
// Mencari penjelasan yang paling mungkin, masing-masing dengan aksi yang bisa diterapkan:
//   { jenis: 'qty',   i, nilai, teks }  qty satu barang kurang/lebih (selisih habis dibagi harga)
//   { jenis: 'harga', i, nilai, teks }  harga satu barang salah baca satu digit
//   { jenis: 'dobel', i, teks }         satu baris terhitung dua kali (selisih = −subtotal baris itu)
//   { jenis: 'terlewat', nilai, teks }  ada barang yang belum masuk tabel senilai selisih
// Maksimal `maks` saran, yang paling meyakinkan dulu.
export function cariSelisih(rows, selisih, maks = 3) {
  if (!Number.isFinite(selisih) || Math.abs(selisih) < 1) return [];
  const out = [];
  const items = rows.map((r, i) => {
    const qty = parseAngka(r.qty, { desimal: true });
    const harga = parseAngka(r.harga);
    const ok = Number.isFinite(qty) && qty > 0 && Number.isFinite(harga) && harga > 0 && String(r.nama ?? '').trim();
    return ok ? { i, nama: String(r.nama).trim(), qty, harga } : null;
  }).filter(Boolean);
  const rp = (n) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
  // baris dobel: dua baris dengan nama, qty, dan harga sama, dan selisih = −subtotal
  for (const it of items) {
    if (Math.abs(selisih + it.qty * it.harga) < 1 && items.some((o) => o.i < it.i && normKey(o.nama) === normKey(it.nama) && o.qty === it.qty && o.harga === it.harga)) {
      out.push({ jenis: 'dobel', i: it.i, teks: `${it.nama} tercatat dua kali? Hapus baris ${it.i + 1}` });
    }
  }
  for (const it of items) {
    const d = selisih / it.harga;
    if (Number.isInteger(d) && it.qty + d > 0 && Math.abs(d) <= Math.max(3, it.qty)) {
      out.push({ jenis: 'qty', i: it.i, nilai: it.qty + d, teks: `qty ${it.nama} mungkin ${it.qty + d}, bukan ${it.qty}` });
    }
  }
  for (const it of items) {
    const h = it.harga + selisih / it.qty;
    if (Number.isInteger(h) && h > 0 && jarakDigit(h, it.harga) === 1) {
      out.push({ jenis: 'harga', i: it.i, nilai: h, teks: `harga ${it.nama} mungkin ${h.toLocaleString('id-ID')}, bukan ${it.harga.toLocaleString('id-ID')}` });
    }
  }
  // urutan: dobel, lalu qty dengan perubahan terkecil, lalu harga. "terlewat" selalu ikut di akhir bila kurang.
  const urut = (x) => ({ dobel: 0, qty: 1, harga: 2 })[x.jenis] * 1000 + (x.jenis === 'qty' ? Math.abs(x.nilai - items.find((it) => it.i === x.i).qty) : 0);
  const pilihan = out.sort((a, b) => urut(a) - urut(b)).slice(0, selisih > 0 ? maks - 1 : maks);
  if (selisih > 0) pilihan.push({ jenis: 'terlewat', nilai: selisih, teks: `atau ada barang belum masuk tabel senilai ${rp(selisih)}` });
  return pilihan;
}

// ---------- Detail produk ----------
// Riwayat beli satu produk dari daftar pembelian (terbaru dulu), harga terakhir dan rata-rata tertimbang.
export function detailProduk(pembelian, produk) {
  const riwayat = [];
  for (const p of pembelian ?? []) {
    for (const it of p.items ?? []) {
      const sama = (it.produkId != null && Number(it.produkId) === Number(produk.id)) || normKey(it.nama) === produk.key;
      if (sama) riwayat.push({ tanggal: p.tanggal, supplier: p.supplier || '', toko: p.tokoSimpan ?? p.toko, qty: Number(it.qty), harga: Number(it.harga) });
    }
  }
  riwayat.sort((a, b) => (a.tanggal < b.tanggal ? 1 : a.tanggal > b.tanggal ? -1 : 0));
  const qtyTotal = riwayat.reduce((s, r) => s + r.qty, 0);
  const nilai = riwayat.reduce((s, r) => s + r.qty * r.harga, 0);
  return {
    riwayat,
    jumlahBeli: riwayat.length,
    qtyTotal,
    hargaTerakhir: riwayat[0]?.harga ?? null,
    hargaRata: qtyTotal ? nilai / qtyTotal : null,
    hargaMin: riwayat.length ? Math.min(...riwayat.map((r) => r.harga)) : null,
    hargaMax: riwayat.length ? Math.max(...riwayat.map((r) => r.harga)) : null,
  };
}

// ---------- Peringatan saat menyimpan nota ----------
// tanggal nota mundur/masa depan, dan produk yang sudah di-opname di toko yang sama pada/sesudah tanggal nota.
// opname: [{ nama, tokoKode, waktu: 'YYYY-MM-DD HH:MM' | 'baru saja' }]
export function peringatanNota({ tanggal, toko, items }, opname, hariIni, batasHari = 7) {
  const out = [];
  if (tanggal > hariIni) out.push(`Tanggal nota ${tanggal} ada di masa depan.`);
  const selisih = Math.round((Date.parse(`${hariIni}T00:00:00Z`) - Date.parse(`${tanggal}T00:00:00Z`)) / 86400000);
  if (selisih > batasHari) out.push(`Tanggal nota ${tanggal} sudah ${selisih} hari yang lalu.`);
  const keys = new Set(items.map((it) => normKey(it.nama)));
  const kena = new Map();
  for (const o of opname ?? []) {
    const tgl = o.waktu === 'baru saja' ? hariIni : String(o.waktu ?? '').slice(0, 10);
    if (o.tokoKode === toko && keys.has(normKey(o.nama)) && tgl >= tanggal) kena.set(normKey(o.nama), { nama: o.nama, tgl });
  }
  for (const k of kena.values()) {
    out.push(`Stok ${k.nama} di Toko ${toko} sudah dihitung ulang (opname) tanggal ${k.tgl}. Barang dari nota ini mungkin sudah termasuk, sehingga stok bisa dobel.`);
  }
  return out;
}

// ---------- Batas stok minimum ----------
export function buildBatasPayload({ clientId, nama, minA, minB, min }) {
  return { type: 'batas', clientId, nama: String(nama).trim(), minA, minB, min: min ?? { A: minA ?? null, B: minB ?? null } };
}

export function validateBatasPayload(body) {
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId, nama } = body;
  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  const n = String(nama ?? '').trim();
  if (!n || n.length > 200) return fail('Nama produk tidak valid.');
  const cek = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const min = {};
  if (body.min && typeof body.min === 'object') {
    for (const [k, v] of Object.entries(body.min)) if (kodeTokoValid(k)) min[k] = cek(v);
  } else {
    if ('minA' in body) min.A = cek(body.minA);
    if ('minB' in body) min.B = cek(body.minB);
  }
  for (const m of Object.values(min)) if (m !== null && (!Number.isFinite(m) || m < 0)) return fail('Batas minimum harus 0 atau lebih (kosongkan untuk tanpa batas).');
  return { ok: true, value: { clientId, nama: n, key: normKey(n), min, minA: min.A ?? null, minB: min.B ?? null } };
}

// Barang yang stoknya sudah mencapai atau di bawah batas minimum. Urut: paling kurang dulu.
export function perluKulak(db) {
  const out = [];
  for (const p of Object.values(db.produk ?? {})) {
    if (p.aktif === false) continue;
    const b = db.batas?.[p.id];
    if (!b) continue;
    const s = db.stok?.[p.id] ?? {};
    for (const toko of TOKO_KODE) {
      const min = b[toko];
      if (min == null) continue;
      if ((s[toko] ?? 0) <= min) out.push({ produkId: p.id, nama: p.nama, toko, stok: s[toko] ?? 0, min, kurang: min - (s[toko] ?? 0) });
    }
  }
  return out.sort((a, b) => b.kurang - a.kurang || a.nama.localeCompare(b.nama));
}

// ---------- Nilai stok (aset) ----------
// cara: 'terakhir' (harga beli terakhir) atau 'rata' (rata-rata tertimbang). Stok minus tidak dihitung sebagai aset.
// hargaLokal(produk) dipakai bila server belum punya harga (mis. produk baru yang belum tersinkron).
export function nilaiStok(db, cara = 'terakhir', hargaLokal = () => null) {
  const hasil = { A: 0, B: 0, total: 0, tanpaHarga: 0, produk: [], perToko: {} };
  for (const p of Object.values(db.produk ?? {})) {
    const s = db.stok?.[p.id] ?? {};
    const qty = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Math.max(0, Number(v) || 0)]));
    const jumlah = Object.values(qty).reduce((a, b) => a + b, 0);
    if (!jumlah) continue;
    const h = db.harga?.[p.id]?.[cara] ?? hargaLokal(p);
    if (h == null) { hasil.tanpaHarga++; continue; }
    for (const [k, q] of Object.entries(qty)) hasil.perToko[k] = (hasil.perToko[k] ?? 0) + q * h;
    hasil.produk.push({ produkId: p.id, nama: p.nama, harga: h, nilaiA: (qty.A ?? 0) * h, nilaiB: (qty.B ?? 0) * h, nilai: jumlah * h });
    hasil.total += jumlah * h;
  }
  hasil.A = hasil.perToko.A ?? 0;
  hasil.B = hasil.perToko.B ?? 0;
  hasil.produk.sort((a, b) => b.nilai - a.nilai);
  return hasil;
}

// ---------- Batalkan pembelian ----------
export function buildBatalPayload({ clientId, pembelianId, alasan }) {
  return { type: 'batal', clientId, pembelianId, alasan: String(alasan ?? '').trim() };
}

export function validateBatalPayload(body) {
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId } = body;
  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  const id = Number(body.pembelianId);
  if (!Number.isInteger(id) || id <= 0) return fail('pembelianId tidak valid.');
  const alasan = String(body.alasan ?? '').trim();
  if (!alasan) return fail('Alasan pembatalan wajib diisi.');
  return { ok: true, value: { clientId, pembelianId: id, alasan: alasan.slice(0, 500) } };
}

// Di HP: kembalikan stok dan keluarkan pembelian dari riwayat.
export function applyBatal(db, rec) {
  for (const it of rec.items ?? []) {
    ensureStok(db, it.produkId);
    for (const [k, n] of Object.entries(bagiToko(it, rec.tokoSimpan))) db.stok[it.produkId][k] = (db.stok[it.produkId][k] ?? 0) - Number(n);
  }
  db.pembelian = db.pembelian.filter((p) => p !== rec);
}

// ---------- Status pembayaran nota (lunas / tempo) dan utang supplier ----------
export const STATUS_BAYAR = ['lunas', 'tempo'];

const tanggalValid = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T00:00:00Z`))
  && new Date(`${t}T00:00:00Z`).toISOString().slice(0, 10) === t;

// Tanggal YYYY-MM-DD ditambah n hari (UTC, tanpa geser zona waktu).
export function tambahHari(tanggal, n) {
  const d = new Date(`${tanggal}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Selisih hari b - a (YYYY-MM-DD).
export function selisihHari(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

// Cek status bayar + jatuh tempo. tanggalNota (opsional): jatuh tempo tidak boleh sebelum tanggal nota.
function cekBayar(bayar, jatuhTempo, tanggalNota = null) {
  if (!STATUS_BAYAR.includes(bayar)) return fail('Status pembayaran harus lunas atau tempo.');
  if (bayar === 'lunas') return { ok: true, value: { bayar, jatuhTempo: null } };
  if (!tanggalValid(jatuhTempo)) return fail('Isi tanggal jatuh tempo (YYYY-MM-DD) untuk nota tempo.');
  if (tanggalNota && jatuhTempo < tanggalNota) return fail('Jatuh tempo tidak boleh sebelum tanggal nota.');
  return { ok: true, value: { bayar, jatuhTempo } };
}

// Payload POST /api/pembelian-bayar: tandai lunas, jadikan tempo, atau ubah jatuh tempo.
export function buildBayarPayload({ clientId, pembelianId, bayar, jatuhTempo, catatan }) {
  return { type: 'bayar', clientId, pembelianId, bayar, jatuhTempo: bayar === 'tempo' ? jatuhTempo ?? null : null, catatan: String(catatan ?? '').trim() };
}

export function validateBayarPayload(body) {
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId } = body;
  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  const id = Number(body.pembelianId);
  if (!Number.isInteger(id) || id <= 0) return fail('pembelianId tidak valid.');
  const b = cekBayar(body.bayar, body.jatuhTempo);
  if (!b.ok) return b;
  return { ok: true, value: { clientId, pembelianId: id, ...b.value, catatan: String(body.catatan ?? '').trim().slice(0, 500) } };
}

// Di HP: ubah status pembayaran pembelian (di riwayat dan/atau daftar utang dari server).
export function applyBayar(db, pembelianId, { bayar, jatuhTempo }, waktu = new Date().toISOString()) {
  const rec = (db.pembelian ?? []).find((p) => p.id === pembelianId);
  if (rec) {
    rec.bayar = bayar;
    if (bayar === 'tempo') { rec.jatuhTempo = jatuhTempo; rec.lunasPada = null; } else rec.lunasPada = waktu;
  }
  db.utang = (db.utang ?? []).flatMap((u) => (u.id !== pembelianId ? [u] : bayar === 'tempo' ? [{ ...u, jatuhTempo }] : []));
  return rec ?? null;
}

// Daftar utang: nota tempo yang belum lunas, digabung dari riwayat di HP (paling baru, termasuk yang belum
// terkirim) dan daftar utang dari server (nota lama di luar 200 riwayat terakhir).
// status per nota: 'telat' (lewat jatuh tempo), 'segera' (jatuh tempo <= segeraHari lagi), 'nanti'.
export function daftarUtang(db, hariIni, segeraHari = 3) {
  const map = new Map();
  for (const u of db.utang ?? []) map.set(u.id, { ...u, lokal: false });
  for (const p of db.pembelian ?? []) {
    if (p.bayar === 'tempo') {
      map.set(p.id, { id: p.id, clientId: p.clientId ?? null, tanggal: p.tanggal, supplier: p.supplier ?? '', tokoSimpan: p.tokoSimpan, total: Number(p.total) || 0, jatuhTempo: p.jatuhTempo ?? null, lokal: Boolean(p.lokal) });
    } else map.delete(p.id);
  }
  const nota = [...map.values()].map((u) => {
    const sisaHari = u.jatuhTempo ? selisihHari(hariIni, u.jatuhTempo) : null;
    const status = sisaHari == null ? 'nanti' : sisaHari < 0 ? 'telat' : sisaHari <= segeraHari ? 'segera' : 'nanti';
    return { ...u, sisaHari, status };
  }).sort((a, b) => (a.jatuhTempo ?? '9999').localeCompare(b.jatuhTempo ?? '9999') || a.id - b.id);

  const per = new Map();
  for (const n of nota) {
    const nama = String(n.supplier ?? '').trim();
    const k = normKey(nama) || '-';
    const s = per.get(k) ?? { supplier: nama || '(tanpa nama)', total: 0, jumlah: 0, telat: 0, totalTelat: 0, terdekat: null };
    s.total += n.total;
    s.jumlah++;
    if (n.status === 'telat') { s.telat++; s.totalTelat += n.total; }
    if (n.jatuhTempo && (!s.terdekat || n.jatuhTempo < s.terdekat)) s.terdekat = n.jatuhTempo;
    per.set(k, s);
  }
  const perSupplier = [...per.values()].sort((a, b) => b.total - a.total || a.supplier.localeCompare(b.supplier));
  const jumlah = (st) => nota.filter((n) => n.status === st);
  return {
    nota,
    perSupplier,
    total: nota.reduce((s, n) => s + n.total, 0),
    telat: { jumlah: jumlah('telat').length, total: jumlah('telat').reduce((s, n) => s + n.total, 0) },
    segera: { jumlah: jumlah('segera').length, total: jumlah('segera').reduce((s, n) => s + n.total, 0) },
  };
}

// ---------- Satuan dan isi per kemasan ----------
// Stok selalu dicatat dalam satuan dasar (mis. bks). Produk boleh punya satu kemasan besar dengan isi tetap
// (1 dus = 40 bks). Di tabel nota, baris yang dibeli per kemasan bisa dikonversi: qty × isi, harga ÷ isi.

// Nama satuan: huruf kecil, spasi dirapikan, maks 20 huruf. Kosong → null.
export function rapikanSatuan(s) {
  const t = String(s ?? '').toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, 20) : null;
}

export function buildSatuanPayload({ clientId, nama, satuan, kemasan, isi }) {
  return { type: 'satuan', clientId, nama: String(nama).trim(), satuan: rapikanSatuan(satuan), kemasan: rapikanSatuan(kemasan), isi: isi == null || isi === '' ? null : Number(isi) };
}

export function validateSatuanPayload(body) {
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId } = body;
  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  const n = String(body.nama ?? '').trim();
  if (!n || n.length > 200) return fail('Nama produk tidak valid.');
  const satuan = rapikanSatuan(body.satuan);
  const kemasan = rapikanSatuan(body.kemasan);
  const isi = body.isi == null || body.isi === '' ? null : Number(body.isi);
  if (kemasan && isi == null) return fail(`Isi per ${kemasan} wajib diisi.`);
  if (isi != null && !kemasan) return fail('Nama kemasan wajib diisi bila isi diisi (mis. dus).');
  if (isi != null && (!Number.isFinite(isi) || isi <= 1 || isi > 100000)) return fail('Isi per kemasan harus lebih dari 1 (mis. 1 dus = 40).');
  if (kemasan && satuan && kemasan === satuan) return fail('Nama kemasan harus beda dengan satuan dasar.');
  return { ok: true, value: { clientId, nama: n, key: normKey(n), satuan, kemasan, isi: isi == null ? null : Math.round(isi * 1000) / 1000 } };
}

// Di HP: simpan satuan dan kemasan ke produk.
export function applySatuan(db, produkId, { satuan, kemasan, isi }) {
  const p = db.produk?.[produkId];
  if (!p) throw new Error('Produk tidak ditemukan.');
  p.satuan = rapikanSatuan(satuan);
  p.kemasan = kemasan ? rapikanSatuan(kemasan) : null;
  p.isi = kemasan && isi != null ? Number(isi) : null;
  return p;
}

const fmtQty = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000).replace('.', ','));
const ribuan = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// Stok dalam satuan dasar → teks. Contoh: 85 dengan 1 dus = 40 bks → "85 bks (2 dus + 5 bks)".
// Tanpa kemasan: "85 bks" atau "85". Stok minus atau di bawah satu kemasan tidak dipecah.
export function formatKemasan(qty, produk) {
  const q = Number(qty) || 0;
  const sat = produk?.satuan ? ` ${produk.satuan}` : '';
  const dasar = `${q < 0 ? '-' : ''}${ribuan(fmtQty(Math.abs(q)))}${sat}`;
  const isi = Number(produk?.isi);
  if (!produk?.kemasan || !(isi > 1) || q < isi) return dasar;
  const utuh = Math.floor(q / isi + 1e-9);
  const sisa = Math.round((q - utuh * isi) * 1000) / 1000;
  return `${dasar} (${ribuan(utuh)} ${produk.kemasan}${sisa > 0 ? ` + ${fmtQty(sisa)}${sat}` : ''})`;
}

// Teks nota menyebut kemasan produk? ("2 DUS x 95.000", "INDOMIE KRT"). Dipakai untuk menyarankan konversi.
export function kemasanDiTeks(teks, kemasan) {
  const k = rapikanSatuan(kemasan);
  if (!k) return false;
  const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z])${esc}\\.?([^a-z]|$)`, 'i').test(String(teks ?? ''));
}

// Baris nota (teks input) dibeli per kemasan → satuan dasar: qty × isi, harga ÷ isi (dibulatkan ke rupiah),
// pembagian toko ikut dikali. pas = false bila harga tidak habis dibagi (subtotal bergeser sedikit).
// Mengembalikan null bila qty/harga belum valid.
export function konversiKemasan(row, isi) {
  const n = Number(isi);
  const qty = parseAngka(row?.qty, { desimal: true });
  const harga = parseAngka(row?.harga);
  if (!(n > 1) || !(qty > 0) || !Number.isFinite(harga)) return null;
  const qtyBaru = Math.round(qty * n * 1000) / 1000;
  const hargaBaru = Math.round(harga / n);
  const hasil = { qty: fmtQty(qtyBaru), harga: String(hargaBaru), pas: hargaBaru * n === harga, selisih: Math.round(qtyBaru * hargaBaru - qty * harga) };
  if (row.alokasi) {
    hasil.alokasi = Object.fromEntries(Object.entries(row.alokasi).map(([k, v]) => {
      const a = parseAngka(v, { desimal: true });
      return [k, Number.isFinite(a) ? fmtQty(Math.round(a * n * 1000) / 1000) : v];
    }));
  }
  return hasil;
}
