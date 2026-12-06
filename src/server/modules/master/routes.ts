import { denganQuery, type Rute } from '@/server/http';
import { TABLES } from '@/legacy/server/master.js';

// Modul master data (butuh password master). Satu GET per tabel: /api/master/<tabel>.
export const TABEL_MASTER = Object.keys(TABLES as Record<string, unknown>);

export const rute: Rute[] = [
  { method: 'POST', path: 'login', handle: (r, h) => h.postMasterLogin(r) },
  { method: 'POST', path: 'aksi', handle: (r, h) => h.postMasterAction(r) },
  {
    method: 'GET',
    path: ':tabel',
    handle: async (r, h, p) => h.getMasterTable(await denganQuery(r, { tabel: p.tabel })),
  },
];
