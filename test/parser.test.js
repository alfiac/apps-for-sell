import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLine, parseText, normKey } from '../lib/parser.js';

test('parse "nama qty x harga"', () => {
  const r = parseLine('Indomie Goreng 5 x 3500');
  assert.equal(r.error, null);
  assert.equal(r.nama, 'Indomie Goreng');
  assert.equal(r.qty, 5);
  assert.equal(r.harga, 3500);
});

test('parse tanpa x dan harga dengan titik ribuan', () => {
  const r = parseLine('Gula Pasir 2 * 14.000');
  assert.equal(r.error, null);
  assert.equal(r.qty, 2);
  assert.equal(r.harga, 14000);
});

test('qty desimal (1,5 kg)', () => {
  const r = parseLine('Gula 1,5 x 15000');
  assert.equal(r.error, null);
  assert.equal(r.qty, 1.5);
});

test('baris tidak dikenali diberi error, bukan dilewati diam-diam', () => {
  const r = parseLine('Gula 1 kg 15000');
  assert.notEqual(r.error, null);
});

test('parseText mengabaikan baris kosong', () => {
  const rows = parseText('A 1 x 100\n\n  \nB 2 x 200');
  assert.equal(rows.length, 2);
});

test('normKey merapikan kapital dan spasi', () => {
  assert.equal(normKey('  Indomie   GORENG '), 'indomie goreng');
});
