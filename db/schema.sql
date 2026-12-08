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

-- ---------- v0.4: dataset OCR dan kamus alias produk ----------
-- ocr    : hasil OCR murni { engine, lang, width, height, lines: [{ text, conf, bbox: [x0,y0,x1,y1] }] }
-- ocr_gt : teks persis yang tercetak, hasil koreksi manusia, sejajar dengan ocr.lines: [{ text, abaikan }]
ALTER TABLE pembelian      ADD COLUMN IF NOT EXISTS ocr       jsonb;
ALTER TABLE pembelian      ADD COLUMN IF NOT EXISTS ocr_gt    jsonb;
ALTER TABLE pembelian_item ADD COLUMN IF NOT EXISTS teks_nota text;   -- nama barang persis seperti di nota

-- Nama di nota -> produk. Dipelajari dari koreksi (mis. "kopi kpl api" -> Kopi Kapal Api).
CREATE TABLE IF NOT EXISTS alias_produk (
  alias_key   text PRIMARY KEY,
  produk_id   bigint NOT NULL REFERENCES produk(id) ON DELETE CASCADE,
  jumlah      int NOT NULL DEFAULT 1,
  diubah_pada timestamptz NOT NULL DEFAULT now()
);

-- ---------- v0.5: supplier, buku mutasi stok, arsip produk, log master ----------
-- Supplier sebagai tabel sendiri (riwayat belanja per toko grosir, saran nama).
CREATE TABLE IF NOT EXISTS supplier (
  id          bigserial PRIMARY KEY,
  nama        text NOT NULL,
  key         text NOT NULL UNIQUE,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE pembelian ADD COLUMN IF NOT EXISTS supplier_id bigint REFERENCES supplier(id);

-- Isi supplier dari data lama (sekali, aman diulang).
INSERT INTO supplier (nama, key)
SELECT DISTINCT ON (k) nama, k FROM (
  SELECT trim(supplier) AS nama, lower(regexp_replace(trim(supplier), '\s+', ' ', 'g')) AS k
  FROM pembelian WHERE trim(supplier) <> ''
) s
ORDER BY k
ON CONFLICT (key) DO NOTHING;
UPDATE pembelian b SET supplier_id = s.id
FROM supplier s
WHERE b.supplier_id IS NULL AND trim(b.supplier) <> ''
  AND s.key = lower(regexp_replace(trim(b.supplier), '\s+', ' ', 'g'));

-- Produk bisa diarsipkan (disembunyikan dari daftar stok dan saran).
ALTER TABLE produk ADD COLUMN IF NOT EXISTS aktif boolean NOT NULL DEFAULT true;

-- Buku mutasi stok: setiap perubahan stok tercatat (pembelian, edit, opname, gabung).
-- Jumlah delta per produk per toko = stok.qty.
CREATE TABLE IF NOT EXISTS stok_mutasi (
  id          bigserial PRIMARY KEY,
  produk_id   bigint NOT NULL REFERENCES produk(id) ON DELETE CASCADE,
  toko_kode   text NOT NULL REFERENCES toko(kode),
  delta       numeric(14,3) NOT NULL,
  jenis       text NOT NULL CHECK (jenis IN ('saldo_awal', 'pembelian', 'edit', 'opname')),
  ref_id      bigint,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
-- Saldo awal dari stok yang sudah ada, hanya bila buku mutasi masih kosong.
INSERT INTO stok_mutasi (produk_id, toko_kode, delta, jenis)
SELECT produk_id, toko_kode, qty, 'saldo_awal' FROM stok
WHERE qty <> 0 AND NOT EXISTS (SELECT 1 FROM stok_mutasi);

-- Jejak tindakan di menu master (gabung produk, arsip).
CREATE TABLE IF NOT EXISTS master_log (
  id          bigserial PRIMARY KEY,
  aksi        text NOT NULL,
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pembelian_supplier_idx      ON pembelian (supplier_id);
CREATE INDEX IF NOT EXISTS pembelian_item_produk_idx   ON pembelian_item (produk_id);
CREATE INDEX IF NOT EXISTS stok_mutasi_produk_idx      ON stok_mutasi (produk_id, dibuat_pada DESC);
CREATE INDEX IF NOT EXISTS stok_mutasi_waktu_idx       ON stok_mutasi (dibuat_pada DESC);
CREATE INDEX IF NOT EXISTS alias_produk_produk_idx     ON alias_produk (produk_id);
CREATE INDEX IF NOT EXISTS stok_opname_produk_idx      ON stok_opname (produk_id);

-- ---------- v0.8: beberapa foto per nota (nota panjang) ----------
ALTER TABLE pembelian ADD COLUMN IF NOT EXISTS foto_urls jsonb;
UPDATE pembelian SET foto_urls = jsonb_build_array(foto_url) WHERE foto_urls IS NULL AND foto_url IS NOT NULL;

-- ---------- v0.9: pindah stok antar toko ----------
ALTER TABLE stok_mutasi DROP CONSTRAINT IF EXISTS stok_mutasi_jenis_check;
ALTER TABLE stok_mutasi ADD CONSTRAINT stok_mutasi_jenis_check
  CHECK (jenis IN ('saldo_awal', 'pembelian', 'edit', 'opname', 'pindah', 'hapus'));

CREATE TABLE IF NOT EXISTS stok_pindah (
  id          bigserial PRIMARY KEY,
  client_id   text NOT NULL UNIQUE,
  produk_id   bigint NOT NULL REFERENCES produk(id) ON DELETE CASCADE,
  dari_toko   text NOT NULL REFERENCES toko(kode),
  ke_toko     text NOT NULL REFERENCES toko(kode),
  qty         numeric(14,3) NOT NULL CHECK (qty > 0),
  alasan      text NOT NULL DEFAULT '',
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  CHECK (dari_toko <> ke_toko)
);
CREATE INDEX IF NOT EXISTS stok_pindah_waktu_idx ON stok_pindah (dibuat_pada DESC);

-- ---------- v0.10: batas stok minimum per produk per toko ----------
ALTER TABLE stok ADD COLUMN IF NOT EXISTS min_qty numeric(14,3) CHECK (min_qty IS NULL OR min_qty >= 0);

-- ---------- v0.11: batalkan pembelian (data tetap ada untuk jejak, tidak dihitung) ----------
ALTER TABLE pembelian ADD COLUMN IF NOT EXISTS dibatalkan_pada timestamptz;
CREATE TABLE IF NOT EXISTS pembelian_batal (
  id           bigserial PRIMARY KEY,
  client_id    text NOT NULL UNIQUE,
  pembelian_id bigint NOT NULL UNIQUE REFERENCES pembelian(id) ON DELETE CASCADE,
  alasan       text NOT NULL,
  dibuat_pada  timestamptz NOT NULL DEFAULT now()
);

-- ---------- v0.12: barang rusak / hilang (stok berkurang di luar opname) ----------
ALTER TABLE stok_mutasi DROP CONSTRAINT IF EXISTS stok_mutasi_jenis_check;
ALTER TABLE stok_mutasi ADD CONSTRAINT stok_mutasi_jenis_check
  CHECK (jenis IN ('saldo_awal', 'pembelian', 'edit', 'opname', 'pindah', 'hapus', 'keluar'));

CREATE TABLE IF NOT EXISTS stok_keluar (
  id          bigserial PRIMARY KEY,
  client_id   text NOT NULL UNIQUE,
  produk_id   bigint NOT NULL REFERENCES produk(id) ON DELETE CASCADE,
  toko_kode   text NOT NULL REFERENCES toko(kode),
  qty         numeric(14,3) NOT NULL CHECK (qty > 0),
  sebab       text NOT NULL CHECK (sebab IN ('rusak', 'hilang', 'lainnya')),
  alasan      text NOT NULL DEFAULT '',
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stok_keluar_waktu_idx ON stok_keluar (dibuat_pada DESC);
CREATE INDEX IF NOT EXISTS stok_keluar_produk_idx ON stok_keluar (produk_id);

-- ---------- v0.13: master toko (tambah toko, ubah nama, arsip) dan alokasi barang per toko ----------
ALTER TABLE toko DROP CONSTRAINT IF EXISTS toko_kode_check;
ALTER TABLE toko ADD COLUMN IF NOT EXISTS aktif boolean NOT NULL DEFAULT true;
ALTER TABLE toko ADD COLUMN IF NOT EXISTS urutan int NOT NULL DEFAULT 0;
UPDATE toko SET urutan = CASE kode WHEN 'A' THEN 1 WHEN 'B' THEN 2 ELSE urutan END WHERE urutan = 0;
-- Pembagian qty satu barang ke beberapa toko: { "A": 6, "B": 4 }. NULL = semua ke pembelian.toko_kode.
ALTER TABLE pembelian_item ADD COLUMN IF NOT EXISTS alokasi jsonb;

-- ---------- v0.14: status pembayaran nota (lunas / tempo) dan utang per supplier ----------
-- bayar: status sekarang. 'tempo' = belum dibayar sampai jatuh_tempo (dihitung sebagai utang).
-- lunas_pada: waktu nota tempo ditandai lunas (NULL untuk nota yang dibayar tunai saat beli).
ALTER TABLE pembelian ADD COLUMN IF NOT EXISTS bayar text NOT NULL DEFAULT 'lunas' CHECK (bayar IN ('lunas', 'tempo'));
ALTER TABLE pembelian ADD COLUMN IF NOT EXISTS jatuh_tempo date;
ALTER TABLE pembelian ADD COLUMN IF NOT EXISTS lunas_pada timestamptz;
-- Jejak setiap perubahan status pembayaran (tandai lunas, jadikan tempo, ubah jatuh tempo).
CREATE TABLE IF NOT EXISTS pembelian_bayar (
  id           bigserial PRIMARY KEY,
  client_id    text NOT NULL UNIQUE,
  pembelian_id bigint NOT NULL REFERENCES pembelian(id) ON DELETE CASCADE,
  bayar        text NOT NULL CHECK (bayar IN ('lunas', 'tempo')),
  jatuh_tempo  date,
  catatan      text NOT NULL DEFAULT '',
  dibuat_pada  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pembelian_bayar_pembelian_idx ON pembelian_bayar (pembelian_id);

-- ---------- v0.15: satuan dan isi per kemasan ----------
-- Stok tetap dicatat dalam satuan dasar. kemasan + isi: 1 <kemasan> = <isi> <satuan> (mis. 1 dus = 40 bks).
ALTER TABLE produk ADD COLUMN IF NOT EXISTS satuan  text;
ALTER TABLE produk ADD COLUMN IF NOT EXISTS kemasan text;
ALTER TABLE produk ADD COLUMN IF NOT EXISTS isi     numeric(14,3) CHECK (isi IS NULL OR isi > 1);
