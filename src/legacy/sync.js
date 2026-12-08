// Sinkron antrean (outbox) ke server, lalu ambil data terbaru dari server.
// Urutan per pembelian: upload foto -> kirim data. Bila penyimpanan foto belum diatur di server,
// data tetap dikirim dan fotonya masuk antrean "foto susulan" (tetap tersimpan di HP sampai terkirim).
import { fromServerState } from './core.js';

const ENDPOINT = { pembelian: '/api/pembelian', edit: '/api/pembelian-edit', opname: '/api/opname', pindah: '/api/pindah', keluar: '/api/keluar', batas: '/api/batas', batal: '/api/pembelian-batal', bayar: '/api/pembelian-bayar', satuan: '/api/satuan' };

// deps: { getDb, setDb, saveDb, fotoGet, fotoDel, fetch, token, onStatus }
export async function syncNow(deps) {
  const f = deps.fetch ?? fetch;
  const headers = (extra = {}) => ({ ...(deps.token ? { 'x-app-token': deps.token } : {}), ...(deps.extraHeaders ?? {}), ...extra });
  const status = (state, text) => deps.onStatus?.(state, text);

  let db = deps.getDb();
  db.outbox ??= [];
  let sent = 0;
  let blobBelumSiap = false;

  const uploadFoto = async (fotoId) => {
    const blob = await deps.fotoGet(fotoId);
    if (!blob) return { hilang: true };
    const r = await f('/api/foto', { method: 'POST', headers: headers({ 'content-type': blob.type || 'image/jpeg' }), body: blob });
    if (r.ok) return { url: (await r.json()).url };
    if (r.status === 413 || r.status === 415) return { ditolak: true };
    const j = await r.clone().json().catch(() => ({}));
    if (r.status === 503 && j.kode === 'blob_belum_diatur') return { belumSiap: true };
    return { gagal: r };
  };

  // id foto per item; antrean lama di HP memakai fotoId tunggal
  const idFoto = (item) => item.fotoIds ?? (item.fotoId ? [item.fotoId] : []);

  try {
    for (const item of [...db.outbox]) {
      const type = item.type ?? 'pembelian';

      // foto yang menyusul untuk pembelian yang sudah tersimpan
      if (type === 'foto') {
        if (blobBelumSiap) continue;
        const urls = [];
        let berhenti = null;
        for (const id of idFoto(item)) {
          const u = await uploadFoto(id);
          if (u.belumSiap) { blobBelumSiap = true; break; }
          if (u.gagal) { berhenti = u.gagal; break; }
          if (u.url) urls.push(u.url);
        }
        if (berhenti) return status('error', await errorText(berhenti));
        if (blobBelumSiap) continue;
        if (urls.length) {
          const r = await f('/api/pembelian-foto', { method: 'POST', headers: headers({ 'content-type': 'application/json' }), body: JSON.stringify({ clientId: item.clientId, fotoUrls: urls }) });
          if (!r.ok && r.status !== 404) return status('error', await errorText(r));
        }
        db.outbox = db.outbox.filter((x) => x !== item);
        for (const id of idFoto(item)) await deps.fotoDel(id).catch(() => {});
        deps.saveDb();
        sent++;
        continue;
      }

      // 1) upload semua foto dulu bila ada (url yang sudah berhasil disimpan, tidak diulang)
      let fotoNanti = [];
      const ids = type === 'pembelian' ? idFoto(item) : [];
      if (ids.length) {
        item.fotoUrls ??= item.fotoUrl ? [item.fotoUrl] : [];
        for (const id of ids.slice(item.fotoUrls.length)) {
          const u = blobBelumSiap ? { belumSiap: true } : await uploadFoto(id);
          if (u.url) { item.fotoUrls.push(u.url); deps.saveDb(); }
          else if (u.ditolak) item.fotoError = 'Sebagian foto ditolak server, pembelian dikirim tanpa foto itu.';
          else if (u.belumSiap) { blobBelumSiap = true; fotoNanti.push(id); }
          else if (u.gagal) return status('error', await errorText(u.gagal));
        }
      }

      // 2) kirim ke endpoint sesuai jenis antrean
      const { fotoId, fotoIds, fotoUrl, fotoError, error, type: _t, ...body } = item;
      const r = await f(ENDPOINT[type] ?? ENDPOINT.pembelian, { method: 'POST', headers: headers({ 'content-type': 'application/json' }), body: JSON.stringify(body) });
      if (r.ok) {
        db.outbox = db.outbox.filter((x) => x !== item);
        if (fotoNanti.length) db.outbox.push({ type: 'foto', clientId: item.clientId, fotoIds: fotoNanti });
        for (const id of ids) if (!fotoNanti.includes(id)) await deps.fotoDel(id).catch(() => {});
        deps.saveDb();
        sent++;
      } else if (r.status === 400 || (r.status === 404 && (type === 'edit' || type === 'batal' || type === 'bayar'))) {
        item.error = await errorText(r); // data ditolak: biarkan di antrean supaya terlihat, lanjut ke item lain
        deps.saveDb();
      } else {
        return status('error', await errorText(r));
      }
    }

    // 3) tarik data terbaru (stok dari server = sumber kebenaran)
    const r = await f('/api/state', { headers: headers() });
    if (!r.ok) return status('error', await errorText(r));
    const fresh = fromServerState(await r.json());
    db = deps.getDb();
    fresh.outbox = db.outbox ?? [];
    deps.setDb(fresh);
    deps.saveDb();
    const ditolak = fresh.outbox.filter((o) => o.error).length;
    const fotoTunggu = fresh.outbox.filter((o) => o.type === 'foto').length;
    if (ditolak) return status('warn', `${ditolak} data ditolak server, cek di menu Stok & riwayat.`);
    if (fotoTunggu) return status('warn', `Data tersimpan. ${fotoTunggu} foto menunggu penyimpanan foto diatur di Vercel.`);
    return status('ok', `Tersinkron${sent ? `: ${sent} data terkirim` : ''}.`);
  } catch (err) {
    return status('offline', 'Offline: data disimpan di perangkat dan akan dikirim saat online.');
  }
}

async function errorText(r) {
  if (r.status === 404) return 'Server belum tersambung (aplikasi dibuka tanpa backend).';
  if (r.status === 401) return 'Token aplikasi salah atau belum diisi. Ketuk di sini untuk mengisi.';
  try {
    const j = await r.json();
    // sertakan detail singkat supaya penyebab error server bisa dilacak
    const detail = j.detail ? `: ${String(j.detail).slice(0, 140)}` : '';
    return (j.error ?? `Server error ${r.status}`) + detail;
  } catch {
    return `Server error ${r.status}`;
  }
}
