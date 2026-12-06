import type { Rute } from '@/server/http';

// Modul system: kondisi server (tanpa token, tidak membuka data).
export const rute: Rute[] = [
  { method: 'GET', path: 'health', handle: (r, h) => h.healthHandler(r) },
];
