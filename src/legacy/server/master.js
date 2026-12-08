// Menu master: lihat semua tabel, gabung produk duplikat, arsip produk.
// Dilindungi MASTER_PASSWORD (env). Setelah login, klien memegang token bertanda tangan (HMAC) yang kedaluwarsa.
import { createHmac, timingSafeEqual } from 'node:crypto';

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const sign = (data, secret) => createHmac('sha256', `kulak-master:${secret}`).update(data).digest('base64url');

export function makeMasterToken(secret, now = Date.now()) {
  const payload = b64url(JSON.stringify({ exp: now + TOKEN_TTL_MS }));
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyMasterToken(token, secret, now = Date.now()) {
  if (!secret || typeof token !== 'string') return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expected = Buffer.from(sign(payload, secret));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return false;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > now;
  } catch {
    return false;
  }
}

export function checkPassword(input, secret) {
  if (!secret || typeof input !== 'string') return false;
  const a = Buffer.from(sign(input, secret));
  const b = Buffer.from(sign(secret, secret));
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- tabel yang bisa dilihat (daftar tetap, tanpa SQL dari klien) ----------
// from: subquery dengan kolom yang ditampilkan; cari: kolom teks untuk pencarian; urut: urutan default.
export const TABLES = {
  produk: {
    label: 'Produk',
    from: `SELECT p.id, p.nama, p.aktif, p.satuan, p.kemasan, p.isi,
             COALESCE(sa.qty, 0) AS stok_a, COALESCE(sb.qty, 0) AS stok_b, sa.min_qty AS min_a, sb.min_qty AS min_b,
             (SELECT i.harga FROM pembelian_item i JOIN pembelian b ON b.id = i.pembelian_id
              WHERE i.produk_id = p.id AND b.dibatalkan_pada IS NULL ORDER BY b.tanggal DESC, i.id DESC LIMIT 1) AS harga_terakhir,
             (SELECT count(*) FROM pembelian_item i WHERE i.produk_id = p.id) AS jumlah_beli,
             (SELECT count(*) FROM alias_produk a WHERE a.produk_id = p.id) AS jumlah_alias,
             to_char(p.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS dibuat
           FROM produk p
           LEFT JOIN stok sa ON sa.produk_id = p.id AND sa.toko_kode = 'A'
           LEFT JOIN stok sb ON sb.produk_id = p.id AND sb.toko_kode = 'B'`,
    cari: ['nama'],
    urut: 'nama ASC',
  },
  stok_mutasi: {
    label: 'Mutasi stok',
    from: `SELECT m.id, to_char(m.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu,
             p.nama AS produk, m.toko_kode AS toko, m.delta, m.jenis, m.ref_id
           FROM stok_mutasi m JOIN produk p ON p.id = m.produk_id`,
    cari: ['produk', 'jenis'],
    urut: 'id DESC',
  },
  pembelian: {
    label: 'Pembelian',
    from: `SELECT b.id, to_char(b.tanggal, 'YYYY-MM-DD') AS tanggal, b.supplier, b.toko_kode AS toko, b.total, b.total_nota,
             (SELECT count(*) FROM pembelian_item i WHERE i.pembelian_id = b.id) AS jumlah_item,
             (SELECT count(*) FROM pembelian_revisi r WHERE r.pembelian_id = b.id) AS revisi,
             COALESCE(jsonb_array_length(b.ocr -> 'lines'), 0) AS baris_ocr,
             COALESCE(b.foto_urls, CASE WHEN b.foto_url IS NULL THEN NULL ELSE jsonb_build_array(b.foto_url) END) AS foto_urls,
             to_char(b.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS dibuat,
             CASE WHEN b.dibatalkan_pada IS NULL THEN 'aktif' ELSE 'dibatalkan' END AS status,
             (SELECT alasan FROM pembelian_batal x WHERE x.pembelian_id = b.id) AS alasan_batal,
             b.bayar, to_char(b.jatuh_tempo, 'YYYY-MM-DD') AS jatuh_tempo,
             to_char(b.lunas_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS lunas_pada
           FROM pembelian b`,
    cari: ['supplier', 'tanggal', 'status'],
    urut: 'id DESC',
  },
  pembelian_item: {
    label: 'Item pembelian',
    from: `SELECT i.id, i.pembelian_id, to_char(b.tanggal, 'YYYY-MM-DD') AS tanggal, i.nama, i.teks_nota,
             i.qty, i.harga, i.qty * i.harga AS subtotal, b.toko_kode AS toko
           FROM pembelian_item i JOIN pembelian b ON b.id = i.pembelian_id`,
    cari: ['nama', 'teks_nota'],
    urut: 'id DESC',
  },
  supplier: {
    label: 'Supplier',
    from: `SELECT s.id, s.nama,
             (SELECT count(*) FROM pembelian b WHERE b.supplier_id = s.id AND b.dibatalkan_pada IS NULL) AS jumlah_nota,
             (SELECT COALESCE(SUM(b.total), 0) FROM pembelian b WHERE b.supplier_id = s.id AND b.dibatalkan_pada IS NULL) AS total_belanja,
             (SELECT to_char(max(b.tanggal), 'YYYY-MM-DD') FROM pembelian b WHERE b.supplier_id = s.id AND b.dibatalkan_pada IS NULL) AS terakhir
           FROM supplier s`,
    cari: ['nama'],
    urut: 'nama ASC',
  },
  pembelian_revisi: {
    label: 'Revisi',
    from: `SELECT r.id, r.pembelian_id, r.alasan, r.sebelum ->> 'total' AS total_sebelum, r.sesudah ->> 'total' AS total_sesudah,
             to_char(r.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu
           FROM pembelian_revisi r`,
    cari: ['alasan'],
    urut: 'id DESC',
  },
  pembelian_bayar: {
    label: 'Pembayaran nota',
    from: `SELECT x.id, to_char(x.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu,
             x.pembelian_id, to_char(b.tanggal, 'YYYY-MM-DD') AS tanggal_nota, b.supplier, b.total,
             x.bayar, to_char(x.jatuh_tempo, 'YYYY-MM-DD') AS jatuh_tempo, x.catatan
           FROM pembelian_bayar x JOIN pembelian b ON b.id = x.pembelian_id`,
    cari: ['supplier', 'bayar', 'catatan'],
    urut: 'id DESC',
  },
  stok_opname: {
    label: 'Stock opname',
    from: `SELECT o.id, p.nama AS produk, o.toko_kode AS toko, o.qty_sebelum, o.qty_sesudah, o.alasan,
             to_char(o.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu
           FROM stok_opname o JOIN produk p ON p.id = o.produk_id`,
    cari: ['produk', 'alasan'],
    urut: 'id DESC',
  },
  alias_produk: {
    label: 'Alias',
    from: `SELECT a.alias_key AS di_nota, p.nama AS produk, a.jumlah,
             to_char(a.diubah_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS diubah
           FROM alias_produk a JOIN produk p ON p.id = a.produk_id`,
    cari: ['di_nota', 'produk'],
    urut: 'jumlah DESC, di_nota ASC',
  },
  stok_pindah: {
    label: 'Pindah stok',
    from: `SELECT s.id, to_char(s.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu,
             p.nama AS produk, s.dari_toko, s.ke_toko, s.qty, s.alasan
           FROM stok_pindah s JOIN produk p ON p.id = s.produk_id`,
    cari: ['produk', 'alasan'],
    urut: 'id DESC',
  },
  stok_keluar: {
    label: 'Barang rusak / hilang',
    from: `SELECT s.id, to_char(s.dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu,
             p.nama AS produk, s.toko_kode, s.qty, s.sebab, s.alasan
           FROM stok_keluar s JOIN produk p ON p.id = s.produk_id`,
    cari: ['produk', 'sebab', 'alasan'],
    urut: 'id DESC',
  },
  master_log: {
    label: 'Log master',
    from: `SELECT id, aksi, detail::text AS detail,
             to_char(dibuat_pada AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu
           FROM master_log`,
    cari: ['aksi', 'detail'],
    urut: 'id DESC',
  },
};

export async function listTable(q, name, { page = 1, limit = 50, cari = '' } = {}) {
  const t = TABLES[name];
  if (!t) throw Object.assign(new Error('Tabel tidak dikenal.'), { status: 400 });
  const lim = Math.min(Math.max(1, Number(limit) || 50), 5000);
  const pg = Math.max(1, Number(page) || 1);
  const term = String(cari ?? '').trim().slice(0, 100);
  const where = term ? `WHERE ${t.cari.map((c) => `${c}::text ILIKE $1`).join(' OR ')}` : '';
  const params = term ? [`%${term.replace(/[\\%_]/g, (m) => '\\' + m)}%`] : [];
  const base = `FROM (${t.from}) x ${where}`;
  const total = Number((await q(`SELECT count(*) AS n ${base}`, params))[0].n);
  const rows = await q(
    `SELECT * ${base} ORDER BY ${t.urut} LIMIT ${lim} OFFSET ${(pg - 1) * lim}`,
    params,
  );
  return { tabel: name, label: t.label, total, page: pg, limit: lim, rows };
}

// ---------- tindakan ----------
// Gabung produk sumber ke produk tujuan: semua item, alias, stok, mutasi, dan opname pindah; sumber dihapus;
// nama sumber menjadi alias produk tujuan, supaya nota berikutnya langsung terpetakan.
export async function mergeProduk(q, tx, sourceId, targetId) {
  const s = Number(sourceId);
  const t = Number(targetId);
  if (!Number.isInteger(s) || !Number.isInteger(t) || s === t) {
    throw Object.assign(new Error('Pilih dua produk yang berbeda.'), { status: 400 });
  }
  const found = await q('SELECT id, nama FROM produk WHERE id = ANY($1::bigint[])', [[s, t]]);
  const src = found.find((r) => Number(r.id) === s);
  const dst = found.find((r) => Number(r.id) === t);
  if (!src || !dst) throw Object.assign(new Error('Produk tidak ditemukan.'), { status: 404 });

  const detail = JSON.stringify({ dari: { id: s, nama: src.nama }, ke: { id: t, nama: dst.nama } });
  await tx([
    ['UPDATE pembelian_item SET produk_id = $2 WHERE produk_id = $1', [s, t]],
    ['UPDATE alias_produk SET produk_id = $2, diubah_pada = now() WHERE produk_id = $1', [s, t]],
    [`INSERT INTO alias_produk (alias_key, produk_id) SELECT key, $2 FROM produk WHERE id = $1
      ON CONFLICT (alias_key) DO UPDATE SET produk_id = EXCLUDED.produk_id, diubah_pada = now()`, [s, t]],
    [`INSERT INTO stok (produk_id, toko_kode, qty) SELECT $2, toko_kode, qty FROM stok WHERE produk_id = $1
      ON CONFLICT (produk_id, toko_kode) DO UPDATE SET qty = stok.qty + EXCLUDED.qty, diubah_pada = now()`, [s, t]],
    ['UPDATE stok_mutasi SET produk_id = $2 WHERE produk_id = $1', [s, t]],
    ['UPDATE stok_opname SET produk_id = $2 WHERE produk_id = $1', [s, t]],
    ['UPDATE stok_keluar SET produk_id = $2 WHERE produk_id = $1', [s, t]],
    ['UPDATE stok_pindah SET produk_id = $2 WHERE produk_id = $1', [s, t]],
    ['DELETE FROM produk WHERE id = $1', [s]],
    ["INSERT INTO master_log (aksi, detail) VALUES ('gabung_produk', $1::jsonb)", [detail]],
  ]);
  return { ok: true, dari: src.nama, ke: dst.nama };
}

export async function setAktif(q, tx, produkId, aktif) {
  const id = Number(produkId);
  const rows = await q('SELECT nama FROM produk WHERE id = $1', [id]);
  if (!rows.length) throw Object.assign(new Error('Produk tidak ditemukan.'), { status: 404 });
  await tx([
    ['UPDATE produk SET aktif = $2 WHERE id = $1', [id, Boolean(aktif)]],
    ['INSERT INTO master_log (aksi, detail) VALUES ($1, $2::jsonb)',
      [aktif ? 'aktifkan_produk' : 'arsip_produk', JSON.stringify({ id, nama: rows[0].nama })]],
  ]);
  return { ok: true };
}

// ---------- master toko ----------
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

// Kode toko dibuat otomatis (A, B, C, ... lalu T27, T28) dan tidak pernah berubah, supaya riwayat tetap tersambung.
function kodeBerikut(ada) {
  for (let i = 0; i < 26; i++) {
    const k = String.fromCharCode(65 + i);
    if (!ada.has(k)) return k;
  }
  for (let i = 27; ; i++) if (!ada.has('T' + i)) return 'T' + i;
}

export async function tambahToko(q, tx, nama) {
  const n = String(nama ?? '').trim();
  if (!n || n.length > 60) throw bad('Nama toko wajib diisi (maks 60 huruf).');
  const rows = await q('SELECT kode, nama, urutan FROM toko');
  if (rows.some((r) => r.nama.toLowerCase() === n.toLowerCase())) throw bad('Nama toko itu sudah dipakai.');
  const kode = kodeBerikut(new Set(rows.map((r) => r.kode)));
  const urutan = Math.max(0, ...rows.map((r) => Number(r.urutan))) + 1;
  await tx([
    ['INSERT INTO toko (kode, nama, aktif, urutan) VALUES ($1, $2, true, $3)', [kode, n, urutan]],
    ["INSERT INTO master_log (aksi, detail) VALUES ('tambah_toko', $1::jsonb)", [JSON.stringify({ kode, nama: n })]],
  ]);
  return { ok: true, kode, nama: n };
}

// Ubah nama dan/atau arsipkan/aktifkan toko. Toko yang masih punya stok tidak bisa diarsipkan.
export async function ubahToko(q, tx, kode, { nama, aktif } = {}) {
  const rows = await q('SELECT kode, nama, aktif FROM toko');
  const cur = rows.find((r) => r.kode === kode);
  if (!cur) throw bad('Toko tidak ditemukan.', 404);
  const stmts = [];
  if (nama !== undefined) {
    const n = String(nama).trim();
    if (!n || n.length > 60) throw bad('Nama toko wajib diisi (maks 60 huruf).');
    if (rows.some((r) => r.kode !== kode && r.nama.toLowerCase() === n.toLowerCase())) throw bad('Nama toko itu sudah dipakai.');
    stmts.push(['UPDATE toko SET nama = $2 WHERE kode = $1', [kode, n]]);
  }
  if (aktif !== undefined && Boolean(aktif) !== cur.aktif) {
    if (!aktif) {
      if (rows.filter((r) => r.aktif && r.kode !== kode).length === 0) throw bad('Minimal harus ada satu toko aktif.');
      const [{ sisa }] = await q('SELECT COALESCE(SUM(ABS(qty)), 0) AS sisa FROM stok WHERE toko_kode = $1', [kode]);
      if (Number(sisa) > 0) throw bad(`Toko ${cur.nama} masih punya stok. Pindahkan atau kosongkan dulu sebelum diarsipkan.`);
    }
    stmts.push(['UPDATE toko SET aktif = $2 WHERE kode = $1', [kode, Boolean(aktif)]]);
  }
  if (!stmts.length) return { ok: true };
  stmts.push(["INSERT INTO master_log (aksi, detail) VALUES ('ubah_toko', $1::jsonb)", [JSON.stringify({ kode, dari: cur.nama, nama: nama ?? cur.nama, aktif: aktif ?? cur.aktif })]]);
  await tx(stmts);
  return { ok: true };
}

// Kosongkan semua data transaksi dan produk (dipakai hanya untuk database simulasi).
// Tabel toko dan versi skema tetap; nomor id mulai lagi dari 1.
export async function kosongkanData(tx) {
  await tx([
    [`TRUNCATE pembelian_item, pembelian_revisi, pembelian_batal, pembelian_bayar, pembelian, stok_mutasi, stok_opname, stok_pindah, stok_keluar, stok,
              alias_produk, produk, supplier, master_log RESTART IDENTITY CASCADE`, []],
    ["INSERT INTO master_log (aksi, detail) VALUES ('kosongkan_data', '{}'::jsonb)", []],
  ]);
  return { ok: true };
}
