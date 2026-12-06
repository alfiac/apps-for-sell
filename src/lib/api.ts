// Klien API bersama: membawa token aplikasi dan mode (utama/simulasi) seperti versi lama.
// Kunci localStorage sama dengan versi lama supaya pengaturan di HP tetap terbawa.
export const KEY = { token: 'kulak-token', mode: 'kulak-mode', master: 'kulak-master-token' } as const;

const baca = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
export type Mode = 'utama' | 'simulasi';
export const getMode = (): Mode => (baca(KEY.mode) === 'simulasi' ? 'simulasi' : 'utama');
export const isSimulasi = () => getMode() === 'simulasi';
export const getToken = () => baca(KEY.token);
export const setToken = (t: string) => { try { localStorage.setItem(KEY.token, t.trim()); } catch { /* abaikan */ } };
export const modeHeaders = () => ({ 'x-kulak-mode': getMode() });
export const authHeaders = (): Record<string, string> => ({ ...(getToken() ? { 'x-app-token': getToken() } : {}), ...modeHeaders() });

// Ganti mode lalu muat ulang supaya semua data di layar ikut berganti
export function setMode(mode: Mode, { bukaContoh = false } = {}) {
  try {
    localStorage.setItem(KEY.mode, mode);
    if (bukaContoh) localStorage.setItem('kulak-buka-contoh', '1');
  } catch { /* abaikan */ }
  location.href = bukaContoh ? '/catat' : '/';
}
// Kunci data lokal per mode supaya simulasi tidak bercampur dengan data asli
export const kunciData = (dasar: string) => (isSimulasi() ? `${dasar}-simulasi` : dasar);

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const kunciMaster = () => `${KEY.master}-${getMode()}`;
export const simpanTokenMaster = (t: string) => sessionStorage.setItem(kunciMaster(), t);
export const adaTokenMaster = () => Boolean(sessionStorage.getItem(kunciMaster()));
export const hapusTokenMaster = () => sessionStorage.removeItem(kunciMaster());

export async function api<T>(path: string, init: RequestInit & { master?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(authHeaders())) headers.set(k, v);
  if (init.master) headers.set('x-master-token', sessionStorage.getItem(kunciMaster()) ?? '');
  if (typeof init.body === 'string') headers.set('content-type', 'application/json');
  const r = await fetch(`/api/${path}`, { ...init, headers });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = r.status === 401 && !init.master ? 'Token aplikasi salah atau belum diisi. Isi di Pengaturan.' : (data as { error?: string }).error ?? `Server error ${r.status}`;
    throw new ApiError(msg, r.status);
  }
  return data as T;
}

// Foto di store private dibuka lewat server dengan token; foto lama (public) langsung dari URL-nya.
export async function urlFoto(url: string, master = false): Promise<string> {
  if (!url.startsWith('/api/foto-lihat') && !url.startsWith('/api/scanner/foto/lihat')) return url;
  const headers: Record<string, string> = authHeaders();
  if (master) headers['x-master-token'] = sessionStorage.getItem(kunciMaster()) ?? '';
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(r.status === 401 ? 'Token aplikasi salah.' : `Foto tidak bisa dimuat (${r.status}).`);
  return URL.createObjectURL(await r.blob());
}
