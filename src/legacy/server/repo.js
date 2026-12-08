// Query database. `q(text, params)` harus mengembalikan array baris.
// Di produksi: Neon (lihat server/neon.js). Di test dan dev lokal: PGlite.
//
// Setiap operasi tulis dibuat sebagai SATU statement SQL, jadi atomik tanpa transaksi interaktif,
// dan memakai client_id unik supaya aman dikirim ulang (tidak menggandakan stok).

// ---------- Pembelian baru ----------
// - produk baru dibuat bila belum ada (dicocokkan lewat key)
// - stok toko terpilih bertambah, toko lain dipastikan punya baris (qty 0)
const SAVE_SQL = `
WITH it AS (
  SELECT x.nama, x.key, x.qty, x.harga, x.urut, COALESCE(x.teks, x.nama) AS teks, COALESCE(x.teks_key, x.key) AS teks_key, x.alokasi
  FROM jsonb_to_recordset($8::jsonb) AS x(nama text, key text, qty numeric, harga numeric, urut int, teks text, teks_key text, alokasi jsonb)
),
sup AS (
  INSERT INTO supplier (nama, key) SELECT $3, $12 WHERE $12 <> ''
  ON CONFLICT (key) DO UPDATE SET nama = EXCLUDED.nama
  RETURNING id
),
p AS (
  INSERT INTO pembelian (client_id, tanggal, supplier, toko_kode, total, foto_url, raw_text, total_nota, ocr, ocr_gt, supplier_id, foto_urls, bayar, jatuh_tempo)
  VALUES ($1, $2::date, $3, $4, $5, $6, $7, $9, $10::jsonb, $11::jsonb, (SELECT id FROM sup), $13::jsonb, $14, $15::date)
  ON CONFLICT (client_id) DO NOTHING
  RETURNING id
),
prod AS (
  INSERT INTO produk (nama, key)
  SELECT DISTINCT ON (key) nama, key FROM it ORDER BY key, urut
  ON CONFLICT (key) DO UPDATE SET key = EXCLUDED.key
  RETURNING id, key
),
ex AS (
  -- qty per toko per barang: alokasi, atau semua ke toko utama ($4)
  SELECT it.key, a.key AS toko, a.value::numeric AS qty
  FROM it CROSS JOIN LATERAL jsonb_each_text(COALESCE(it.alokasi, jsonb_build_object($4::text, it.qty))) a
),
st AS (
  INSERT INTO stok (produk_id, toko_kode, qty)
  SELECT prod.id, t.kode, CASE WHEN EXISTS (SELECT 1 FROM p) THEN COALESCE(SUM(ex.qty), 0) ELSE 0 END
  FROM prod
  CROSS JOIN toko t
  LEFT JOIN ex ON ex.key = prod.key AND ex.toko = t.kode
  GROUP BY prod.id, t.kode
  ON CONFLICT (produk_id, toko_kode)
  DO UPDATE SET qty = stok.qty + EXCLUDED.qty, diubah_pada = now()
  RETURNING produk_id
),
ins AS (
  INSERT INTO pembelian_item (pembelian_id, produk_id, nama, qty, harga, teks_nota, alokasi)
  SELECT p.id, prod.id, it.nama, it.qty, it.harga, it.teks, it.alokasi
  FROM it JOIN prod USING (key) CROSS JOIN p
  ORDER BY it.urut
  RETURNING id
),
mut AS (
  INSERT INTO stok_mutasi (produk_id, toko_kode, delta, jenis, ref_id)
  SELECT prod.id, ex.toko, SUM(ex.qty), 'pembelian', p.id
  FROM ex JOIN prod USING (key) CROSS JOIN p
  GROUP BY prod.id, ex.toko, p.id
  RETURNING id
),
al AS (
  INSERT INTO alias_produk (alias_key, produk_id)
  SELECT DISTINCT ON (it.teks_key) it.teks_key, prod.id
  FROM it JOIN prod USING (key)
  WHERE it.teks_key <> it.key AND it.teks_key <> '' AND EXISTS (SELECT 1 FROM p)
  ORDER BY it.teks_key, it.urut
  ON CONFLICT (alias_key) DO UPDATE SET produk_id = EXCLUDED.produk_id, jumlah = alias_produk.jumlah + 1, diubah_pada = now()
  RETURNING alias_key
)
SELECT
  (SELECT id FROM p) AS pembelian_id,
  (SELECT count(*) FROM ins) AS jumlah_item,
  (SELECT count(*) FROM st) AS baris_stok
`;

export async function savePembelian(q, v) {
  const items = v.items.map((it, urut) => ({ ...it, teks_key: it.teksKey ?? it.key, urut }));
  const rows = await q(SAVE_SQL, [
    v.clientId, v.tanggal, v.supplier, v.tokoSimpan, v.total, v.fotoUrl, v.rawText, JSON.stringify(items), v.totalNota ?? null,
    v.ocr ? JSON.stringify(v.ocr) : null, v.ocrGt ? JSON.stringify(v.ocrGt) : null, v.supplierKey ?? '',
    v.fotoUrls?.length ? JSON.stringify(v.fotoUrls) : null,
    v.bayar ?? 'lunas', v.bayar === 'tempo' ? v.jatuhTempo : null,
  ]);
  const r = rows[0];
  if (r.pembelian_id == null) {
    const old = await q('SELECT id FROM pembelian WHERE client_id = $1', [v.clientId]);
    return { id: Number(old[0].id), duplikat: true };
  }
  return { id: Number(r.pembelian_id), duplikat: false, jumlahItem: Number(r.jumlah_item) };
}

// ---------- Edit pembelian ----------
// Stok disesuaikan dengan SELISIH: item lama dikurangkan dari toko lama, item baru ditambahkan ke toko baru.
// Isi sebelum dan sesudah dicatat di pembelian_revisi.
const EDIT_SQL = `
WITH cur AS (
  SELECT id, toko_kode FROM pembelian WHERE id = $1 AND dibatalkan_pada IS NULL
),
rv AS (
  INSERT INTO pembelian_revisi (client_id, pembelian_id, alasan, sebelum, sesudah)
  SELECT $2, cur.id, $3,
    (SELECT jsonb_build_object(
        'tanggal', to_char(b.tanggal, 'YYYY-MM-DD'), 'supplier', b.supplier, 'toko', b.toko_kode,
        'total', b.total, 'total_nota', b.total_nota,
        'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('nama', i.nama, 'teks', i.teks_nota, 'qty', i.qty, 'harga', i.harga, 'alokasi', i.alokasi) ORDER BY i.id)
                           FROM pembelian_item i WHERE i.pembelian_id = b.id), '[]'::jsonb))
     FROM pembelian b WHERE b.id = cur.id),
    $9::jsonb
  FROM cur
  ON CONFLICT (client_id) DO NOTHING
  RETURNING id
),
it AS (
  SELECT x.nama, x.key, x.qty, x.harga, x.urut, COALESCE(x.teks, x.nama) AS teks, COALESCE(x.teks_key, x.key) AS teks_key, x.alokasi
  FROM jsonb_to_recordset($8::jsonb) AS x(nama text, key text, qty numeric, harga numeric, urut int, teks text, teks_key text, alokasi jsonb)
),
prod AS (
  INSERT INTO produk (nama, key)
  SELECT DISTINCT ON (key) nama, key FROM it ORDER BY key, urut
  ON CONFLICT (key) DO UPDATE SET key = EXCLUDED.key
  RETURNING id, key
),
ex AS (
  SELECT it.key, a.key AS toko, a.value::numeric AS qty
  FROM it CROSS JOIN LATERAL jsonb_each_text(COALESCE(it.alokasi, jsonb_build_object($6::text, it.qty))) a
),
delta AS (
  SELECT produk_id, toko, SUM(d) AS d FROM (
    SELECT i.produk_id, a.key AS toko, -(a.value::numeric) AS d
    FROM pembelian_item i JOIN cur ON i.pembelian_id = cur.id
    CROSS JOIN LATERAL jsonb_each_text(COALESCE(i.alokasi, jsonb_build_object(cur.toko_kode, i.qty))) a
    UNION ALL
    SELECT prod.id, ex.toko, ex.qty FROM ex JOIN prod USING (key)
  ) u
  GROUP BY produk_id, toko
),
st AS (
  INSERT INTO stok (produk_id, toko_kode, qty)
  SELECT x.produk_id, t.kode, CASE WHEN EXISTS (SELECT 1 FROM rv) THEN COALESCE(dl.d, 0) ELSE 0 END
  FROM (SELECT DISTINCT produk_id FROM delta) x
  CROSS JOIN toko t
  LEFT JOIN delta dl ON dl.produk_id = x.produk_id AND dl.toko = t.kode
  ON CONFLICT (produk_id, toko_kode)
  DO UPDATE SET qty = stok.qty + EXCLUDED.qty, diubah_pada = now()
  RETURNING produk_id
),
del AS (
  DELETE FROM pembelian_item
  WHERE pembelian_id IN (SELECT id FROM cur) AND EXISTS (SELECT 1 FROM rv)
  RETURNING id
),
ins AS (
  INSERT INTO pembelian_item (pembelian_id, produk_id, nama, qty, harga, teks_nota, alokasi)
  SELECT cur.id, prod.id, it.nama, it.qty, it.harga, it.teks, it.alokasi
  FROM it JOIN prod USING (key) CROSS JOIN cur
  WHERE EXISTS (SELECT 1 FROM rv)
  ORDER BY it.urut
  RETURNING id
),
sup AS (
  INSERT INTO supplier (nama, key) SELECT $5, $11 WHERE $11 <> '' AND EXISTS (SELECT 1 FROM rv)
  ON CONFLICT (key) DO UPDATE SET nama = EXCLUDED.nama
  RETURNING id
),
mut AS (
  INSERT INTO stok_mutasi (produk_id, toko_kode, delta, jenis, ref_id)
  SELECT dl.produk_id, dl.toko, dl.d, 'edit', (SELECT id FROM cur)
  FROM delta dl
  WHERE dl.d <> 0 AND EXISTS (SELECT 1 FROM rv)
  ORDER BY dl.produk_id, dl.d, dl.toko
  RETURNING id
),
upd AS (
  UPDATE pembelian SET tanggal = $4::date, supplier = $5, toko_kode = $6, total = $7, total_nota = $10, diubah_pada = now(),
    supplier_id = (SELECT id FROM sup)
  WHERE id IN (SELECT id FROM cur) AND EXISTS (SELECT 1 FROM rv)
  RETURNING id
),
al AS (
  INSERT INTO alias_produk (alias_key, produk_id)
  SELECT DISTINCT ON (it.teks_key) it.teks_key, prod.id
  FROM it JOIN prod USING (key)
  WHERE it.teks_key <> it.key AND it.teks_key <> '' AND EXISTS (SELECT 1 FROM rv)
  ORDER BY it.teks_key, it.urut
  ON CONFLICT (alias_key) DO UPDATE SET produk_id = EXCLUDED.produk_id, jumlah = alias_produk.jumlah + 1, diubah_pada = now()
  RETURNING alias_key
)
SELECT
  (SELECT id FROM cur) AS pembelian_id,
  (SELECT id FROM rv) AS revisi_id,
  (SELECT count(*) FROM ins) AS jumlah_item
`;

export async function editPembelian(q, v) {
  const items = v.items.map((it, urut) => ({ ...it, teks_key: it.teksKey ?? it.key, urut }));
  const sesudah = {
    tanggal: v.tanggal, supplier: v.supplier, toko: v.tokoSimpan, total: v.total, total_nota: v.totalNota ?? null,
    items: v.items.map(({ nama, teks, qty, harga, alokasi }) => ({ nama, teks, qty, harga, alokasi: alokasi ?? null })),
  };
  const rows = await q(EDIT_SQL, [
    v.pembelianId, v.clientId, v.alasan, v.tanggal, v.supplier, v.tokoSimpan, v.total,
    JSON.stringify(items), JSON.stringify(sesudah), v.totalNota ?? null, v.supplierKey ?? '',
  ]);
  const r = rows[0];
  if (r.pembelian_id == null) return { notFound: true };
  if (r.revisi_id == null) return { id: Number(r.pembelian_id), duplikat: true };
  return { id: Number(r.pembelian_id), revisiId: Number(r.revisi_id), duplikat: false, jumlahItem: Number(r.jumlah_item) };
}

// ---------- Stock opname ----------
// Set stok satu produk di satu toko ke angka hitung fisik. Toko lain dipastikan punya baris (qty 0).
const OPNAME_SQL = `
WITH prod AS (
  INSERT INTO produk (nama, key) VALUES ($2, $3)
  ON CONFLICT (key) DO UPDATE SET key = EXCLUDED.key
  RETURNING id
),
op AS (
  INSERT INTO stok_opname (client_id, produk_id, toko_kode, qty_sebelum, qty_sesudah, alasan)
  SELECT $1, prod.id, $4,
         COALESCE((SELECT s.qty FROM stok s WHERE s.produk_id = prod.id AND s.toko_kode = $4), 0),
         $5, $6
  FROM prod
  ON CONFLICT (client_id) DO NOTHING
  RETURNING id, qty_sebelum
),
target AS (
  INSERT INTO stok (produk_id, toko_kode, qty)
  SELECT prod.id, $4, $5 FROM prod WHERE EXISTS (SELECT 1 FROM op)
  ON CONFLICT (produk_id, toko_kode) DO UPDATE SET qty = EXCLUDED.qty, diubah_pada = now()
  RETURNING produk_id
),
mut AS (
  INSERT INTO stok_mutasi (produk_id, toko_kode, delta, jenis, ref_id)
  SELECT prod.id, $4, $5 - op.qty_sebelum, 'opname', op.id
  FROM prod CROSS JOIN op
  WHERE $5 - op.qty_sebelum <> 0
  RETURNING id
),
lain AS (
  INSERT INTO stok (produk_id, toko_kode, qty)
  SELECT prod.id, t.kode, 0 FROM prod CROSS JOIN toko t WHERE t.kode <> $4
  ON CONFLICT (produk_id, toko_kode) DO NOTHING
  RETURNING produk_id
)
SELECT (SELECT id FROM op) AS opname_id, (SELECT qty_sebelum FROM op) AS qty_sebelum
`;

export async function saveOpname(q, v) {
  const rows = await q(OPNAME_SQL, [v.clientId, v.nama, v.key, v.tokoKode, v.qtyBaru, v.alasan]);
  const r = rows[0];
  if (r.opname_id == null) return { duplikat: true };
  return { id: Number(r.opname_id), sebelum: Number(r.qty_sebelum), sesudah: v.qtyBaru, duplikat: false };
}

// ---------- Baca ----------
export async function getState(q, { limit = 200 } = {}) {
  const produk = await q(`
    SELECT p.id, p.nama, p.aktif, p.satuan, p.kemasan, p.isi,
           COALESCE(MAX(s.qty) FILTER (WHERE s.toko_kode = 'A'), 0) AS stok_a,
           COALESCE(MAX(s.qty) FILTER (WHERE s.toko_kode = 'B'), 0) AS stok_b,
           MAX(s.min_qty) FILTER (WHERE s.toko_kode = 'A') AS min_a,
           MAX(s.min_qty) FILTER (WHERE s.toko_kode = 'B') AS min_b,
           COALESCE(jsonb_object_agg(s.toko_kode, s.qty) FILTER (WHERE s.toko_kode IS NOT NULL), '{}'::jsonb) AS stok,
           COALESCE(jsonb_object_agg(s.toko_kode, s.min_qty) FILTER (WHERE s.min_qty IS NOT NULL), '{}'::jsonb) AS min,
           -- harga beli untuk nilai stok: terakhir (menurut tanggal nota) dan rata-rata tertimbang semua pembelian
           (SELECT i.harga FROM pembelian_item i JOIN pembelian b ON b.id = i.pembelian_id
             WHERE i.produk_id = p.id AND b.dibatalkan_pada IS NULL ORDER BY b.tanggal DESC, i.id DESC LIMIT 1) AS harga_terakhir,
           (SELECT SUM(i.qty * i.harga) / NULLIF(SUM(i.qty), 0) FROM pembelian_item i JOIN pembelian b ON b.id = i.pembelian_id
             WHERE i.produk_id = p.id AND b.dibatalkan_pada IS NULL) AS harga_rata
    FROM produk p
    LEFT JOIN stok s ON s.produk_id = p.id
    GROUP BY p.id, p.nama, p.aktif, p.satuan, p.kemasan, p.isi
    ORDER BY p.nama
  `);
  const pembelian = await q(`
    SELECT b.id, b.client_id, to_char(b.tanggal, 'YYYY-MM-DD') AS tanggal, b.supplier, b.toko_kode, b.total,
           b.total_nota, b.foto_url, b.foto_urls, b.bayar, to_char(b.jatuh_tempo, 'YYYY-MM-DD') AS jatuh_tempo,
           to_char(b.lunas_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS lunas_pada,
           (SELECT count(*) FROM pembelian_revisi r WHERE r.pembelian_id = b.id) AS jumlah_revisi,
           COALESCE(json_agg(json_build_object(
             'produk_id', i.produk_id, 'nama', i.nama, 'teks_nota', i.teks_nota, 'qty', i.qty, 'harga', i.harga, 'alokasi', i.alokasi
           ) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
    FROM (SELECT * FROM pembelian WHERE dibatalkan_pada IS NULL ORDER BY tanggal DESC, id DESC LIMIT $1) b
    LEFT JOIN pembelian_item i ON i.pembelian_id = b.id
    GROUP BY b.id, b.client_id, b.tanggal, b.supplier, b.toko_kode, b.total, b.total_nota, b.foto_url, b.foto_urls, b.bayar, b.jatuh_tempo, b.lunas_pada
    ORDER BY b.tanggal DESC, b.id DESC
  `, [limit]);
  const opname = await q(`
    SELECT p.nama, o.toko_kode, o.qty_sebelum, o.qty_sesudah, o.alasan,
           to_char(o.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS dibuat_pada
    FROM stok_opname o JOIN produk p ON p.id = o.produk_id
    ORDER BY o.dibuat_pada DESC, o.id DESC
    LIMIT 50
  `);
  const alias = await q(`
    SELECT a.alias_key, p.nama FROM alias_produk a JOIN produk p ON p.id = a.produk_id
    ORDER BY a.jumlah DESC LIMIT 2000
  `);
  const supplier = await q('SELECT nama FROM supplier ORDER BY nama LIMIT 1000');
  const toko = await q('SELECT kode, nama, aktif, urutan FROM toko ORDER BY urutan, kode');
  // semua nota tempo yang belum lunas, termasuk yang di luar batas riwayat pembelian di atas
  const utang = await q(`
    SELECT id, client_id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal, supplier, toko_kode, total,
           to_char(jatuh_tempo, 'YYYY-MM-DD') AS jatuh_tempo
    FROM pembelian WHERE bayar = 'tempo' AND dibatalkan_pada IS NULL
    ORDER BY jatuh_tempo, id LIMIT 2000
  `);
  return { produk, pembelian, opname, alias, supplier: supplier.map((s) => s.nama), toko, utang };
}

// Riwayat edit satu pembelian, terbaru dulu.
export async function getRevisi(q, pembelianId) {
  return q(`
    SELECT id, alasan, sebelum, sesudah,
           to_char(dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu
    FROM pembelian_revisi WHERE pembelian_id = $1
    ORDER BY dibuat_pada DESC, id DESC
  `, [pembelianId]);
}

// Data mentah untuk laporan pengeluaran dalam rentang tanggal (dihitung di klien dengan rekapPengeluaran).
export async function getLaporan(q, { dari, sampai, limit = 5000 } = {}) {
  const rows = await q(`
    SELECT b.id, to_char(b.tanggal, 'YYYY-MM-DD') AS tanggal, b.supplier, b.toko_kode AS toko, b.total,
           COALESCE(json_agg(json_build_object('nama', p.nama, 'qty', i.qty, 'harga', i.harga, 'alokasi', i.alokasi) ORDER BY i.id)
                    FILTER (WHERE i.id IS NOT NULL), '[]') AS items
    FROM pembelian b
    LEFT JOIN pembelian_item i ON i.pembelian_id = b.id
    LEFT JOIN produk p ON p.id = i.produk_id
    WHERE b.dibatalkan_pada IS NULL AND ($1::date IS NULL OR b.tanggal >= $1::date) AND ($2::date IS NULL OR b.tanggal <= $2::date)
    GROUP BY b.id
    ORDER BY b.tanggal, b.id
    LIMIT $3
  `, [dari || null, sampai || null, limit]);
  return { pembelian: rows, terpotong: rows.length >= limit };
}

// ---------- Pindah stok antar toko ----------
// Satu statement: catat pindah (client_id unik), kurangi toko asal, tambah toko tujuan, tulis 2 baris mutasi.
const PINDAH_SQL = `
WITH prod AS (
  SELECT id FROM produk WHERE key = $2
),
pin AS (
  INSERT INTO stok_pindah (client_id, produk_id, dari_toko, ke_toko, qty, alasan)
  SELECT $1, prod.id, $3, $4, $5, $6 FROM prod
  ON CONFLICT (client_id) DO NOTHING
  RETURNING id, produk_id
),
st AS (
  INSERT INTO stok (produk_id, toko_kode, qty)
  SELECT pin.produk_id, x.toko, x.d
  FROM pin CROSS JOIN (VALUES ($3::text, -($5::numeric)), ($4::text, $5::numeric)) AS x(toko, d)
  ON CONFLICT (produk_id, toko_kode) DO UPDATE SET qty = stok.qty + EXCLUDED.qty, diubah_pada = now()
  RETURNING produk_id
),
mut AS (
  INSERT INTO stok_mutasi (produk_id, toko_kode, delta, jenis, ref_id)
  SELECT pin.produk_id, x.toko, x.d, 'pindah', pin.id
  FROM pin CROSS JOIN (VALUES ($3::text, -($5::numeric)), ($4::text, $5::numeric)) AS x(toko, d)
  RETURNING id
)
SELECT (SELECT count(*) FROM prod) AS ada_produk, (SELECT id FROM pin) AS pindah_id
`;

export async function savePindah(q, v) {
  const r = (await q(PINDAH_SQL, [v.clientId, v.key, v.dari, v.ke, v.qty, v.alasan]))[0];
  if (Number(r.ada_produk) === 0) return { notFound: true };
  if (r.pindah_id == null) return { duplikat: true };
  return { id: Number(r.pindah_id), duplikat: false };
}

// ---------- Batas stok minimum ----------
// v.min: { [kodeToko]: angka >= 0 | null }. null menghapus batas. Toko yang tidak dikenal diabaikan.
export async function setBatas(q, v) {
  const rows = await q(`
    WITH prod AS (SELECT id FROM produk WHERE key = $1),
    up AS (
      INSERT INTO stok (produk_id, toko_kode, qty, min_qty)
      SELECT prod.id, t.kode, 0, x.value::numeric
      FROM prod CROSS JOIN jsonb_each_text($2::jsonb) AS x
      JOIN toko t ON t.kode = x.key
      ON CONFLICT (produk_id, toko_kode) DO UPDATE SET min_qty = EXCLUDED.min_qty
      RETURNING produk_id
    )
    SELECT (SELECT count(*) FROM prod) AS ada, (SELECT count(*) FROM up) AS diubah`, [v.key, JSON.stringify(v.min ?? {})]);
  if (Number(rows[0].ada) === 0) return { notFound: true };
  return { ok: true };
}

// ---------- Satuan dan isi per kemasan ----------
// Satu statement. Mengulang kiriman yang sama aman (nilai akhirnya sama), jadi tidak perlu tabel jejak.
export async function setSatuan(q, v) {
  const rows = await q(
    'UPDATE produk SET satuan = $2, kemasan = $3, isi = $4 WHERE key = $1 RETURNING id',
    [v.key, v.satuan, v.kemasan, v.kemasan ? v.isi : null],
  );
  if (!rows.length) return { notFound: true };
  return { ok: true, id: Number(rows[0].id) };
}

// ---------- Batalkan pembelian ----------
// Satu statement: catat pembatalan (client_id dan pembelian_id unik), tandai pembelian,
// kembalikan stok di toko pembelian itu, dan tulis mutasi jenis 'hapus'.
// Pembelian tetap ada untuk jejak, tetapi tidak lagi dihitung di stok, laporan, dan harga beli.
const BATAL_SQL = `
WITH cur AS (
  SELECT id, toko_kode FROM pembelian WHERE id = $1 AND dibatalkan_pada IS NULL
),
bt AS (
  INSERT INTO pembelian_batal (client_id, pembelian_id, alasan)
  SELECT $2, cur.id, $3 FROM cur
  ON CONFLICT DO NOTHING
  RETURNING pembelian_id
),
qty AS (
  SELECT i.produk_id, a.key AS toko, SUM(a.value::numeric) AS q
  FROM pembelian_item i JOIN bt ON bt.pembelian_id = i.pembelian_id JOIN cur ON cur.id = i.pembelian_id
  CROSS JOIN LATERAL jsonb_each_text(COALESCE(i.alokasi, jsonb_build_object(cur.toko_kode, i.qty))) a
  GROUP BY i.produk_id, a.key
),
st AS (
  INSERT INTO stok (produk_id, toko_kode, qty)
  SELECT qty.produk_id, qty.toko, -qty.q FROM qty
  ON CONFLICT (produk_id, toko_kode) DO UPDATE SET qty = stok.qty + EXCLUDED.qty, diubah_pada = now()
  RETURNING produk_id
),
mut AS (
  INSERT INTO stok_mutasi (produk_id, toko_kode, delta, jenis, ref_id)
  SELECT qty.produk_id, qty.toko, -qty.q, 'hapus', cur.id FROM qty CROSS JOIN cur
  RETURNING id
),
upd AS (
  UPDATE pembelian SET dibatalkan_pada = now() WHERE id IN (SELECT pembelian_id FROM bt)
  RETURNING id
)
SELECT
  (SELECT count(*) FROM pembelian WHERE id = $1) AS ada,
  (SELECT count(*) FROM bt) AS dibatalkan,
  (SELECT count(*) FROM pembelian_batal WHERE pembelian_id = $1) AS sudah_batal
`;

export async function batalkanPembelian(q, v) {
  const r = (await q(BATAL_SQL, [v.pembelianId, v.clientId, v.alasan]))[0];
  if (Number(r.ada) === 0) return { notFound: true };
  if (Number(r.dibatalkan) === 1) return { id: v.pembelianId, duplikat: false };
  // sudah dibatalkan sebelumnya (kirim ulang atau dari perangkat lain): anggap selesai
  if (Number(r.sudah_batal) === 1) return { id: v.pembelianId, duplikat: true };
  return { notFound: true };
}

// ---------- Barang rusak / hilang ----------
// Satu statement: catat pengeluaran (client_id unik), kurangi stok toko itu, tulis mutasi jenis 'keluar'.
const KELUAR_SQL = `
WITH prod AS (
  SELECT id FROM produk WHERE key = $2
),
kel AS (
  INSERT INTO stok_keluar (client_id, produk_id, toko_kode, qty, sebab, alasan)
  SELECT $1, prod.id, $3, $4, $5, $6 FROM prod
  ON CONFLICT (client_id) DO NOTHING
  RETURNING id, produk_id
),
st AS (
  INSERT INTO stok (produk_id, toko_kode, qty)
  SELECT kel.produk_id, $3, -($4::numeric) FROM kel
  ON CONFLICT (produk_id, toko_kode) DO UPDATE SET qty = stok.qty + EXCLUDED.qty, diubah_pada = now()
  RETURNING produk_id
),
mut AS (
  INSERT INTO stok_mutasi (produk_id, toko_kode, delta, jenis, ref_id)
  SELECT kel.produk_id, $3, -($4::numeric), 'keluar', kel.id FROM kel
  RETURNING id
)
SELECT (SELECT count(*) FROM prod) AS ada_produk, (SELECT id FROM kel) AS keluar_id
`;

export async function saveKeluar(q, v) {
  const r = (await q(KELUAR_SQL, [v.clientId, v.key, v.tokoKode, v.qty, v.sebab, v.alasan]))[0];
  if (Number(r.ada_produk) === 0) return { notFound: true };
  if (r.keluar_id == null) return { duplikat: true };
  return { id: Number(r.keluar_id), duplikat: false };
}

// ---------- Kartu stok ----------
// Semua mutasi satu produk, urut waktu, dengan keterangan sumbernya. Saldo berjalan dihitung di core.js (kartuStok).
export async function getKartuStok(q, { key, limit = 2000 }) {
  const prod = (await q('SELECT id, nama FROM produk WHERE key = $1', [key]))[0];
  if (!prod) return { notFound: true };
  const rows = await q(`
    SELECT m.id, to_char(m.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu,
           m.toko_kode AS toko, m.delta::float AS delta, m.jenis, m.ref_id,
           CASE m.jenis
             WHEN 'saldo_awal' THEN 'Saldo awal'
             WHEN 'pembelian' THEN 'Nota ' || to_char(b.tanggal, 'YYYY-MM-DD') || COALESCE(' · ' || NULLIF(b.supplier, ''), '')
             WHEN 'edit' THEN 'Edit nota ' || to_char(b.tanggal, 'YYYY-MM-DD') || COALESCE(' · ' || NULLIF(b.supplier, ''), '')
             WHEN 'hapus' THEN 'Nota dibatalkan ' || to_char(b.tanggal, 'YYYY-MM-DD') || COALESCE(' · ' || NULLIF(b.supplier, ''), '')
             WHEN 'opname' THEN 'Penyesuaian: ' || COALESCE(o.alasan, '')
             WHEN 'pindah' THEN 'Pindah ' || COALESCE(pn.dari_toko || ' → ' || pn.ke_toko, '') || COALESCE(' · ' || NULLIF(pn.alasan, ''), '')
             WHEN 'keluar' THEN initcap(COALESCE(k.sebab, 'keluar')) || COALESCE(' · ' || NULLIF(k.alasan, ''), '')
             ELSE m.jenis
           END AS ket
    FROM stok_mutasi m
    LEFT JOIN pembelian b ON b.id = m.ref_id AND m.jenis IN ('pembelian', 'edit', 'hapus')
    LEFT JOIN stok_opname o ON o.id = m.ref_id AND m.jenis = 'opname'
    LEFT JOIN stok_pindah pn ON pn.id = m.ref_id AND m.jenis = 'pindah'
    LEFT JOIN stok_keluar k ON k.id = m.ref_id AND m.jenis = 'keluar'
    WHERE m.produk_id = $1
    ORDER BY m.dibuat_pada, m.id
    LIMIT $2
  `, [prod.id, limit]);
  return { produk: { id: Number(prod.id), nama: prod.nama }, mutasi: rows, terpotong: rows.length >= limit };
}

// ---------- Status pembayaran nota ----------
// Satu statement: catat perubahan (client_id unik) lalu ubah status di pembelian.
// lunas: lunas_pada = sekarang (jatuh tempo lama tetap sebagai jejak). tempo: jatuh tempo baru, lunas_pada dikosongkan.
// Nota yang sudah dibatalkan tidak bisa diubah.
const BAYAR_SQL = `
WITH cur AS (
  SELECT id FROM pembelian WHERE id = $1 AND dibatalkan_pada IS NULL
),
ins AS (
  INSERT INTO pembelian_bayar (client_id, pembelian_id, bayar, jatuh_tempo, catatan)
  SELECT $2, cur.id, $3::text, $4::date, $5 FROM cur
  ON CONFLICT (client_id) DO NOTHING
  RETURNING pembelian_id
),
upd AS (
  UPDATE pembelian SET bayar = $3::text,
    jatuh_tempo = CASE WHEN $3::text = 'tempo' THEN $4::date ELSE jatuh_tempo END,
    lunas_pada = CASE WHEN $3::text = 'lunas' THEN now() ELSE NULL END
  WHERE id IN (SELECT pembelian_id FROM ins)
  RETURNING id
)
SELECT (SELECT count(*) FROM cur) AS aktif, (SELECT count(*) FROM upd) AS diubah
`;

export async function simpanBayar(q, v) {
  const r = (await q(BAYAR_SQL, [v.pembelianId, v.clientId, v.bayar, v.bayar === 'tempo' ? v.jatuhTempo : null, v.catatan ?? '']))[0];
  if (Number(r.aktif) === 0) return { notFound: true };
  // client_id sudah pernah diproses (kirim ulang): anggap selesai
  return { id: v.pembelianId, bayar: v.bayar, duplikat: Number(r.diubah) === 0 };
}
