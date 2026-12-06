import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
export const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
