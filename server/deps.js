import { put } from '@vercel/blob';
import { makeHandlers } from './handlers.js';
import { getQuery, getTx } from './neon.js';
import { makeEnsureSchema, SCHEMA_HASH } from './migrate.js';

// Token Vercel Blob: nama baku BLOB_READ_WRITE_TOKEN, atau dengan awalan
// (mis. STORAGE_BLOB_READ_WRITE_TOKEN) bila Blob dihubungkan dengan "custom prefix".
function blobToken() {
  if (process.env.BLOB_READ_WRITE_TOKEN) return process.env.BLOB_READ_WRITE_TOKEN;
  const key = Object.keys(process.env).find((k) => k.endsWith('BLOB_READ_WRITE_TOKEN') && process.env[k]);
  return key ? process.env[key] : '';
}

// Handler produksi: Neon untuk data (skema dimigrasi otomatis), Vercel Blob untuk foto.
export const handlers = makeHandlers({
  getQuery,
  getTx,
  putBlob: (path, data, opts) => put(path, data, { ...opts, token: blobToken() }),
  ensureSchema: makeEnsureSchema(getQuery),
  schemaHash: SCHEMA_HASH,
  blobReady: () => Boolean(blobToken()),
});
