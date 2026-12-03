import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db/index.js';
import { simpanPembelian, listStok, listPembelian, cekProduk } from '../lib/repo.js';
import { parseText } from '../lib/parser.js';

const fresh = () => openDb(':memory:');
const stokOf = (db, nama) => listStok(db).produk.find((p) => p.nama.toLowerCase() === nama.toLowerCase())?.stok;

test('skema membuat toko A dan B', () => {
  const db = fresh();
  assert.deepEqual(listStok(db).toko.map((t) => t.kode), ['A', 'B']);
});

test('skema idempoten: dijalankan dua kali tidak menggandakan toko', () => {
  const db = fresh();
  db.exec("INSERT OR IGNORE INTO toko (kode, nama) VALUES ('A', 'Toko A')");
  assert.equal(db.prepare('SELECT COUNT(*) n FROM toko').get().n, 2);
});

test('produk baru otomatis punya stok 0 di semua toko (trigger)', () => {
  const db = fresh();
  simpanPembelian(db, { tokoKode: 'A', supplier: 'Grosir X', items: parseText('Indomie 5 x 3500') });
  assert.deepEqual(stokOf(db, 'indomie'), { A: 5, B: 0 });
});

test('toko baru otomatis dapat baris stok 0 untuk produk lama (trigger)', () => {
  const db = fresh();
  simpanPembelian(db, { tokoKode: 'A', items: parseText('Indomie 5 x 3500') });
  db.prepare("INSERT INTO toko (kode, nama) VALUES ('C', 'Toko C')").run();
  assert.deepEqual(stokOf(db, 'indomie'), { A: 5, B: 0, C: 0 });
});

test('pembelian ke toko B menambah stok B; nama beda kapital/spasi = produk sama', () => {
  const db = fresh();
  simpanPembelian(db, { tokoKode: 'A', items: parseText('Indomie 5 x 3500') });
  simpanPembelian(db, { tokoKode: 'B', items: parseText('INDOMIE   3 x 3500') });
  assert.equal(listStok(db).produk.length, 1);
  assert.deepEqual(stokOf(db, 'indomie'), { A: 5, B: 3 });
});

test('stok = jumlah stok_mutasi (buku besar konsisten)', () => {
  const db = fresh();
  simpanPembelian(db, { tokoKode: 'A', items: parseText('Gula 2 x 14000\nGula 1,5 x 14000') });
  const sum = db.prepare('SELECT SUM(delta) s FROM stok_mutasi').get().s;
  assert.equal(sum, 3.5);
  assert.equal(stokOf(db, 'gula').A, 3.5);
});

test('relasi: header, item, supplier, nota tersimpan dan total benar', () => {
  const db = fresh();
  const rec = simpanPembelian(db, {
    tanggal: '2026-12-01',
    tokoKode: 'B',
    supplier: 'Grosir Makmur',
    items: parseText('Indomie 5 x 3500\nGula 2 x 14000'),
    nota: { engine: 'tesseract.js@5', confidence: 81.2, ocrText: 'mentah', koreksiText: 'bersih' },
  });
  assert.equal(rec.total, 5 * 3500 + 2 * 14000);
  assert.equal(rec.produkBaru, 2);
  const [row] = listPembelian(db);
  assert.equal(row.supplier, 'Grosir Makmur');
  assert.equal(row.toko, 'B');
  assert.equal(row.jumlah_item, 2);
  const nota = db.prepare('SELECT n.ocr_engine FROM pembelian b JOIN nota_scan n ON n.id = b.nota_id WHERE b.id = ?').get(rec.id);
  assert.equal(nota.ocr_engine, 'tesseract.js@5');
});

test('supplier yang sama tidak digandakan', () => {
  const db = fresh();
  simpanPembelian(db, { tokoKode: 'A', supplier: 'Grosir X', items: parseText('A 1 x 1') });
  simpanPembelian(db, { tokoKode: 'A', supplier: ' grosir  x', items: parseText('B 1 x 1') });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM supplier').get().n, 1);
});

test('baris error ditolak dan database tidak berubah', () => {
  const db = fresh();
  assert.throws(() => simpanPembelian(db, { tokoKode: 'A', items: parseText('Gula 1 kg 15000') }));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pembelian').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM produk').get().n, 0);
});

test('toko tidak dikenal ditolak', () => {
  const db = fresh();
  assert.throws(() => simpanPembelian(db, { tokoKode: 'Z', items: parseText('X 1 x 1') }));
});

test('gagal di tengah transaksi = rollback total', () => {
  const db = fresh();
  // item kedua melanggar CHECK harga_satuan >= 0 setelah validasi dilewati paksa
  const items = [{ nama: 'A', qty: 1, harga: 100, error: null }, { nama: 'B', qty: 1, harga: 100, error: null }];
  db.exec('CREATE TRIGGER boom BEFORE INSERT ON pembelian_item WHEN NEW.nama_di_nota = \'B\' BEGIN SELECT RAISE(ABORT, \'boom\'); END;');
  assert.throws(() => simpanPembelian(db, { tokoKode: 'A', items }), /boom/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pembelian').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM produk').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM stok_mutasi').get().n, 0);
});

test('foreign key aktif: tidak bisa hapus toko yang punya pembelian', () => {
  const db = fresh();
  simpanPembelian(db, { tokoKode: 'A', items: parseText('X 1 x 1') });
  assert.throws(() => db.exec("DELETE FROM toko WHERE kode = 'A'"));
});

test('cekProduk menandai produk lama vs baru', () => {
  const db = fresh();
  simpanPembelian(db, { tokoKode: 'A', items: parseText('Indomie 1 x 1') });
  const r = cekProduk(db, ['indomie', 'Kopi']);
  assert.ok(r[0].produkId);
  assert.equal(r[1].produkId, null);
});
