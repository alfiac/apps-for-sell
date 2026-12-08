import { normKey, validatePayload, validateEditPayload, validateOpnamePayload, validatePindahPayload, validateKeluarPayload, validateBatasPayload, validateBatalPayload, validateBayarPayload, validateSatuanPayload } from '../core.js';
import { savePembelian, getState, editPembelian, saveOpname, getRevisi, getLaporan, savePindah, saveKeluar, getKartuStok, setBatas, setSatuan, batalkanPembelian, simpanBayar } from './repo.js';
import { json, checkToken, serverError } from './http.js';
import { makeMasterToken, verifyMasterToken, checkPassword, listTable, mergeProduk, setAktif, kosongkanData, tambahToko, ubahToko, TABLES } from './master.js';

const MAX_FOTO_BYTES = 4 * 1024 * 1024; // batas body fungsi Vercel ~4.5 MB
const FOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// deps: { getQuery: () => q, putBlob: (path, data, opts) => Promise<{url}>, env }
export function makeHandlers(deps) {
  const env = deps.env ?? process.env;
  // penyimpanan foto siap? produksi: ada BLOB_READ_WRITE_TOKEN; dev/test bisa memaksa lewat deps.blobReady
  const blobSiap = () => (typeof deps.blobReady === 'function' ? deps.blobReady()
    : deps.blobReady !== undefined ? Boolean(deps.blobReady) : Boolean(env.BLOB_READ_WRITE_TOKEN));
  // Koneksi database, dengan migrasi skema otomatis bila tersedia
  const db = async () => {
    if (deps.ensureSchema) await deps.ensureSchema();
    return deps.getQuery();
  };

  // GET /api/health — kondisi server tanpa token (tidak membuka data)
  async function healthHandler() {
    const out = {
      ok: false,
      commit: env.VERCEL_GIT_COMMIT_SHA ? env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) : 'lokal',
      db: 'belum diatur',
      skema: null,
      blob: blobSiap(),
      ...(deps.blobAuth ? { blobAuth: deps.blobAuth() } : {}),
      token: Boolean(env.APP_TOKEN),
      master: Boolean(env.MASTER_PASSWORD),
      mode: deps.simulasi ? 'simulasi' : 'utama',
      simulasi: Boolean(env.DATABASE_URL_SIMULASI),
    };
    try {
      const q = await db();
      await q('SELECT 1');
      out.db = 'ok';
      out.skema = deps.schemaHash ?? null;
      out.ok = true;
    } catch (err) {
      out.db = /DATABASE_URL/.test(String(err?.message)) ? 'belum diatur' : 'tidak bisa terhubung';
      console.error(err);
    }
    return json(out, out.ok ? 200 : 503);
  }

  async function getStateHandler(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    try {
      return json(await getState((await db())));
    } catch (err) {
      return serverError(err);
    }
  }

  // Semua kode toko di payload harus toko yang ada dan masih aktif (master toko).
  async function cekToko(value) {
    const kodes = new Set();
    for (const k of ['tokoSimpan', 'tokoKode', 'dari', 'ke']) if (value[k]) kodes.add(value[k]);
    for (const it of value.items ?? []) for (const k of Object.keys(it.alokasi ?? {})) kodes.add(k);
    for (const k of Object.keys(value.min ?? {})) kodes.add(k);
    if (!kodes.size) return null;
    const rows = await (await db())('SELECT kode FROM toko WHERE aktif AND kode = ANY($1::text[])', [[...kodes]]);
    const ada = new Set(rows.map((r) => r.kode));
    const hilang = [...kodes].filter((k) => !ada.has(k));
    return hilang.length ? json({ error: `Toko tidak dikenal atau sudah diarsipkan: ${hilang.join(', ')}.` }, 400) : null;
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
    { const tolak = await cekToko(v.value).catch(() => null); if (tolak) return tolak; }
    try {
      const r = await savePembelian((await db()), v.value);
      return json(r, r.duplikat ? 200 : 201);
    } catch (err) {
      return serverError(err);
    }
  }

  async function postFoto(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    if (deps.blobReady !== undefined && !blobSiap()) {
      return json({ error: 'Penyimpanan foto belum diatur di Vercel (Storage → Blob). Data pembelian tetap dikirim, foto menyusul.', kode: 'blob_belum_diatur' }, 503);
    }
    const type = (request.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!FOTO_TYPES.has(type)) return json({ error: 'Foto harus JPEG, PNG, atau WebP.' }, 415);
    const buf = Buffer.from(await request.arrayBuffer());
    if (buf.length === 0) return json({ error: 'Foto kosong.' }, 400);
    if (buf.length > MAX_FOTO_BYTES) return json({ error: 'Foto terlalu besar (maks 4 MB).' }, 413);
    try {
      const ext = type.split('/')[1].replace('jpeg', 'jpg');
      const blob = await deps.putBlob(`${deps.fotoPrefix ?? ''}nota/${new Date().toISOString().slice(0, 10)}.${ext}`, buf, {
        access: 'public',
        contentType: type,
        addRandomSuffix: true,
      });
      // store private: foto hanya bisa dibuka lewat server aplikasi (perlu token)
      const url = blob.access === 'private' ? `/api/foto-lihat?u=${encodeURIComponent(blob.url)}` : blob.url;
      return json({ url }, 201);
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
    { const tolak = await cekToko(v.value).catch(() => null); if (tolak) return tolak; }
    try {
      const r = await editPembelian((await db()), v.value);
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
    { const tolak = await cekToko(v.value).catch(() => null); if (tolak) return tolak; }
    try {
      const r = await saveOpname((await db()), v.value);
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
      return json({ revisi: await getRevisi((await db()), id) });
    } catch (err) {
      return serverError(err);
    }
  }

  // POST /api/pindah { clientId, nama, dari, ke, qty, alasan }: pindah stok antar toko
  async function postPindah(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const body = await request.json().catch(() => undefined);
    if (body === undefined) return json({ error: 'Body harus JSON.' }, 400);
    const v = validatePindahPayload(body);
    if (!v.ok) return json({ error: v.error }, 400);
    { const tolak = await cekToko(v.value).catch(() => null); if (tolak) return tolak; }
    try {
      const r = await savePindah(await db(), v.value);
      if (r.notFound) return json({ error: 'Produk belum ada di server.' }, 400);
      return json(r, r.duplikat ? 200 : 201);
    } catch (err) {
      return serverError(err);
    }
  }

  // POST /api/keluar { clientId, nama, tokoKode, qty, sebab, alasan }: barang rusak / hilang
  async function postKeluar(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const body = await request.json().catch(() => undefined);
    if (body === undefined) return json({ error: 'Body harus JSON.' }, 400);
    const v = validateKeluarPayload(body);
    if (!v.ok) return json({ error: v.error }, 400);
    { const tolak = await cekToko(v.value).catch(() => null); if (tolak) return tolak; }
    try {
      const r = await saveKeluar(await db(), v.value);
      if (r.notFound) return json({ error: 'Produk belum ada di server.' }, 400);
      return json(r, r.duplikat ? 200 : 201);
    } catch (err) {
      return serverError(err);
    }
  }

  // GET /api/kartu-stok?nama=...: mutasi satu produk
  async function getKartuStokHandler(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const nama = String(new URL(request.url).searchParams.get('nama') ?? '').trim();
    if (!nama) return json({ error: 'Nama produk wajib diisi.' }, 400);
    try {
      const r = await getKartuStok(await db(), { key: normKey(nama) });
      if (r.notFound) return json({ error: 'Produk belum ada di server.' }, 404);
      return json(r);
    } catch (err) {
      return serverError(err);
    }
  }

  // POST /api/batas { clientId, nama, minA, minB }: batas stok minimum per toko (null = tanpa batas)
  async function postBatas(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const body = await request.json().catch(() => undefined);
    if (body === undefined) return json({ error: 'Body harus JSON.' }, 400);
    const v = validateBatasPayload(body);
    if (!v.ok) return json({ error: v.error }, 400);
    try {
      const r = await setBatas(await db(), v.value);
      if (r.notFound) return json({ error: 'Produk belum ada di server.' }, 400);
      return json(r);
    } catch (err) {
      return serverError(err);
    }
  }

  // POST /api/satuan { clientId, nama, satuan, kemasan, isi }: satuan dasar dan isi per kemasan produk
  async function postSatuan(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const body = await request.json().catch(() => undefined);
    if (body === undefined) return json({ error: 'Body harus JSON.' }, 400);
    const v = validateSatuanPayload(body);
    if (!v.ok) return json({ error: v.error }, 400);
    try {
      const r = await setSatuan(await db(), v.value);
      if (r.notFound) return json({ error: 'Produk belum ada di server.' }, 400);
      return json(r);
    } catch (err) {
      return serverError(err);
    }
  }

  // POST /api/pembelian-batal { clientId, pembelianId, alasan }
  async function postBatal(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const body = await request.json().catch(() => undefined);
    if (body === undefined) return json({ error: 'Body harus JSON.' }, 400);
    const v = validateBatalPayload(body);
    if (!v.ok) return json({ error: v.error }, 400);
    try {
      const r = await batalkanPembelian(await db(), v.value);
      if (r.notFound) return json({ error: 'Pembelian tidak ditemukan di server.' }, 404);
      return json(r, r.duplikat ? 200 : 201);
    } catch (err) {
      return serverError(err);
    }
  }

  // POST /api/pembelian-bayar { clientId, pembelianId, bayar: 'lunas'|'tempo', jatuhTempo?, catatan? }
  async function postBayar(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const body = await request.json().catch(() => undefined);
    if (body === undefined) return json({ error: 'Body harus JSON.' }, 400);
    const v = validateBayarPayload(body);
    if (!v.ok) return json({ error: v.error }, 400);
    try {
      const r = await simpanBayar(await db(), v.value);
      if (r.notFound) return json({ error: 'Pembelian tidak ditemukan di server atau sudah dibatalkan.' }, 404);
      return json(r, r.duplikat ? 200 : 201);
    } catch (err) {
      return serverError(err);
    }
  }

  // POST /api/pembelian-foto { clientId, fotoUrls: [...] } (atau fotoUrl tunggal):
  // pasang foto yang menyusul ke pembelian yang sudah tersimpan
  async function postFotoSusulan(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const b = await request.json().catch(() => null);
    const urls = Array.isArray(b?.fotoUrls) ? b.fotoUrls : typeof b?.fotoUrl === 'string' ? [b.fotoUrl] : [];
    const ok = (u) => typeof u === 'string' && /^(https:\/\/|\/dev-foto\/|\/api\/foto-lihat\?u=)/.test(u);
    if (!b || typeof b.clientId !== 'string' || !urls.length || urls.length > 5 || !urls.every(ok)) {
      return json({ error: 'clientId dan fotoUrls wajib.' }, 400);
    }
    try {
      const rows = await (await db())(
        `UPDATE pembelian
         SET foto_urls = COALESCE(foto_urls, CASE WHEN foto_url IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(foto_url) END) || $2::jsonb,
             foto_url = COALESCE(foto_url, $3)
         WHERE client_id = $1 RETURNING id`,
        [b.clientId, JSON.stringify(urls), urls[0]],
      );
      if (!rows.length) return json({ error: 'Pembelian belum ada di server.' }, 404);
      return json({ id: Number(rows[0].id) });
    } catch (err) {
      return serverError(err);
    }
  }

  // GET /api/foto-lihat?u=<url blob private>: tampilkan foto nota (token aplikasi atau sesi master)
  async function getFotoLihat(request) {
    const bolehMaster = masterSecret() && verifyMasterToken(request.headers.get('x-master-token'), masterSecret());
    if (!bolehMaster) {
      const denied = checkToken(request, env);
      if (denied) return denied;
    }
    const u = new URL(request.url).searchParams.get('u') ?? '';
    let host = '';
    try { host = new URL(u).hostname; } catch { /* abaikan */ }
    if (!host.endsWith('.blob.vercel-storage.com')) return json({ error: 'Alamat foto tidak valid.' }, 400);
    if (!deps.getBlob) return json({ error: 'Penyimpanan foto belum diatur.' }, 503);
    try {
      const f = await deps.getBlob(u);
      if (!f) return json({ error: 'Foto tidak ditemukan.' }, 404);
      return new Response(f.stream, { headers: { 'content-type': f.contentType || 'image/jpeg', 'cache-control': 'private, max-age=86400' } });
    } catch (err) {
      return serverError(err);
    }
  }

  // GET /api/laporan?dari=YYYY-MM-DD&sampai=YYYY-MM-DD
  async function getLaporanHandler(request) {
    const denied = checkToken(request, env);
    if (denied) return denied;
    const p = new URL(request.url).searchParams;
    const tgl = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    try {
      return json(await getLaporan(await db(), { dari: tgl(p.get('dari')), sampai: tgl(p.get('sampai')) }));
    } catch (err) {
      return serverError(err);
    }
  }

  // ---------- master ----------
  const tx = async () => {
    if (deps.ensureSchema) await deps.ensureSchema();
    return deps.getTx();
  };
  const masterSecret = () => env.MASTER_PASSWORD || '';
  function checkMaster(request) {
    if (!masterSecret()) return json({ error: 'Menu master belum diaktifkan. Isi MASTER_PASSWORD di Vercel.' }, 403);
    if (!verifyMasterToken(request.headers.get('x-master-token'), masterSecret())) {
      return json({ error: 'Sesi master berakhir. Masukkan password lagi.' }, 401);
    }
    return null;
  }

  async function postMasterLogin(request) {
    if (!masterSecret()) return json({ error: 'Menu master belum diaktifkan. Isi MASTER_PASSWORD di Vercel.' }, 403);
    const body = await request.json().catch(() => ({}));
    if (!checkPassword(String(body?.password ?? ''), masterSecret())) {
      await new Promise((r) => setTimeout(r, deps.loginDelayMs ?? 800)); // perlambat tebakan password
      return json({ error: 'Password salah.' }, 401);
    }
    return json({ token: makeMasterToken(masterSecret()), simulasi: Boolean(deps.simulasi), tabel: Object.entries(TABLES).map(([id, t]) => ({ id, label: t.label })) });
  }

  async function getMasterTable(request) {
    const denied = checkMaster(request);
    if (denied) return denied;
    const p = new URL(request.url).searchParams;
    try {
      return json(await listTable(await db(), p.get('tabel'), { page: p.get('page'), limit: p.get('limit'), cari: p.get('cari') }));
    } catch (err) {
      if (err.status) return json({ error: err.message }, err.status);
      return serverError(err);
    }
  }

  async function postMasterAction(request) {
    const denied = checkMaster(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    if (!body) return json({ error: 'Body harus JSON.' }, 400);
    try {
      if (body.aksi === 'gabung') return json(await mergeProduk(await db(), await tx(), body.dari, body.ke));
      if (body.aksi === 'arsip') return json(await setAktif(await db(), await tx(), body.id, false));
      if (body.aksi === 'aktifkan') return json(await setAktif(await db(), await tx(), body.id, true));
      if (body.aksi === 'tambah_toko') return json(await tambahToko(await db(), await tx(), body.nama), 201);
      if (body.aksi === 'ubah_toko') return json(await ubahToko(await db(), await tx(), body.kode, { nama: body.nama, aktif: body.aktif }));
      if (body.aksi === 'kosongkan') {
        // hanya untuk database simulasi; database utama tidak bisa dikosongkan dari aplikasi
        if (!deps.simulasi) return json({ error: 'Kosongkan data hanya tersedia di mode simulasi.' }, 403);
        if (body.konfirmasi !== 'HAPUS SEMUA') return json({ error: 'Ketik HAPUS SEMUA untuk konfirmasi.' }, 400);
        return json(await kosongkanData(await tx()));
      }
      return json({ error: 'Aksi tidak dikenal.' }, 400);
    } catch (err) {
      if (err.status) return json({ error: err.message }, err.status);
      return serverError(err);
    }
  }

  return {
    getStateHandler, postPembelian, postFoto, postEdit, postOpname, getRevisiHandler, healthHandler,
    postMasterLogin, getMasterTable, postMasterAction, getLaporanHandler, postFotoSusulan, getFotoLihat, postPindah, postKeluar, getKartuStokHandler, postBatas, postSatuan, postBatal, postBayar,
  };
}
