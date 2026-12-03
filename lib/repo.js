// Lapisan akses data (repository). Semua query SQL ada di sini,
// supaya UI dan API tidak tahu detail tabel.
import { normKey } from './parser.js';
import { tx } from './db/index.js';

export function listToko(db) {
  return db.prepare('SELECT id, kode, nama FROM toko ORDER BY kode').all();
}

function findOrCreateSupplier(db, nama) {
  const key = normKey(nama);
  if (!key) return null;
  const row = db.prepare('SELECT id FROM supplier WHERE nama_key = ?').get(key);
  if (row) return row.id;
  return Number(db.prepare('INSERT INTO supplier (nama, nama_key) VALUES (?, ?)').run(String(nama).trim(), key).lastInsertRowid);
}

function findOrCreateProduk(db, nama) {
  const key = normKey(nama);
  const row = db.prepare('SELECT id, nama FROM produk WHERE nama_key = ?').get(key);
  if (row) return { id: row.id, nama: row.nama, baru: false };
  // Trigger trg_produk_stok_awal otomatis membuat baris stok 0 untuk semua toko.
  const id = Number(db.prepare('INSERT INTO produk (nama, nama_key) VALUES (?, ?)').run(String(nama).trim(), key).lastInsertRowid);
  return { id, nama: String(nama).trim(), baru: true };
}

// Cek nama-nama item: mana yang sudah ada di master produk.
export function cekProduk(db, namaList) {
  const stmt = db.prepare('SELECT id, nama FROM produk WHERE nama_key = ?');
  return namaList.map((nama) => {
    const row = stmt.get(normKey(nama));
    return { nama, produkId: row?.id ?? null, namaMaster: row?.nama ?? null };
  });
}

// Simpan satu pembelian lengkap dalam SATU transaksi:
// nota_scan -> supplier -> pembelian -> pembelian_item -> stok_mutasi (-> stok via trigger).
// Gagal di tengah = tidak ada yang tersimpan.
export function simpanPembelian(db, { tanggal, supplier, tokoKode, items, nota }) {
  const toko = db.prepare('SELECT id, kode FROM toko WHERE kode = ?').get(String(tokoKode ?? ''));
  if (!toko) throw new Error('Pilih toko yang valid (A atau B).');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Tidak ada item untuk disimpan.');

  const bad = items.find((it) => it.error || !it.nama || !(it.qty > 0) || !(Number.isInteger(it.harga) && it.harga >= 0));
  if (bad) throw new Error(`Ada baris tidak valid: "${bad.raw ?? bad.nama}" — ${bad.error ?? 'periksa data'}`);

  const tgl = /^\d{4}-\d{2}-\d{2}$/.test(tanggal ?? '') ? tanggal : new Date().toISOString().slice(0, 10);

  return tx(db, () => {
    const notaId = nota
      ? Number(db.prepare(
        'INSERT INTO nota_scan (ocr_engine, ocr_confidence, ocr_text, koreksi_text) VALUES (?, ?, ?, ?)',
      ).run(nota.engine ?? null, nota.confidence ?? null, nota.ocrText ?? null, nota.koreksiText ?? null).lastInsertRowid)
      : null;

    const supplierId = findOrCreateSupplier(db, supplier);

    const pembelianId = Number(db.prepare(
      'INSERT INTO pembelian (tanggal, supplier_id, toko_id, nota_id, total) VALUES (?, ?, ?, ?, 0)',
    ).run(tgl, supplierId, toko.id, notaId).lastInsertRowid);

    const insItem = db.prepare(
      'INSERT INTO pembelian_item (pembelian_id, produk_id, nama_di_nota, qty, harga_satuan, subtotal) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const insMutasi = db.prepare(
      "INSERT INTO stok_mutasi (produk_id, toko_id, delta, sumber, ref_id) VALUES (?, ?, ?, 'pembelian', ?)",
    );

    let total = 0;
    let produkBaru = 0;
    for (const it of items) {
      const p = findOrCreateProduk(db, it.nama);
      if (p.baru) produkBaru++;
      const subtotal = Math.round(it.qty * it.harga);
      const itemId = Number(insItem.run(pembelianId, p.id, it.raw ?? it.nama, it.qty, it.harga, subtotal).lastInsertRowid);
      insMutasi.run(p.id, toko.id, it.qty, itemId); // trigger menambah stok
      total += subtotal;
    }

    db.prepare('UPDATE pembelian SET total = ? WHERE id = ?').run(total, pembelianId);
    return { id: pembelianId, tanggal: tgl, tokoKode: toko.kode, total, jumlahItem: items.length, produkBaru };
  });
}

// Stok semua produk, satu kolom per toko (pivot).
export function listStok(db) {
  const toko = listToko(db);
  const rows = db.prepare(`
    SELECT p.id AS produk_id, p.nama, t.kode, s.qty
    FROM produk p
    JOIN stok s ON s.produk_id = p.id
    JOIN toko t ON t.id = s.toko_id
    ORDER BY p.nama COLLATE NOCASE, t.kode
  `).all();
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.produk_id)) map.set(r.produk_id, { produkId: r.produk_id, nama: r.nama, stok: {} });
    map.get(r.produk_id).stok[r.kode] = r.qty;
  }
  return { toko, produk: [...map.values()] };
}

export function listPembelian(db, { limit = 50 } = {}) {
  return db.prepare(`
    SELECT b.id, b.tanggal, b.total, t.kode AS toko, s.nama AS supplier,
           (SELECT COUNT(*) FROM pembelian_item i WHERE i.pembelian_id = b.id) AS jumlah_item
    FROM pembelian b
    JOIN toko t ON t.id = b.toko_id
    LEFT JOIN supplier s ON s.id = b.supplier_id
    ORDER BY b.tanggal DESC, b.id DESC
    LIMIT ?
  `).all(limit);
}
