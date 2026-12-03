// Koneksi SQLite memakai modul bawaan Node (`node:sqlite`, Node >= 22.13).
// Tanpa dependency native, jadi tidak perlu compile better-sqlite3.
// Hanya boleh di-import dari kode server (route handler / server component).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SCHEMA } from './schema.js';

export const DEFAULT_DB_PATH = process.env.KULAK_DB_PATH || join(process.cwd(), 'data', 'kulak.db');

// Buka database dan jalankan skema (idempoten: aman dijalankan berulang).
export function openDb(path = DEFAULT_DB_PATH) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return db;
}

// Satu koneksi bersama per proses server (disimpan di globalThis agar
// hot-reload `next dev` tidak membuka koneksi baru terus-menerus).
export function getDb() {
  globalThis.__kulakDb ??= openDb();
  return globalThis.__kulakDb;
}

// Jalankan fn di dalam transaksi; rollback otomatis bila error.
export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
