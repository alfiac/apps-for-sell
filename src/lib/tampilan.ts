// Tema (terang/gelap/ikuti HP) dan ukuran teks. Kunci localStorage sama dengan versi lama.
import { useEffect, useState } from 'react';

export type Tema = 'auto' | 'light' | 'dark';
export type Teks = 'normal' | 'besar' | 'sangat';

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* abaikan */ } };

export function terapkanTema(tema: Tema) {
  const gelap = tema === 'dark' || (tema === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', gelap);
}

export function useTema() {
  const [tema, setTema] = useState<Tema>(() => (get('kulak-tema') as Tema) || 'auto');
  useEffect(() => {
    terapkanTema(tema);
    put('kulak-tema', tema);
    if (tema !== 'auto') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const f = () => terapkanTema('auto');
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [tema]);
  return [tema, setTema] as const;
}

// Batas peringatan harga beli naik, dalam persen. 0 = mati. Default 10.
export const BATAS_NAIK_KEY = 'kulak-batas-naik';
export const bacaBatasNaik = () => {
  const v = get(BATAS_NAIK_KEY);
  return v == null || v === '' ? 10 : Number(v) || 0;
};
export function useBatasNaik() {
  const [batas, setBatas] = useState<number>(bacaBatasNaik);
  useEffect(() => { put(BATAS_NAIK_KEY, String(batas)); }, [batas]);
  return [batas, setBatas] as const;
}

export function useTeks() {
  const [teks, setTeks] = useState<Teks>(() => (get('kulak-teks') as Teks) || 'normal');
  useEffect(() => {
    document.documentElement.dataset.teks = teks;
    put('kulak-teks', teks);
  }, [teks]);
  return [teks, setTeks] as const;
}
