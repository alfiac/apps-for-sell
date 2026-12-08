// Drizzle schema. HARUS identik dengan db/schema.sql (nama tabel, kolom, tipe, dan constraint utama).
// Diuji oleh tests/schema-drizzle.test.ts: setiap kolom di sini dicocokkan dengan hasil db/schema.sql di PGlite.
// Penulisan (SAVE/EDIT/OPNAME/PINDAH/BATAL) tetap SQL mentah lewat `sql` di repo, bukan query builder.
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

const idBigserial = () => bigserial('id', { mode: 'number' }).primaryKey();
const dibuatPada = () => timestamp('dibuat_pada', { withTimezone: true }).notNull().defaultNow();
const qty = (name: string) => numeric(name, { precision: 14, scale: 3, mode: 'number' });
const uang = (name: string) => numeric(name, { precision: 14, scale: 2, mode: 'number' });

export const toko = pgTable(
  'toko',
  {
    kode: text('kode').primaryKey(),
    nama: text('nama').notNull(),
    aktif: boolean('aktif').notNull().default(true),
    urutan: integer('urutan').notNull().default(0),
  },
);

export const produk = pgTable('produk', {
  id: idBigserial(),
  nama: text('nama').notNull(),
  key: text('key').notNull().unique(),
  dibuatPada: dibuatPada(),
  aktif: boolean('aktif').notNull().default(true),
  // v0.15: satuan dasar stok dan satu kemasan besar (1 dus = 40 bks)
  satuan: text('satuan'),
  kemasan: text('kemasan'),
  isi: qty('isi'),
}, (t) => [
  check('produk_isi_check', sql`${t.isi} IS NULL OR ${t.isi} > 1`),
]);

export const stok = pgTable(
  'stok',
  {
    produkId: bigint('produk_id', { mode: 'number' }).notNull().references(() => produk.id, { onDelete: 'cascade' }),
    tokoKode: text('toko_kode').notNull().references(() => toko.kode),
    qty: qty('qty').notNull().default(0),
    diubahPada: timestamp('diubah_pada', { withTimezone: true }).notNull().defaultNow(),
    minQty: qty('min_qty'),
  },
  (t) => [primaryKey({ columns: [t.produkId, t.tokoKode] })],
);

export const supplier = pgTable('supplier', {
  id: idBigserial(),
  nama: text('nama').notNull(),
  key: text('key').notNull().unique(),
  dibuatPada: dibuatPada(),
});

export const pembelian = pgTable(
  'pembelian',
  {
    id: idBigserial(),
    clientId: text('client_id').notNull().unique(),
    tanggal: date('tanggal', { mode: 'string' }).notNull(),
    supplier: text('supplier').notNull().default(''),
    tokoKode: text('toko_kode').notNull().references(() => toko.kode),
    total: uang('total').notNull(),
    fotoUrl: text('foto_url'),
    rawText: text('raw_text'),
    dibuatPada: dibuatPada(),
    totalNota: uang('total_nota'),
    diubahPada: timestamp('diubah_pada', { withTimezone: true }),
    ocr: jsonb('ocr'),
    ocrGt: jsonb('ocr_gt'),
    supplierId: bigint('supplier_id', { mode: 'number' }).references(() => supplier.id),
    fotoUrls: jsonb('foto_urls'),
    dibatalkanPada: timestamp('dibatalkan_pada', { withTimezone: true }),
    bayar: text('bayar').notNull().default('lunas'),
    jatuhTempo: date('jatuh_tempo', { mode: 'string' }),
    lunasPada: timestamp('lunas_pada', { withTimezone: true }),
  },
  (t) => [
    check('pembelian_bayar_check', sql`${t.bayar} IN ('lunas', 'tempo')`),
    index('pembelian_tanggal_idx').on(t.tanggal),
    index('pembelian_supplier_idx').on(t.supplierId),
  ],
);

export const pembelianItem = pgTable(
  'pembelian_item',
  {
    id: idBigserial(),
    pembelianId: bigint('pembelian_id', { mode: 'number' }).notNull().references(() => pembelian.id, { onDelete: 'cascade' }),
    produkId: bigint('produk_id', { mode: 'number' }).notNull().references(() => produk.id),
    nama: text('nama').notNull(),
    qty: qty('qty').notNull(),
    harga: uang('harga').notNull(),
    teksNota: text('teks_nota'),
    alokasi: jsonb('alokasi'),
  },
  (t) => [
    check('pembelian_item_qty_check', sql`${t.qty} > 0`),
    check('pembelian_item_harga_check', sql`${t.harga} >= 0`),
    index('pembelian_item_pembelian_idx').on(t.pembelianId),
    index('pembelian_item_produk_idx').on(t.produkId),
  ],
);

export const pembelianRevisi = pgTable(
  'pembelian_revisi',
  {
    id: idBigserial(),
    clientId: text('client_id').notNull().unique(),
    pembelianId: bigint('pembelian_id', { mode: 'number' }).notNull().references(() => pembelian.id, { onDelete: 'cascade' }),
    alasan: text('alasan').notNull(),
    sebelum: jsonb('sebelum').notNull(),
    sesudah: jsonb('sesudah').notNull(),
    dibuatPada: dibuatPada(),
  },
  (t) => [index('pembelian_revisi_pembelian_idx').on(t.pembelianId)],
);

export const pembelianBatal = pgTable('pembelian_batal', {
  id: idBigserial(),
  clientId: text('client_id').notNull().unique(),
  pembelianId: bigint('pembelian_id', { mode: 'number' }).notNull().unique().references(() => pembelian.id, { onDelete: 'cascade' }),
  alasan: text('alasan').notNull(),
  dibuatPada: dibuatPada(),
});

// Jejak perubahan status pembayaran nota (v0.14)
export const pembelianBayar = pgTable(
  'pembelian_bayar',
  {
    id: idBigserial(),
    clientId: text('client_id').notNull().unique(),
    pembelianId: bigint('pembelian_id', { mode: 'number' }).notNull().references(() => pembelian.id, { onDelete: 'cascade' }),
    bayar: text('bayar').notNull(),
    jatuhTempo: date('jatuh_tempo', { mode: 'string' }),
    catatan: text('catatan').notNull().default(''),
    dibuatPada: dibuatPada(),
  },
  (t) => [
    check('pembelian_bayar_bayar_check', sql`${t.bayar} IN ('lunas', 'tempo')`),
    index('pembelian_bayar_pembelian_idx').on(t.pembelianId),
  ],
);

export const stokOpname = pgTable(
  'stok_opname',
  {
    id: idBigserial(),
    clientId: text('client_id').notNull().unique(),
    produkId: bigint('produk_id', { mode: 'number' }).notNull().references(() => produk.id, { onDelete: 'cascade' }),
    tokoKode: text('toko_kode').notNull().references(() => toko.kode),
    qtySebelum: qty('qty_sebelum').notNull(),
    qtySesudah: qty('qty_sesudah').notNull(),
    alasan: text('alasan').notNull(),
    dibuatPada: dibuatPada(),
  },
  (t) => [index('stok_opname_waktu_idx').on(t.dibuatPada), index('stok_opname_produk_idx').on(t.produkId)],
);

export const aliasProduk = pgTable(
  'alias_produk',
  {
    aliasKey: text('alias_key').primaryKey(),
    produkId: bigint('produk_id', { mode: 'number' }).notNull().references(() => produk.id, { onDelete: 'cascade' }),
    jumlah: integer('jumlah').notNull().default(1),
    diubahPada: timestamp('diubah_pada', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('alias_produk_produk_idx').on(t.produkId)],
);

export const stokMutasi = pgTable(
  'stok_mutasi',
  {
    id: idBigserial(),
    produkId: bigint('produk_id', { mode: 'number' }).notNull().references(() => produk.id, { onDelete: 'cascade' }),
    tokoKode: text('toko_kode').notNull().references(() => toko.kode),
    delta: qty('delta').notNull(),
    jenis: text('jenis').notNull(),
    refId: bigint('ref_id', { mode: 'number' }),
    dibuatPada: dibuatPada(),
  },
  (t) => [
    check(
      'stok_mutasi_jenis_check',
      sql`${t.jenis} IN ('saldo_awal', 'pembelian', 'edit', 'opname', 'pindah', 'hapus', 'keluar')`,
    ),
    index('stok_mutasi_produk_idx').on(t.produkId, t.dibuatPada),
    index('stok_mutasi_waktu_idx').on(t.dibuatPada),
  ],
);

export const stokPindah = pgTable(
  'stok_pindah',
  {
    id: idBigserial(),
    clientId: text('client_id').notNull().unique(),
    produkId: bigint('produk_id', { mode: 'number' }).notNull().references(() => produk.id, { onDelete: 'cascade' }),
    dariToko: text('dari_toko').notNull().references(() => toko.kode),
    keToko: text('ke_toko').notNull().references(() => toko.kode),
    qty: qty('qty').notNull(),
    alasan: text('alasan').notNull().default(''),
    dibuatPada: dibuatPada(),
  },
  (t) => [
    check('stok_pindah_qty_check', sql`${t.qty} > 0`),
    check('stok_pindah_toko_check', sql`${t.dariToko} <> ${t.keToko}`),
    index('stok_pindah_waktu_idx').on(t.dibuatPada),
  ],
);

export const stokKeluar = pgTable(
  'stok_keluar',
  {
    id: idBigserial(),
    clientId: text('client_id').notNull().unique(),
    produkId: bigint('produk_id', { mode: 'number' }).notNull().references(() => produk.id, { onDelete: 'cascade' }),
    tokoKode: text('toko_kode').notNull().references(() => toko.kode),
    qty: qty('qty').notNull(),
    sebab: text('sebab').notNull(),
    alasan: text('alasan').notNull().default(''),
    dibuatPada: dibuatPada(),
  },
  (t) => [
    check('stok_keluar_qty_check', sql`${t.qty} > 0`),
    check('stok_keluar_sebab_check', sql`${t.sebab} IN ('rusak', 'hilang', 'lainnya')`),
    index('stok_keluar_waktu_idx').on(t.dibuatPada),
    index('stok_keluar_produk_idx').on(t.produkId),
  ],
);

export const masterLog = pgTable('master_log', {
  id: idBigserial(),
  aksi: text('aksi').notNull(),
  detail: jsonb('detail').notNull().default(sql`'{}'::jsonb`),
  dibuatPada: dibuatPada(),
});

export const schema = {
  toko,
  produk,
  stok,
  supplier,
  pembelian,
  pembelianItem,
  pembelianRevisi,
  pembelianBatal,
  pembelianBayar,
  stokOpname,
  aliasProduk,
  stokMutasi,
  stokPindah,
  stokKeluar,
  masterLog,
};

