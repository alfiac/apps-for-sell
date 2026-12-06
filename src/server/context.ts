// Pilih set handler per mode (utama/simulasi).
// - Produksi/Vercel: Neon + Vercel Blob (src/legacy/server/deps.js), tidak berubah dari versi lama.
// - next dev tanpa DATABASE_URL: PGlite lokal di .data/ (sama seperti server lama), supaya UI bisa dicoba.
import type { Handlers } from '@/server/http';
import type { Mode } from '@/server/system/mode';

export const pakaiDbLokal = () => process.env.NODE_ENV !== 'production' && !process.env.DATABASE_URL;

let lokal: Promise<Record<Mode, Handlers>> | null = null;

export async function handlersUntuk(mode: Mode): Promise<Handlers | null> {
  if (pakaiDbLokal()) {
    lokal ??= import('@/server/system/dev-db').then((m) => m.buatHandlersLokal());
    return (await lokal)[mode];
  }
  const deps = await import('@/legacy/server/deps.js');
  if (mode === 'simulasi') return deps.simulasiSiap() ? (deps.handlersSimulasi as Handlers) : null;
  return deps.handlers as Handlers;
}
