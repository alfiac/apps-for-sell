// Tipe core.d.ts harus cocok dengan perilaku core.js.
// - Bagian runtime: hasil fungsi dicek punya bentuk yang dijanjikan tipenya.
// - Bagian tipe: dicek oleh `tsc --noEmit` (npm run build). Baris @ts-expect-error gagal dikompilasi
//   bila tipe kembali longgar (any), jadi tes ini juga menjaga core.d.ts tetap ketat.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  parseLine, parseQtyLine, parseDiskon, rowsFromLinesDetail, summarizeRows, validateRow, cekHarga, cariSelisih,
  bestMatch, emptyDb, applyPurchase, ensureStok, detailProduk, rekapPengeluaran, kartuStok, buildKeluarPayload,
  validateBatalPayload, TOKO_KODE, SEBAB_KELUAR, barisRagu, daftarRagu, confBarisPakai, koreksiDariRows, saranKoreksi,
  validatePayload, seriHarga, jalurGrafik,
} from '../src/legacy/core.js';
import type {
  SeriHarga, TitikHarga,
  KoreksiAngka, KoreksiTersimpan, PetaKoreksi,
  BarisNota, CekHargaHasil, DbInti, HasilBaris, RingkasanBaris, SaranSelisih, StatusBarisNota, TokoKode,
} from '../src/legacy/core.js';
import type { Db, Pembelian } from '../src/lib/store';
import type { Row, StatusBaris } from '../src/lib/nota';

// Pembantu: lolos kompilasi hanya bila A dan B persis sama.
type Sama<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
const pastikan = <T extends true>(_: T) => _;

// tipe di src/lib memakai tipe core, bukan salinan yang bisa berbeda
pastikan<Sama<Row, BarisNota>>(true);
pastikan<Sama<StatusBaris, StatusBarisNota>>(true);
// Db di store harus bisa dioper ke fungsi core tanpa cast
const dbStore = null as unknown as Db;
const _dbInti: DbInti = dbStore;
void _dbInti;
pastikan<Sama<ReturnType<typeof parseLine>, HasilBaris | null>>(true);
// keyakinan OCR per baris tabel
pastikan<Sama<BarisNota['conf'], number | undefined>>(true);
pastikan<Sama<ReturnType<typeof barisRagu>, boolean>>(true);
pastikan<Sama<ReturnType<typeof daftarRagu>, number[]>>(true);
pastikan<Sama<ReturnType<typeof confBarisPakai>, number | null>>(true);
// koreksi angka per supplier
pastikan<Sama<BarisNota['asli'], { qty: string; harga: string } | undefined>>(true);
pastikan<Sama<ReturnType<typeof koreksiDariRows>, KoreksiAngka[]>>(true);
pastikan<Sama<ReturnType<typeof saranKoreksi>, KoreksiTersimpan[]>>(true);
// grafik riwayat harga di detail produk
pastikan<Sama<ReturnType<typeof seriHarga>, SeriHarga>>(true);
pastikan<Sama<SeriHarga['titik'][number], TitikHarga>>(true);
pastikan<Sama<ReturnType<typeof jalurGrafik>['pos'], { x: number; y: number }[]>>(true);
pastikan<Sama<Db['koreksi'], PetaKoreksi>>(true);
const _vk = validatePayload({});
if (_vk.ok) { const _k: KoreksiAngka[] = _vk.value.koreksi; void _k; }

test('parseLine: hasil sukses dan gagal dibedakan lewat error', () => {
  const ok = parseLine('Indomie Goreng 5 x 3.500');
  assert.ok(ok);
  if (ok.error === null) {
    // setelah dipersempit, qty dan harga pasti angka
    const total: number = ok.qty * ok.harga;
    assert.equal(total, 17500);
  } else assert.fail('seharusnya terbaca');
  const gagal = parseLine('TOKO MAKMUR JAYA');
  assert.ok(gagal);
  assert.equal(typeof gagal.error, 'string');
  assert.equal(gagal.qty, null);
  assert.equal(parseLine('   '), null);
  // @ts-expect-error qty bisa null sebelum error dicek
  const _x: number = gagal.qty;
  void _x;
});

test('parseQtyLine dan parseDiskon: bentuk hasil', () => {
  const q = parseQtyLine('5 x 3.500 17.500');
  assert.deepEqual(q, { qty: 5, harga: 3500, subtotal: 17500 });
  assert.deepEqual(parseQtyLine('2 KG @ 14.000'), { qty: 2, harga: 14000, subtotal: null });
  const d1 = parseDiskon('DISKON -1.000');
  const d2 = parseDiskon('DISC 10%');
  assert.deepEqual(d1, { rupiah: 1000 });
  assert.deepEqual(d2, { persen: 10 });
  assert.equal(parseDiskon('Indomie 5 x 3.500'), null);
});

test('rowsFromLinesDetail: baris tabel berisi teks, status sejajar dengan baris', () => {
  const lines = ['TOKO MAKMUR', 'Gula Pasir 1kg', '2 x 14.000 28.000', 'Teh Celup 3 x 5.000', 'TOTAL 43.000'];
  const { rows, status } = rowsFromLinesDetail(lines, {}, { yatim: true });
  assert.equal(status.length, lines.length);
  for (const r of rows) {
    for (const k of ['teks', 'nama', 'qty', 'harga'] as const) assert.equal(typeof r[k], 'string');
  }
  assert.deepEqual(rows.map((r) => [r.nama, r.qty, r.harga]), [['Gula Pasir 1kg', '2', '14000'], ['Teh Celup', '3', '5000']]);
  const jenis: (StatusBarisNota['jenis'] | null)[] = status.map((s) => s?.jenis ?? null);
  assert.deepEqual(jenis, ['lain', 'nama', 'qty', 'satu', 'lain']);
  assert.equal(status[1]?.pasang, 2);
});

test('summarizeRows dan validateRow: bentuk sesuai tipe', () => {
  const rows = [{ nama: 'Gula', qty: '2', harga: '14.000' }, { nama: '', qty: '', harga: '' }];
  const s: RingkasanBaris = summarizeRows(rows, '30.000');
  assert.deepEqual(s, { total: 28000, errors: 1, totalNota: 30000, selisih: 2000 });
  assert.deepEqual(summarizeRows(rows.slice(0, 1), ''), { total: 28000, errors: 0, totalNota: null, selisih: null });
  const err = validateRow(rows[1]);
  assert.deepEqual(Object.keys(err).sort(), ['harga', 'nama', 'qty']);
  // @ts-expect-error kunci galat hanya nama, qty, harga
  void err.supplier;
});

test('cekHarga dan cariSelisih: hasil bertipe, tanpa cast', () => {
  const db = emptyDb() as DbInti;
  applyPurchase(db, { tanggal: '2026-12-01', supplier: 'Grosir A', tokoSimpan: 'A', items: [{ nama: 'Gula', qty: 2, harga: 14000 }] });
  const produk = Object.values(db.produk)[0];
  const c: CekHargaHasil = cekHarga(db.pembelian, produk, 16000, { batasPersen: 10 });
  assert.equal(c.terakhir, 14000);
  assert.deepEqual(c.naik, { dari: 14000, persen: 14.3 });
  assert.equal(c.termurah?.supplier, 'Grosir A');
  assert.deepEqual(cekHarga(db.pembelian, null, 16000), { terakhir: null, termurah: null, naik: null, turun: null, salahBaca: null });

  const saran: SaranSelisih[] = cariSelisih([{ nama: 'Gula', qty: '2', harga: '14000' }], 14000);
  assert.equal(saran[0].jenis, 'qty');
  const s0 = saran[0];
  if (s0.jenis === 'qty') assert.equal(s0.nilai + s0.i, 3); // nilai dan i pasti angka untuk jenis qty
  assert.equal(saran.at(-1)?.jenis, 'terlewat');
});

test('bestMatch, detailProduk, rekapPengeluaran, kartuStok: bentuk hasil', () => {
  const m = bestMatch('Indomie Gorng', [{ nama: 'Indomie Goreng', key: 'indomie goreng' }]);
  assert.equal(m?.nama, 'Indomie Goreng');
  assert.ok(m && m.score > 0.9 && m.score < 1);

  const pembelian: Pembelian[] = [{
    id: 1, clientId: null, tanggal: '2026-12-02', supplier: 'B', tokoSimpan: 'B', total: 7000, totalNota: null,
    items: [{ produkId: 9, nama: 'Teh', qty: 2, harga: 3500 }],
  }];
  const d = detailProduk(pembelian, { id: 9, key: 'teh' });
  assert.equal(d.hargaTerakhir, 3500);
  assert.equal(d.riwayat[0].toko, 'B');
  const r = rekapPengeluaran(pembelian, null, null);
  assert.equal(r.perToko.B, 7000);
  assert.equal(r.perSupplier[0].nota, 1);

  const kartu = kartuStok([{ id: 1, toko: 'A', delta: '5', ket: 'beli' }, { id: 2, toko: 'B', delta: 2, ket: 'pindah' }]);
  assert.deepEqual(kartu.map((k) => [k.id, k.ket, k.delta, k.saldo]), [[1, 'beli', 5, 5], [2, 'pindah', 2, 7]]);
});

test('konstanta toko dan sebab keluar, payload, validasi', () => {
  const toko: readonly TokoKode[] = TOKO_KODE;
  assert.deepEqual([...toko], ['A', 'B']);
  assert.deepEqual([...SEBAB_KELUAR], ['rusak', 'hilang', 'lainnya']);
  const p = buildKeluarPayload({ clientId: 'klien-12345', nama: ' Gula ', tokoKode: 'A', qty: 1, sebab: 'rusak' });
  assert.equal(p.type, 'keluar');
  assert.equal(p.nama, 'Gula');
  // @ts-expect-error sebab hanya rusak / hilang / lainnya
  buildKeluarPayload({ clientId: 'klien-12345', nama: 'Gula', tokoKode: 'A', qty: 1, sebab: 'dicuri' });
  // @ts-expect-error toko hanya A atau B
  ensureStok(emptyDb(), 1).C;

  const v = validateBatalPayload({ clientId: 'klien-12345', pembelianId: '7', alasan: 'salah input' });
  if (v.ok) assert.equal(v.value.pembelianId, 7);
  else assert.fail(v.error);
  const g = validateBatalPayload({ clientId: 'x' });
  assert.equal(g.ok, false);
  if (!g.ok) assert.equal(typeof g.error, 'string');
});
