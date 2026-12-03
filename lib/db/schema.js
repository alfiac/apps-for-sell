// Skema SQLite (v1). Disimpan sebagai modul JS supaya ikut ter-bundle oleh Next.js
// (file .sql terpisah tidak ikut disalin ke folder build).
export const SCHEMA = String.raw`
-- Kulak Stok — skema SQLite (v1)
-- Semua uang disimpan sebagai INTEGER rupiah (tanpa desimal).
-- qty REAL supaya bisa 1.5 (kg, liter).
-- Skema ini sengaja memakai SQL standar supaya mudah dipindah ke PostgreSQL/MySQL nanti.

PRAGMA foreign_keys = ON;

-- Toko milik sendiri (tempat stok disimpan). Diisi awal: A dan B.
CREATE TABLE IF NOT EXISTS toko (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  kode        TEXT    NOT NULL UNIQUE,            -- 'A', 'B', ...
  nama        TEXT    NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Toko grosir tempat kulak (penjual).
CREATE TABLE IF NOT EXISTS supplier (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nama        TEXT    NOT NULL,
  nama_key    TEXT    NOT NULL UNIQUE,            -- lowercase + spasi dirapikan
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Master produk. Dicocokkan lewat nama_key.
CREATE TABLE IF NOT EXISTS produk (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nama        TEXT    NOT NULL,
  nama_key    TEXT    NOT NULL UNIQUE,
  satuan      TEXT,                               -- pcs, kg, dus (opsional)
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Hasil scan nota (jejak OCR/AI). Satu nota bisa jadi satu pembelian.
CREATE TABLE IF NOT EXISTS nota_scan (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  ocr_engine      TEXT,                           -- 'tesseract.js@5' / 'manual'
  ocr_confidence  REAL,                           -- 0..100 dari mesin OCR
  ocr_text        TEXT,                           -- teks mentah hasil OCR
  koreksi_text    TEXT,                           -- teks setelah dikoreksi user
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Header pembelian (satu transaksi kulak).
CREATE TABLE IF NOT EXISTS pembelian (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal      TEXT    NOT NULL,                  -- YYYY-MM-DD
  supplier_id  INTEGER REFERENCES supplier(id) ON DELETE SET NULL,
  toko_id      INTEGER NOT NULL REFERENCES toko(id) ON DELETE RESTRICT,
  nota_id      INTEGER REFERENCES nota_scan(id) ON DELETE SET NULL,
  total        INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
  catatan      TEXT,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Detail item per pembelian.
CREATE TABLE IF NOT EXISTS pembelian_item (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  pembelian_id  INTEGER NOT NULL REFERENCES pembelian(id) ON DELETE CASCADE,
  produk_id     INTEGER NOT NULL REFERENCES produk(id) ON DELETE RESTRICT,
  nama_di_nota  TEXT    NOT NULL,                 -- teks asli baris nota
  qty           REAL    NOT NULL CHECK (qty > 0),
  harga_satuan  INTEGER NOT NULL CHECK (harga_satuan >= 0),
  subtotal      INTEGER NOT NULL CHECK (subtotal >= 0)
);

-- Stok saat ini per produk per toko (tabel ringkasan / cache).
CREATE TABLE IF NOT EXISTS stok (
  produk_id   INTEGER NOT NULL REFERENCES produk(id) ON DELETE CASCADE,
  toko_id     INTEGER NOT NULL REFERENCES toko(id)   ON DELETE CASCADE,
  qty         REAL    NOT NULL DEFAULT 0,
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (produk_id, toko_id)
);

-- Buku besar perubahan stok. stok.qty = SUM(delta) per produk+toko.
-- Dengan ini edit/hapus pembelian dan penjualan nanti bisa ditelusuri.
CREATE TABLE IF NOT EXISTS stok_mutasi (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  produk_id   INTEGER NOT NULL REFERENCES produk(id) ON DELETE CASCADE,
  toko_id     INTEGER NOT NULL REFERENCES toko(id)   ON DELETE CASCADE,
  delta       REAL    NOT NULL,                   -- + masuk, - keluar
  sumber      TEXT    NOT NULL,                   -- 'pembelian' | 'penyesuaian' | 'penjualan'
  ref_id      INTEGER,                            -- id pembelian_item / dokumen lain
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_pembelian_tanggal   ON pembelian(tanggal);
CREATE INDEX IF NOT EXISTS idx_pembelian_toko      ON pembelian(toko_id);
CREATE INDEX IF NOT EXISTS idx_item_pembelian      ON pembelian_item(pembelian_id);
CREATE INDEX IF NOT EXISTS idx_item_produk         ON pembelian_item(produk_id);
CREATE INDEX IF NOT EXISTS idx_mutasi_produk_toko  ON stok_mutasi(produk_id, toko_id);

-- Aturan bisnis "setiap produk selalu punya nilai stok di semua toko (minimal 0)"
-- dijaga oleh database, bukan hanya oleh kode aplikasi:
CREATE TRIGGER IF NOT EXISTS trg_produk_stok_awal
AFTER INSERT ON produk
BEGIN
  INSERT OR IGNORE INTO stok (produk_id, toko_id, qty)
  SELECT NEW.id, t.id, 0 FROM toko t;
END;

CREATE TRIGGER IF NOT EXISTS trg_toko_stok_awal
AFTER INSERT ON toko
BEGIN
  INSERT OR IGNORE INTO stok (produk_id, toko_id, qty)
  SELECT p.id, NEW.id, 0 FROM produk p;
END;

-- Setiap mutasi otomatis memperbarui stok ringkasan.
CREATE TRIGGER IF NOT EXISTS trg_mutasi_update_stok
AFTER INSERT ON stok_mutasi
BEGIN
  INSERT INTO stok (produk_id, toko_id, qty) VALUES (NEW.produk_id, NEW.toko_id, NEW.delta)
  ON CONFLICT (produk_id, toko_id)
  DO UPDATE SET qty = qty + NEW.delta, updated_at = datetime('now');
END;

-- Data awal toko.
INSERT OR IGNORE INTO toko (kode, nama) VALUES ('A', 'Toko A'), ('B', 'Toko B');
`;
