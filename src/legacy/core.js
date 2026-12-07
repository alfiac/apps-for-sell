// Logika inti (tanpa DOM) — mudah diuji dengan `node --test`.

export const TOKO_KODE = ['A', 'B'];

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
// koreksi: angka bacaan OCR yang dibetulkan pengguna (dipelajari per supplier); hanya dikirim bila ada.
export function buildPayload({ clientId, tanggal, supplier, tokoSimpan, items, rawText, fotoId, fotoIds, totalNota, ocr, ocrGt, koreksi }) {
  return {
    ...(koreksi?.length ? { koreksi: koreksi.map(({ jenis, dari, ke }) => ({ jenis, dari, ke })) } : {}),
    type: 'pembelian',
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
    items: items.map((it) => ({ nama: String(it.nama).trim(), teks: String(it.teks ?? it.nama).trim(), qty: it.qty, harga: it.harga })),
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
    items: items.map((it) => ({ nama: String(it.nama).trim(), teks: String(it.teks ?? it.nama).trim(), qty: it.qty, harga: it.harga })),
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
    const teks = String(it?.teks ?? '').trim().slice(0, 200) || nama;
    clean.push({ nama, key: normKey(nama), qty, harga, teks, teksKey: normKey(teks) });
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
  v.value.koreksi = bersihkanKoreksi(body.koreksi);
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
    db.produk[id] = { id, nama: p.nama, key: normKey(p.nama), aktif: p.aktif !== false };
    db.stok[id] = { A: Number(p.stok_a ?? 0), B: Number(p.stok_b ?? 0) };
    const angka = (v) => (v == null ? null : Number(v));
    db.batas[id] = { A: angka(p.min_a), B: angka(p.min_b) };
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
      items: (r.items ?? []).map((it) => ({
        produkId: Number(it.produk_id), nama: it.nama, teks: it.teks_nota ?? it.nama, qty: Number(it.qty), harga: Number(it.harga),
      })),
    });
    maxId = Math.max(maxId, id);
  }
  db.pembelian.sort((a, b) => (a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : a.id - b.id));
  db.opname = (state.opname ?? []).map((o) => ({
    nama: o.nama, tokoKode: o.toko_kode, sebelum: Number(o.qty_sebelum), sesudah: Number(o.qty_sesudah),
    alasan: o.alasan, waktu: o.dibuat_pada,
  }));
  db.supplier = state.supplier ?? [];
  db.alias = Object.fromEntries((state.alias ?? []).map((a) => [a.alias_key, a.nama]));
  db.koreksi = kelompokKoreksi(state.koreksi);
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
// opsi.conf: keyakinan OCR (0-100) per baris teks, sejajar dengan lines. Setiap baris tabel lalu membawa
// conf = keyakinan terendah dari baris teks pembentuknya (nama, qty/harga, diskon). Lihat barisRagu().
export function rowsFromLinesDetail(lines, alias = {}, opsi = {}) {
  const rows = [];
  const status = new Array(lines.length).fill(null);
  const list = lines.map((l) => String(l ?? ''));
  const bulat = (n) => Number.isFinite(n) && n > 0 && Math.abs(n - Math.round(n)) < 1e-9;
  let barisTerakhir = -1; // indeks baris teks terakhir yang menjadi barang (untuk menempelkan diskon)
  // keyakinan terendah dari baris teks idx..., ditempel ke baris tabel terakhir
  const tempelConf = (...idx) => {
    const row = rows.at(-1);
    if (!row || !Array.isArray(opsi.conf)) return;
    const nilai = idx.map((k) => opsi.conf[k]).filter((n) => typeof n === 'number' && Number.isFinite(n));
    if (row.conf != null) nilai.push(row.conf);
    if (nilai.length) row.conf = Math.round(Math.min(...nilai));
  };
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
        tempelConf(i);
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
        tempelConf(i, j);
        i = j;
        barisTerakhir = j;
        continue;
      }
    }
    // qty dan harga terbaca tetapi subtotal di nota tidak cocok: tampilkan sebagai peringatan
    if (p.error && p.qty != null && p.harga != null) {
      push(p.nama, p.qty, p.harga, `qty × harga ≠ subtotal di nota (${p.subtotal})`, p.subtotal);
      tempelConf(i);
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
        tempelConf(i);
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
              tempelConf(i);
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
    if (rows.length > sebelum) { tempelConf(i); barisTerakhir = i; }
  }
  return { rows, status };
}

// ---------- Keyakinan OCR per baris tabel ----------
/** Batas keyakinan OCR (0-100) per baris tabel nota. Di bawah ini baris ditandai "perlu dicek". */
export const BATAS_CONF_BARIS = 80;

// Baris tabel yang perlu dicek karena OCR kurang yakin. Baris tanpa conf (diketik manual, edit pembelian,
// atau sudah ditandai benar / diubah oleh pengguna) tidak ditandai.
export function barisRagu(row, batas = BATAS_CONF_BARIS) {
  const c = row?.conf;
  return typeof c === 'number' && Number.isFinite(c) && c < batas;
}

// Indeks baris tabel yang perlu dicek, urut dari keyakinan terendah (dicek lebih dulu).
export function daftarRagu(rows, batas = BATAS_CONF_BARIS) {
  return rows
    .map((r, i) => ({ i, c: r?.conf }))
    .filter(({ i }) => barisRagu(rows[i], batas))
    .sort((a, b) => a.c - b.c || a.i - b.i)
    .map(({ i }) => i);
}

// Keyakinan per baris teks yang dipakai membangun tabel. Baris yang teksnya sudah dibetulkan pengguna
// (beda dengan OCR asli) dianggap yakin (100), karena manusia sudah melihatnya. refs = baris OCR pembentuknya.
export function confBarisPakai(refs) {
  let min = null;
  for (const r of refs ?? []) {
    const c = r.teks !== r.asli ? 100 : r.conf;
    if (typeof c !== 'number' || !Number.isFinite(c)) continue;
    min = min == null ? c : Math.min(min, c);
  }
  return min;
}

// ---------- Koreksi angka per supplier ----------
// Tiap grosir punya printer / huruf sendiri, jadi salah baca OCR-nya berulang (mis. 17.500 selalu terbaca 11.500).
// Saat nota baru disimpan, angka hasil bacaan (row.asli) dibandingkan dengan angka akhir. Pasangan yang mirip
// salah baca disimpan per supplier dan ditawarkan lagi di nota berikutnya dari supplier yang sama.
export const JENIS_KOREKSI = ['qty', 'harga'];
const MAKS_KOREKSI_NOTA = 50;
const MAKS_KOREKSI_SUPPLIER = 200;

function jarakEdit(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// Dua angka yang beda sedikit digitnya (ganti 1-2 digit, atau satu digit hilang/lebih: 1.750 ↔ 17.500).
// Perubahan besar (harga diganti total) bukan salah baca dan tidak dipelajari.
export function angkaMiripSalahBaca(dari, ke) {
  if (!Number.isFinite(dari) || !Number.isFinite(ke) || dari <= 0 || ke <= 0 || dari === ke) return false;
  const a = String(dari);
  const b = String(ke);
  if (Math.abs(a.length - b.length) > 1) return false;
  return jarakEdit(a, b) <= Math.min(2, Math.max(1, Math.floor(Math.max(a.length, b.length) / 2)));
}

// Koreksi yang dilakukan pengguna di tabel nota: angka bacaan (row.asli) → angka akhir.
// Harga baris berdiskon tidak dipelajari (harga bersih memang beda dari yang tercetak).
export function koreksiDariRows(rows, maks = MAKS_KOREKSI_NOTA) {
  const out = [];
  const sudah = new Set();
  for (const r of rows ?? []) {
    if (!r?.asli) continue;
    for (const jenis of JENIS_KOREKSI) {
      if (jenis === 'harga' && r.diskon) continue;
      const desimal = jenis === 'qty';
      const dari = parseAngka(r.asli[jenis], { desimal });
      const ke = parseAngka(r[jenis], { desimal });
      if (!angkaMiripSalahBaca(dari, ke)) continue;
      const k = `${jenis}|${dari}|${ke}`;
      if (sudah.has(k)) continue;
      sudah.add(k);
      out.push({ jenis, dari, ke });
      if (out.length >= maks) return out;
    }
  }
  return out;
}

// Saran untuk satu baris dari daftar koreksi supplier. Hanya untuk angka yang belum diubah pengguna
// (masih sama dengan bacaan OCR), dan dilewati bila kebalikannya lebih sering terjadi.
export function saranKoreksi(row, daftar) {
  if (!row?.asli || !daftar?.length) return [];
  const out = [];
  for (const jenis of JENIS_KOREKSI) {
    const desimal = jenis === 'qty';
    const nilai = parseAngka(row[jenis], { desimal });
    if (!Number.isFinite(nilai) || nilai !== parseAngka(row.asli[jenis], { desimal })) continue;
    if (jenis === 'harga' && row.diskon) continue;
    let best = null;
    for (const k of daftar) if (k.jenis === jenis && k.dari === nilai && (!best || k.jumlah > best.jumlah)) best = k;
    if (!best) continue;
    const balik = daftar.find((k) => k.jenis === jenis && k.dari === best.ke && k.ke === nilai);
    if (balik && balik.jumlah >= best.jumlah) continue;
    out.push({ jenis, dari: nilai, ke: best.ke, jumlah: best.jumlah });
  }
  return out;
}

// Catat koreksi ke peta lokal { [supplierKey]: [{ jenis, dari, ke, jumlah }] } (di HP, sebelum sinkron).
export function pelajariKoreksi(peta, supplierKey, koreksi) {
  if (!supplierKey || !koreksi?.length) return peta;
  const daftar = [...(peta[supplierKey] ?? [])];
  for (const k of koreksi) {
    const i = daftar.findIndex((x) => x.jenis === k.jenis && x.dari === k.dari && x.ke === k.ke);
    if (i >= 0) daftar[i] = { ...daftar[i], jumlah: daftar[i].jumlah + 1 };
    else daftar.push({ jenis: k.jenis, dari: k.dari, ke: k.ke, jumlah: 1 });
  }
  daftar.sort((a, b) => b.jumlah - a.jumlah);
  peta[supplierKey] = daftar.slice(0, MAKS_KOREKSI_SUPPLIER);
  return peta;
}

// Baris koreksi_angka dari server → peta per supplier.
export function kelompokKoreksi(rows) {
  const peta = {};
  for (const r of rows ?? []) {
    const k = { jenis: r.jenis, dari: Number(r.dari), ke: Number(r.ke), jumlah: Number(r.jumlah ?? 1) };
    if (!JENIS_KOREKSI.includes(k.jenis) || !r.supplier_key) continue;
    (peta[r.supplier_key] ??= []).push(k);
  }
  for (const d of Object.values(peta)) d.sort((a, b) => b.jumlah - a.jumlah);
  return peta;
}

// Bersihkan daftar koreksi dari payload. Isi yang rusak dibuang (pembelian tetap tersimpan).
export function bersihkanKoreksi(koreksi) {
  if (!Array.isArray(koreksi)) return [];
  const out = [];
  for (const k of koreksi.slice(0, MAKS_KOREKSI_NOTA)) {
    const dari = Number(k?.dari);
    const ke = Number(k?.ke);
    if (!JENIS_KOREKSI.includes(k?.jenis) || !(dari > 0) || !(ke > 0) || dari === ke || dari >= 1e11 || ke >= 1e11) continue;
    out.push({ jenis: k.jenis, dari, ke });
  }
  return out;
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
    if (p.toko in perToko) perToko[p.toko] += p.total;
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
  if (!TOKO_KODE.includes(dari) || !TOKO_KODE.includes(ke) || dari === ke) return fail('Pilih toko asal dan tujuan yang berbeda.');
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
    if (TOKO_KODE.includes(m.toko)) saldo[m.toko] += d;
    return { ...m, delta: d, saldoA: saldo.A, saldoB: saldo.B, saldo: saldo.A + saldo.B };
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
  if (!TOKO_KODE.includes(tokoKode)) return fail('Toko harus A atau B.');
  const q = Number(qty);
  if (!Number.isFinite(q) || q <= 0) return fail('Jumlah harus lebih dari 0.');
  if (!SEBAB_KELUAR.includes(sebab)) return fail('Sebab harus rusak, hilang, atau lainnya.');
  return { ok: true, value: { clientId, nama: n, key: normKey(n), tokoKode, qty: q, sebab, alasan: String(alasan ?? '').trim().slice(0, 500) } };
}

// Terapkan di HP: kurangi stok toko itu.
export function applyKeluar(db, produkId, tokoKode, qty) {
  if (!TOKO_KODE.includes(tokoKode)) throw new Error('Toko harus A atau B.');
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

// Seri grafik riwayat harga satu produk. riwayat: hasil detailProduk (urutan bebas).
// Pembelian di tanggal yang sama digabung (harga rata-rata tertimbang qty), urut lama → baru,
// hanya `maks` titik terakhir. berubah = persen terhadap titik sebelumnya (null untuk titik pertama).
export function seriHarga(riwayat, opsi = {}) {
  const maks = opsi.maks ?? 30;
  const perTanggal = new Map();
  for (const r of riwayat ?? []) {
    const harga = Number(r.harga);
    if (!Number.isFinite(harga) || harga <= 0) continue;
    const tgl = String(r.tanggal ?? '').slice(0, 10);
    if (!tgl) continue;
    const qty = Number(r.qty) > 0 ? Number(r.qty) : 0;
    const g = perTanggal.get(tgl) ?? { tanggal: tgl, nilai: 0, qty: 0, jumlah: 0, total: 0, supplier: [] };
    g.nilai += harga * qty; g.qty += qty; g.jumlah += 1; g.total += harga;
    if (r.supplier && !g.supplier.includes(r.supplier)) g.supplier.push(r.supplier);
    perTanggal.set(tgl, g);
  }
  const semua = [...perTanggal.values()].sort((a, b) => (a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : 0));
  const pilih = semua.slice(-maks);
  const titik = [];
  for (const g of pilih) {
    const harga = Math.round(g.qty ? g.nilai / g.qty : g.total / g.jumlah);
    const sebelum = titik[titik.length - 1];
    titik.push({
      tanggal: g.tanggal, harga, qty: g.qty, supplier: g.supplier.join(', '), jumlahBeli: g.jumlah,
      berubah: sebelum ? Math.round(((harga - sebelum.harga) / sebelum.harga) * 1000) / 10 : null,
    });
  }
  if (!titik.length) return { titik, terpotong: 0, awal: null, akhir: null, min: null, max: null, persen: null, lonjakan: null };
  const awal = titik[0].harga;
  const akhir = titik[titik.length - 1].harga;
  let lonjakan = null;
  for (const t of titik) if (t.berubah != null && t.berubah !== 0 && (!lonjakan || Math.abs(t.berubah) > Math.abs(lonjakan.berubah))) lonjakan = t;
  return {
    titik,
    terpotong: semua.length - pilih.length,
    awal, akhir,
    min: Math.min(...titik.map((t) => t.harga)),
    max: Math.max(...titik.map((t) => t.harga)),
    persen: titik.length > 1 ? Math.round(((akhir - awal) / awal) * 1000) / 10 : null,
    lonjakan,
  };
}

// Posisi titik grafik garis di kotak lebar × tinggi (y = 0 di atas). Harga yang semuanya sama
// digambar di tengah; satu titik di tengah kotak. d = jalur SVG "M x y L x y ...".
export function jalurGrafik(titik, { lebar, tinggi, pad = 8 }) {
  const n = titik?.length ?? 0;
  if (!n) return { pos: [], d: '' };
  const harga = titik.map((t) => Number(t.harga));
  const min = Math.min(...harga);
  const max = Math.max(...harga);
  const w = lebar - pad * 2;
  const h = tinggi - pad * 2;
  const bulat = (v) => Math.round(v * 10) / 10;
  const pos = harga.map((v, i) => ({
    x: bulat(n === 1 ? lebar / 2 : pad + (w * i) / (n - 1)),
    y: bulat(max === min ? tinggi / 2 : pad + h - ((v - min) / (max - min)) * h),
  }));
  return { pos, d: pos.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ') };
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
export function buildBatasPayload({ clientId, nama, minA, minB }) {
  return { type: 'batas', clientId, nama: String(nama).trim(), minA, minB };
}

export function validateBatasPayload(body) {
  if (!body || typeof body !== 'object') return fail('Body harus JSON.');
  const { clientId, nama } = body;
  if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 100) return fail('clientId tidak valid.');
  const n = String(nama ?? '').trim();
  if (!n || n.length > 200) return fail('Nama produk tidak valid.');
  const cek = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const minA = cek(body.minA);
  const minB = cek(body.minB);
  for (const m of [minA, minB]) if (m !== null && (!Number.isFinite(m) || m < 0)) return fail('Batas minimum harus 0 atau lebih (kosongkan untuk tanpa batas).');
  return { ok: true, value: { clientId, nama: n, key: normKey(n), minA, minB } };
}

// Barang yang stoknya sudah mencapai atau di bawah batas minimum. Urut: paling kurang dulu.
export function perluKulak(db) {
  const out = [];
  for (const p of Object.values(db.produk ?? {})) {
    if (p.aktif === false) continue;
    const b = db.batas?.[p.id];
    if (!b) continue;
    const s = db.stok?.[p.id] ?? { A: 0, B: 0 };
    for (const toko of TOKO_KODE) {
      const min = b[toko];
      if (min == null) continue;
      if (s[toko] <= min) out.push({ produkId: p.id, nama: p.nama, toko, stok: s[toko], min, kurang: min - s[toko] });
    }
  }
  return out.sort((a, b) => b.kurang - a.kurang || a.nama.localeCompare(b.nama));
}

// ---------- Nilai stok (aset) ----------
// cara: 'terakhir' (harga beli terakhir) atau 'rata' (rata-rata tertimbang). Stok minus tidak dihitung sebagai aset.
// hargaLokal(produk) dipakai bila server belum punya harga (mis. produk baru yang belum tersinkron).
export function nilaiStok(db, cara = 'terakhir', hargaLokal = () => null) {
  const hasil = { A: 0, B: 0, total: 0, tanpaHarga: 0, produk: [] };
  for (const p of Object.values(db.produk ?? {})) {
    const s = db.stok?.[p.id] ?? { A: 0, B: 0 };
    const qa = Math.max(0, s.A);
    const qb = Math.max(0, s.B);
    if (!qa && !qb) continue;
    const h = db.harga?.[p.id]?.[cara] ?? hargaLokal(p);
    if (h == null) { hasil.tanpaHarga++; continue; }
    const na = qa * h;
    const nb = qb * h;
    hasil.A += na;
    hasil.B += nb;
    hasil.produk.push({ produkId: p.id, nama: p.nama, harga: h, nilaiA: na, nilaiB: nb, nilai: na + nb });
  }
  hasil.total = hasil.A + hasil.B;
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
    db.stok[it.produkId][rec.tokoSimpan] -= Number(it.qty);
  }
  db.pembelian = db.pembelian.filter((p) => p !== rec);
}
