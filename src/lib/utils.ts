import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
export const rupiah = (n: number | null | undefined) => `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`;
export const angka = (n: number | null | undefined) => Number(n || 0).toLocaleString('id-ID');
export const hariIni = () => new Date().toISOString().slice(0, 10);
// Tanggal hari ini menurut jam HP (bukan UTC): dipakai untuk jatuh tempo, supaya pagi hari WIB tidak terhitung kemarin
export const hariLokal = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const idBaru = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// Unduh teks sebagai file (CSV laporan / master)
export function unduh(nama: string, isi: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['﻿' + isi], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nama });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const csvSel = (v: unknown) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
