// Database dan foto lokal untuk `npm run dev` (Vite). Tidak dipakai di produksi.
//   .data/pg           = data utama      (meniru DATABASE_URL)
//   .data/pg-simulasi  = data simulasi   (meniru DATABASE_URL_SIMULASI)
//   .data/foto         = foto nota, dilayani di /dev-foto/<nama>
import { mkdirSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { makeHandlers } from '../legacy/server/handlers.js';
import { makeEnsureSchema, SCHEMA_HASH } from '../legacy/server/migrate.js';

export function buatHandlersLokal(root) {
  const dataDir = join(root, '.data');
  const fotoDir = join(dataDir, 'foto');
  mkdirSync(dataDir, { recursive: true });
  const env = {
    APP_TOKEN: process.env.APP_TOKEN ?? '',
    MASTER_PASSWORD: process.env.MASTER_PASSWORD ?? 'master-lokal',
    DATABASE_URL_SIMULASI: 'lokal',
  };
  const buat = (nama, simulasi) => {
    const pg = new PGlite(join(dataDir, nama));
    const q = async (text, params = []) => (await pg.query(text, params)).rows;
    const tx = (statements) => pg.transaction(async (t) => { for (const [text, params] of statements) await t.query(text, params ?? []); });
    return makeHandlers({
      getQuery: () => q,
      getTx: () => tx,
      putBlob: async (path, data) => {
        await mkdir(fotoDir, { recursive: true });
        const name = `${randomUUID()}${extname(path)}`;
        await writeFile(join(fotoDir, name), data);
        return { url: `/dev-foto/${name}` };
      },
      env,
      ensureSchema: makeEnsureSchema(() => q),
      schemaHash: SCHEMA_HASH,
      blobReady: () => process.env.BLOB_OFF !== '1', // BLOB_OFF=1 untuk mensimulasikan Blob belum diatur
      simulasi,
      fotoPrefix: simulasi ? 'simulasi/' : '',
    });
  };
  async function bacaFoto(nama) {
    try {
      const aman = basename(nama);
      const data = await readFile(join(fotoDir, aman));
      return { data, type: `image/${extname(aman).slice(1).replace('jpg', 'jpeg') || 'jpeg'}` };
    } catch {
      return null;
    }
  }
  return { utama: buat('pg', false), simulasi: buat('pg-simulasi', true), bacaFoto };
}
