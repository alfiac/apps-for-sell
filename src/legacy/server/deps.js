import { put, get } from '@vercel/blob';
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

// Kredensial Blob: token baca-tulis (cara lama), atau BLOB_STORE_ID + OIDC dari Vercel (cara baru,
// dipakai saat store dihubungkan lewat Storage). Tanpa token, SDK memakai OIDC + BLOB_STORE_ID otomatis.
const auth = () => (blobToken() ? { token: blobToken() } : {});
const caraAuth = () => (blobToken() ? 'token' : process.env.BLOB_STORE_ID ? 'oidc' : null);

// Store bisa Private (disarankan) atau Public. Coba private dulu; bila store public menolak, pakai public.
let aksesStore = process.env.BLOB_ACCESS === 'public' ? 'public' : null;
async function putBlob(path, data, opts) {
  const coba = async (access) => ({ ...(await put(path, data, { ...opts, access, ...auth() })), access });
  if (aksesStore) return coba(aksesStore);
  try {
    const r = await coba('private');
    aksesStore = 'private';
    return r;
  } catch (err) {
    if (!/access|private|public/i.test(String(err?.message))) throw err;
    const r = await coba('public');
    aksesStore = 'public';
    return r;
  }
}

async function getBlob(url) {
  const r = await get(url, { access: 'private', ...auth() });
  if (!r || r.statusCode !== 200) return null;
  return { stream: r.stream, contentType: r.blob.contentType, size: r.blob.size };
}

// Dua set handler dengan kode yang sama:
// - utama   : data asli (DATABASE_URL), foto di nota/...
// - simulasi: database terpisah (DATABASE_URL_SIMULASI, mis. branch Neon), foto di simulasi/nota/...
function buat(envName, simulasi) {
  const q = () => getQuery(envName);
  return makeHandlers({
    getQuery: q,
    getTx: () => getTx(envName),
    putBlob,
    getBlob,
    ensureSchema: makeEnsureSchema(q),
    schemaHash: SCHEMA_HASH,
    blobReady: () => Boolean(caraAuth()),
    blobAuth: caraAuth,
    simulasi,
    fotoPrefix: simulasi ? 'simulasi/' : '',
  });
}

export const handlers = buat('DATABASE_URL', false);
export const handlersSimulasi = buat('DATABASE_URL_SIMULASI', true);
export const simulasiSiap = () => Boolean(process.env.DATABASE_URL_SIMULASI);
