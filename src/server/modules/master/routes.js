// @ts-check
import { denganQuery } from '../../http.js';

// Modul master data (butuh password master). Satu GET per tabel: /api/master/<tabel>.
/** @type {import('../../http.js').Rute[]} */
export const rute = [
  { method: 'POST', path: 'login', handle: (r, h) => h.postMasterLogin(r) },
  { method: 'POST', path: 'aksi', handle: (r, h) => h.postMasterAction(r) },
  { method: 'GET', path: ':tabel', handle: async (r, h, p) => h.getMasterTable(await denganQuery(r, { tabel: p.tabel })) },
];
