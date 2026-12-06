// @ts-check
// Modul system: kondisi server (tanpa token, tidak membuka data).
/** @type {import('../../http.js').Rute[]} */
export const rute = [
  { method: 'GET', path: 'health', handle: (r, h) => h.healthHandler(r) },
];
