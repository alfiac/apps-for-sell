import { validatePayload, validateEditPayload, validateOpnamePayload } from '../core.js';
import { savePembelian, getState, editPembelian, saveOpname, getRevisi } from './repo.js';
import { json, checkToken, serverError } from './http.js';

const MAX_FOTO_BYTES = 4 * 1024 * 1024; // batas body fungsi Vercel ~4.5 MB
const FOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// deps: { getQuery: () => q, putBlob: (path, data, opts) => Promise<{url}>, env }
export function makeHandlers(deps) {
  const env = deps.env ?? process.env;

  async function getStateHandler(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    try {
      return json(await getState(deps.getQuery()));
    } catch (err) {
      return serverError(err);
    }
  }

  async function postPembelian(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Body harus JSON.' }, 400);
    }
    const v = validatePayload(body);
    if (!v.ok) return json({ error: v.error }, 400);
    try {
      const r = await savePembelian(deps.getQuery(), v.value);
      return json(r, r.duplikat ? 200 : 201);
    } catch (err) {
      return serverError(err);
    }
  }

  async function postFoto(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const type = (request.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!FOTO_TYPES.has(type)) return json({ error: 'Foto harus JPEG, PNG, atau WebP.' }, 415);
    const buf = Buffer.from(await request.arrayBuffer());
    if (buf.length === 0) return json({ error: 'Foto kosong.' }, 400);
    if (buf.length > MAX_FOTO_BYTES) return json({ error: 'Foto terlalu besar (maks 4 MB).' }, 413);
    try {
      const ext = type.split('/')[1].replace('jpeg', 'jpg');
      const blob = await deps.putBlob(`nota/${new Date().toISOString().slice(0, 10)}.${ext}`, buf, {
        access: 'public',
        contentType: type,
        addRandomSuffix: true,
      });
      return json({ url: blob.url }, 201);
    } catch (err) {
      return serverError(err);
    }
  }


  async function readJson(request) {
    try { return await request.json(); } catch { return undefined; }
  }

  async function postEdit(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const body = await readJson(request);
    if (body === undefined) return json({ error: 'Body harus JSON.' }, 400);
    const v = validateEditPayload(body);
    if (!v.ok) return json({ error: v.error }, 400);
    try {
      const r = await editPembelian(deps.getQuery(), v.value);
      if (r.notFound) return json({ error: 'Pembelian tidak ditemukan di server.' }, 404);
      return json(r, r.duplikat ? 200 : 201);
    } catch (err) {
      return serverError(err);
    }
  }

  async function postOpname(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const body = await readJson(request);
    if (body === undefined) return json({ error: 'Body harus JSON.' }, 400);
    const v = validateOpnamePayload(body);
    if (!v.ok) return json({ error: v.error }, 400);
    try {
      const r = await saveOpname(deps.getQuery(), v.value);
      return json(r, r.duplikat ? 200 : 201);
    } catch (err) {
      return serverError(err);
    }
  }

  async function getRevisiHandler(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const id = Number(new URL(request.url).searchParams.get('pembelianId'));
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'pembelianId tidak valid.' }, 400);
    try {
      return json({ revisi: await getRevisi(deps.getQuery(), id) });
    } catch (err) {
      return serverError(err);
    }
  }

  return { getStateHandler, postPembelian, postFoto, postEdit, postOpname, getRevisiHandler };
}
