// Database dan foto lokal untuk `next dev` (bukan untuk produksi):
//   .data/pg           = data utama      (meniru DATABASE_URL)
//   .data/pg-simulasi  = data simulasi   (meniru DATABASE_URL_SIMULASI)
//   .data/foto         = foto nota, dilayani di /dev-foto/<nama>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { makeHandlers } from '@/legacy/server/handlers.js';
import { makeEnsureSchema, SCHEMA_HASH } from '@/legacy/server/migrate.js';
import type { Handlers } from '@/server/http';
import type { Mode } from '@/server/system/mode';

const dataDir = join(process.cwd(), '.data');
export const fotoDir = join(dataDir, 'foto');

export async function bacaFotoLokal(nama: string) {
  const aman = basename(nama);
  try {
    const data = await readFile(join(fotoDir, aman));
    const ext = extname(aman).slice(1).replace('jpg', 'jpeg');
    return { data, type: `image/${ext || 'jpeg'}` };
  } catch {
    return null;
  }
}

export async function buatHandlersLokal(): Promise<Record<Mode, Handlers>> {
  await mkdir(fotoDir, { recursive: true });
  const env = {
    APP_TOKEN: process.env.APP_TOKEN ?? '',
    MASTER_PASSWORD: process.env.MASTER_PASSWORD ?? 'master-lokal',
    DATABASE_URL_SIMULASI: 'lokal',
  };
  const buat = (nama: string, simulasi: boolean) => {
    const pg = new PGlite(join(dataDir, nama));
    const q = async (text: string, params: unknown[] = []) => (await pg.query(text, params)).rows;
    const tx = (statements: [string, unknown[]?][]) =>
      pg.transaction(async (t) => {
        for (const [text, params] of statements) await t.query(text, params ?? []);
      });
    return makeHandlers({
      getQuery: () => q,
      getTx: () => tx,
      putBlob: async (path: string, data: Buffer) => {
        const name = `${randomUUID()}${extname(path)}`;
        await writeFile(join(fotoDir, name), data);
        return { url: `/dev-foto/${name}` };
      },
      env,
      ensureSchema: makeEnsureSchema(() => q),
      schemaHash: SCHEMA_HASH,
      blobReady: () => true,
      simulasi,
      fotoPrefix: simulasi ? 'simulasi/' : '',
    }) as Handlers;
  };
  return { utama: buat('pg', false), simulasi: buat('pg-simulasi', true) };
}
