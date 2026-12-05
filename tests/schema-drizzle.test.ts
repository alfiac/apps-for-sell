// Invarian: skema Drizzle (src/server/db/schema.ts) harus sama dengan db/schema.sql.
// Dicek di PGlite: daftar tabel dan kolom di Postgres dibandingkan dengan definisi Drizzle.
import { test, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { schema } from '../src/server/db/schema';

test('drizzle schema mengikuti db/schema.sql (tabel dan kolom)', async () => {
  const pg = new PGlite();
  const sqlFile = await readFile(join(process.cwd(), 'db', 'schema.sql'), 'utf8');
  await pg.exec(sqlFile);

  const { rows } = await pg.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public' ORDER BY table_name, column_name`,
  );
  const fisik = new Map<string, string[]>();
  for (const r of rows) fisik.set(r.table_name, [...(fisik.get(r.table_name) ?? []), r.column_name]);

  const drizzle = new Map<string, string[]>();
  for (const table of Object.values(schema)) {
    const cfg = getTableConfig(table);
    drizzle.set(cfg.name, cfg.columns.map((c) => c.name).sort());
  }

  expect([...drizzle.keys()].sort()).toEqual([...fisik.keys()].sort());
  for (const [nama, kolom] of fisik) {
    expect(drizzle.get(nama), `kolom tabel ${nama}`).toEqual(kolom);
  }
  await pg.close();
});
