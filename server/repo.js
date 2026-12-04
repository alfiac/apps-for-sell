// Query database. `q(text, params)` harus mengembalikan array baris.
// Di produksi: Neon (lihat server/neon.js). Di test: PGlite.

// Simpan satu pembelian dalam SATU statement SQL, jadi atomik tanpa transaksi interaktif:
// - produk baru dibuat bila belum ada (dicocokkan lewat key)
// - stok toko terpilih bertambah, toko lain dipastikan punya baris (qty 0)
// - client_id unik: kirim ulang payload yang sama tidak menggandakan stok
const SAVE_SQL = `
WITH it AS (
  SELECT x.nama, x.key, x.qty, x.harga, x.urut
  FROM jsonb_to_recordset($8::jsonb) AS x(nama text, key text, qty numeric, harga numeric, urut int)
),
p AS (
  INSERT INTO pembelian (client_id, tanggal, supplier, toko_kode, total, foto_url, raw_text)
  VALUES ($1, $2::date, $3, $4, $5, $6, $7)
  ON CONFLICT (client_id) DO NOTHING
  RETURNING id
),
prod AS (
  INSERT INTO produk (nama, key)
  SELECT DISTINCT ON (key) nama, key FROM it ORDER BY key, urut
  ON CONFLICT (key) DO UPDATE SET key = EXCLUDED.key
  RETURNING id, key
),
st AS (
  INSERT INTO stok (produk_id, toko_kode, qty)
  SELECT prod.id, t.kode,
         CASE WHEN t.kode = $4 AND EXISTS (SELECT 1 FROM p) THEN SUM(it.qty) ELSE 0 END
  FROM it
  JOIN prod USING (key)
  CROSS JOIN toko t
  GROUP BY prod.id, t.kode
  ON CONFLICT (produk_id, toko_kode)
  DO UPDATE SET qty = stok.qty + EXCLUDED.qty, diubah_pada = now()
  RETURNING produk_id
),
ins AS (
  INSERT INTO pembelian_item (pembelian_id, produk_id, nama, qty, harga)
  SELECT p.id, prod.id, it.nama, it.qty, it.harga
  FROM it JOIN prod USING (key) CROSS JOIN p
  ORDER BY it.urut
  RETURNING id
)
SELECT
  (SELECT id FROM p) AS pembelian_id,
  (SELECT count(*) FROM ins) AS jumlah_item,
  (SELECT count(*) FROM st) AS baris_stok
`;

export async function savePembelian(q, v) {
  const items = v.items.map((it, urut) => ({ ...it, urut }));
  const rows = await q(SAVE_SQL, [
    v.clientId, v.tanggal, v.supplier, v.tokoSimpan, v.total, v.fotoUrl, v.rawText, JSON.stringify(items),
  ]);
  const r = rows[0];
  if (r.pembelian_id == null) {
    // client_id sudah pernah tersimpan: anggap sukses, tidak ada perubahan stok.
    const old = await q('SELECT id FROM pembelian WHERE client_id = $1', [v.clientId]);
    return { id: Number(old[0].id), duplikat: true };
  }
  return { id: Number(r.pembelian_id), duplikat: false, jumlahItem: Number(r.jumlah_item) };
}

export async function getState(q, { limit = 200 } = {}) {
  const produk = await q(`
    SELECT p.id, p.nama,
           COALESCE(MAX(s.qty) FILTER (WHERE s.toko_kode = 'A'), 0) AS stok_a,
           COALESCE(MAX(s.qty) FILTER (WHERE s.toko_kode = 'B'), 0) AS stok_b
    FROM produk p
    LEFT JOIN stok s ON s.produk_id = p.id
    GROUP BY p.id, p.nama
    ORDER BY p.nama
  `);
  const pembelian = await q(`
    SELECT b.id, to_char(b.tanggal, 'YYYY-MM-DD') AS tanggal, b.supplier, b.toko_kode, b.total, b.foto_url,
           COALESCE(json_agg(json_build_object(
             'produk_id', i.produk_id, 'nama', i.nama, 'qty', i.qty, 'harga', i.harga
           ) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
    FROM (SELECT * FROM pembelian ORDER BY tanggal DESC, id DESC LIMIT $1) b
    LEFT JOIN pembelian_item i ON i.pembelian_id = b.id
    GROUP BY b.id, b.tanggal, b.supplier, b.toko_kode, b.total, b.foto_url
    ORDER BY b.tanggal DESC, b.id DESC
  `, [limit]);
  return { produk, pembelian };
}
