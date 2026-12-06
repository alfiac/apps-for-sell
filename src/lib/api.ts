'use client';

// Klien API bersama: membawa token aplikasi dan mode (utama/simulasi) seperti versi lama.
// Kunci localStorage sama dengan versi lama supaya pengaturan di HP tetap terbawa.
export const KEY = { token: 'kulak-token', mode: 'kulak-mode', master: 'kulak-master-token' } as const;

const baca = (k: string) => (typeof window === 'undefined' ? '' : window.localStorage.getItem(k) ?? '');
export const getMode = (): 'utama' | 'simulasi' => (baca(KEY.mode) === 'simulasi' ? 'simulasi' : 'utama');

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { master?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = baca(KEY.token);
  if (token) headers.set('x-app-token', token);
  headers.set('x-kulak-mode', getMode());
  if (init.master) headers.set('x-master-token', window.sessionStorage.getItem(`${KEY.master}-${getMode()}`) ?? '');
  if (init.body && typeof init.body === 'string') headers.set('content-type', 'application/json');
  const r = await fetch(`/api/${path}`, { ...init, headers });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((data as { error?: string }).error ?? `Server error ${r.status}`, r.status);
  return data as T;
}

export const simpanTokenMaster = (t: string) => window.sessionStorage.setItem(`${KEY.master}-${getMode()}`, t);
export const adaTokenMaster = () => typeof window !== 'undefined' && Boolean(window.sessionStorage.getItem(`${KEY.master}-${getMode()}`));
