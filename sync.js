// Sinkron antrean (outbox) ke server, lalu ambil data terbaru dari server.
import { fromServerState } from './core.js';

const ENDPOINT = { pembelian: '/api/pembelian', edit: '/api/pembelian-edit', opname: '/api/opname' };

// deps: { getDb, setDb, saveDb, fotoGet, fotoDel, fetch, token, onStatus }
export async function syncNow(deps) {
  const f = deps.fetch ?? fetch;
  const headers = (extra = {}) => ({ ...(deps.token ? { 'x-app-token': deps.token } : {}), ...extra });
  const status = (state, text) => deps.onStatus?.(state, text);

  let db = deps.getDb();
  db.outbox ??= [];
  let sent = 0;

  try {
    for (const item of [...db.outbox]) {
      // 1) upload foto dulu bila ada
      if ((item.type ?? 'pembelian') === 'pembelian' && item.fotoId && !item.fotoUrl) {
        const blob = await deps.fotoGet(item.fotoId);
        if (blob) {
          const r = await f('/api/foto', { method: 'POST', headers: headers({ 'content-type': blob.type || 'image/jpeg' }), body: blob });
          if (r.ok) {
            item.fotoUrl = (await r.json()).url;
            deps.saveDb();
          } else if (r.status === 413 || r.status === 415) {
            item.fotoError = 'Foto ditolak server, pembelian dikirim tanpa foto.';
          } else {
            return status('error', await errorText(r));
          }
        }
      }

      // 2) kirim ke endpoint sesuai jenis antrean
      const { fotoId, fotoError, error, type, ...body } = item;
      const r = await f(ENDPOINT[type ?? 'pembelian'] ?? ENDPOINT.pembelian, { method: 'POST', headers: headers({ 'content-type': 'application/json' }), body: JSON.stringify(body) });
      if (r.ok) {
        db.outbox = db.outbox.filter((x) => x.clientId !== item.clientId);
        if (fotoId) await deps.fotoDel(fotoId).catch(() => {});
        deps.saveDb();
        sent++;
      } else if (r.status === 400 || (r.status === 404 && type === 'edit')) {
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
    const pending = fresh.outbox.length;
    return status(pending ? 'warn' : 'ok', pending
      ? `${pending} data ditolak server, cek di menu Stok & riwayat.`
      : `Tersinkron${sent ? `: ${sent} data terkirim` : ''}.`);
  } catch (err) {
    return status('offline', 'Offline: data disimpan di perangkat dan akan dikirim saat online.');
  }
}

async function errorText(r) {
  if (r.status === 404) return 'Server belum tersambung (aplikasi dibuka tanpa backend).';
  if (r.status === 401) return 'Token aplikasi salah atau belum diisi. Ketuk di sini untuk mengisi.';
  try {
    const j = await r.json();
    return j.error ?? `Server error ${r.status}`;
  } catch {
    return `Server error ${r.status}`;
  }
}
