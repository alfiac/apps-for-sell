import { put } from '@vercel/blob';
import { makeHandlers } from './handlers.js';
import { getQuery, getTx } from './neon.js';
import { makeEnsureSchema, SCHEMA_HASH } from './migrate.js';

// Handler produksi: Neon untuk data (skema dimigrasi otomatis), Vercel Blob untuk foto.
export const handlers = makeHandlers({
  getQuery,
  getTx,
  putBlob: put,
  ensureSchema: makeEnsureSchema(getQuery),
  schemaHash: SCHEMA_HASH,
  blobReady: () => Boolean(process.env.BLOB_READ_WRITE_TOKEN),
});
