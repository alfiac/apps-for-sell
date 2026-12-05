import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { migrate, makeEnsureSchema, SCHEMA_HASH, splitSql } from '../src/legacy/server/migrate.js';
import { SCHEMA_SQL } from '../src/legacy/server/schema.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';

const schemaFile = (await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const pgQuery = (pg) => async (t, p = []) => (await pg.query(t, p)).rows;

test('server/schema.js sama dengan db/schema.sql (jalankan npm run gen-schema bila gagal)', () => {
  assert.equal(SCHEMA_SQL, schemaFile);
});

test('migrasi di database kosong, lalu dilewati bila skema tidak berubah', async () => {
  const q = pgQuery(new PGlite());
  assert.deepEqual(await migrate(q), { migrated: true, hash: SCHEMA_HASH });
  assert.deepEqual(await migrate(q), { migrated: false, hash: SCHEMA_HASH });
  const t = await q("SELECT count(*)::int n FROM information_schema.tables WHERE table_name IN ('alias_produk','stok_opname','pembelian_revisi')");
  assert.equal(t[0].n, 3);
});

test('migrasi database versi lama (v0.2) menambah kolom dan tabel baru tanpa menghapus data', async () => {
  const pg = new PGlite();
  const q = pgQuery(pg);
  const v02 = schemaFile.slice(0, schemaFile.indexOf('-- ---------- v0.3'));
  await pg.exec(v02);
  await q("INSERT INTO produk (nama, key) VALUES ('Indomie', 'indomie')");
  await migrate(q);
  const cols = await q("SELECT column_name FROM information_schema.columns WHERE table_name = 'pembelian' AND column_name IN ('ocr','ocr_gt','total_nota')");
  assert.equal(cols.length, 3);
  assert.equal((await q('SELECT count(*)::int n FROM produk'))[0].n, 1);
});

test('ensureSchema hanya migrasi sekali per instance, dan mencoba lagi bila gagal', async () => {
  const pg = new PGlite();
  let calls = 0;
  let fail = true;
  const q = async (t, p) => {
    calls++;
    if (fail) { fail = false; throw new Error('koneksi putus'); }
    return (await pg.query(t, p)).rows;
  };
  const ensure = makeEnsureSchema(() => q);
  await assert.rejects(ensure());
  await ensure();
  const after = calls;
  await ensure();
  assert.equal(calls, after, 'tidak ada query tambahan setelah berhasil');
});

test('splitSql memisah statement dan membuang komentar', () => {
  const parts = splitSql('-- a\nCREATE TABLE x (a int);\n\n-- b\nINSERT INTO x VALUES (1);\n');
  assert.deepEqual(parts, ['CREATE TABLE x (a int)', 'INSERT INTO x VALUES (1)']);
});

test('health: ok bila database tersambung, 503 bila DATABASE_URL belum diatur', async () => {
  const pg = new PGlite();
  const q = pgQuery(pg);
  const h = makeHandlers({
    getQuery: () => q, putBlob: async () => ({}), ensureSchema: makeEnsureSchema(() => q), schemaHash: SCHEMA_HASH,
    env: { APP_TOKEN: 'x', VERCEL_GIT_COMMIT_SHA: 'abcdef1234567' },
  });
  const r = await h.healthHandler();
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.deepEqual(body, { ok: true, commit: 'abcdef1', db: 'ok', skema: SCHEMA_HASH, blob: false, token: true, master: false, mode: 'utama', simulasi: false });

  const h2 = makeHandlers({
    getQuery: () => { throw new Error('DATABASE_URL belum di-set di environment.'); }, putBlob: async () => ({}), env: {},
  });
  const r2 = await h2.healthHandler();
  assert.equal(r2.status, 503);
  assert.equal((await r2.json()).db, 'belum diatur');
});

test('handler lain menjalankan migrasi otomatis sebelum query pertama', async () => {
  const pg = new PGlite(); // kosong, tanpa skema
  const q = pgQuery(pg);
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), ensureSchema: makeEnsureSchema(() => q), env: {} });
  const r = await h.getStateHandler(new Request('https://t/api/state'));
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).produk, []);
});
