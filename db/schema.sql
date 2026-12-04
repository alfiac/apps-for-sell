-- Skema Postgres untuk Kulak Stok (Neon).
-- Aman dijalankan berulang (IF NOT EXISTS / ON CONFLICT).

CREATE TABLE IF NOT EXISTS toko (
  kode        text PRIMARY KEY CHECK (kode IN ('A', 'B')),
  nama        text NOT NULL
);

INSERT INTO toko (kode, nama) VALUES ('A', 'Toko A'), ('B', 'Toko B')
ON CONFLICT (kode) DO NOTHING;

CREATE TABLE IF NOT EXISTS produk (
  id          bigserial PRIMARY KEY,
  nama        text NOT NULL,
  key         text NOT NULL UNIQUE,          -- nama huruf kecil, spasi dirapikan
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

-- Stok saat ini per produk per toko. Setiap produk selalu punya baris untuk toko A dan B.
CREATE TABLE IF NOT EXISTS stok (
  produk_id   bigint NOT NULL REFERENCES produk(id) ON DELETE CASCADE,
  toko_kode   text   NOT NULL REFERENCES toko(kode),
  qty         numeric(14,3) NOT NULL DEFAULT 0,
  diubah_pada timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (produk_id, toko_kode)
);

CREATE TABLE IF NOT EXISTS pembelian (
  id          bigserial PRIMARY KEY,
  client_id   text NOT NULL UNIQUE,          -- id dari perangkat, mencegah data dobel saat sinkron ulang
  tanggal     date NOT NULL,
  supplier    text NOT NULL DEFAULT '',      -- toko yang menjual
  toko_kode   text NOT NULL REFERENCES toko(kode),
  total       numeric(14,2) NOT NULL,
  foto_url    text,                          -- foto nota (Vercel Blob)
  raw_text    text,                          -- teks hasil koreksi
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pembelian_item (
  id           bigserial PRIMARY KEY,
  pembelian_id bigint NOT NULL REFERENCES pembelian(id) ON DELETE CASCADE,
  produk_id    bigint NOT NULL REFERENCES produk(id),
  nama         text NOT NULL,               -- nama seperti tertulis di nota
  qty          numeric(14,3) NOT NULL CHECK (qty > 0),
  harga        numeric(14,2) NOT NULL CHECK (harga >= 0)
);

CREATE INDEX IF NOT EXISTS pembelian_tanggal_idx ON pembelian (tanggal DESC);
CREATE INDEX IF NOT EXISTS pembelian_item_pembelian_idx ON pembelian_item (pembelian_id);

-- ---------- v0.3: total nota, revisi pembelian, stock opname ----------
ALTER TABLE pembelian ADD COLUMN IF NOT EXISTS total_nota  numeric(14,2);   -- total tertulis di nota (opsional)
ALTER TABLE pembelian ADD COLUMN IF NOT EXISTS diubah_pada timestamptz;

-- Jejak setiap edit pembelian setelah tersimpan: isi sebelum dan sesudah.
CREATE TABLE IF NOT EXISTS pembelian_revisi (
  id           bigserial PRIMARY KEY,
  client_id    text NOT NULL UNIQUE,
  pembelian_id bigint NOT NULL REFERENCES pembelian(id) ON DELETE CASCADE,
  alasan       text NOT NULL,
  sebelum      jsonb NOT NULL,
  sesudah      jsonb NOT NULL,
  dibuat_pada  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pembelian_revisi_pembelian_idx ON pembelian_revisi (pembelian_id);

-- Penyesuaian stok manual (hitung fisik, barang rusak/hilang).
CREATE TABLE IF NOT EXISTS stok_opname (
  id           bigserial PRIMARY KEY,
  client_id    text NOT NULL UNIQUE,
  produk_id    bigint NOT NULL REFERENCES produk(id) ON DELETE CASCADE,
  toko_kode    text NOT NULL REFERENCES toko(kode),
  qty_sebelum  numeric(14,3) NOT NULL,
  qty_sesudah  numeric(14,3) NOT NULL,
  alasan       text NOT NULL,
  dibuat_pada  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stok_opname_waktu_idx ON stok_opname (dibuat_pada DESC);
