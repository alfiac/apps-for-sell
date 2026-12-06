// Salinan dangkal db lokal setelah dimutasi.
// Fungsi di core.js mengubah db di tempat (dipakai bersama versi lama dan server), jadi setelah
// setiap perubahan store membuat objek db dan koleksi tingkat atas yang BARU. Dengan begitu
// komponen yang memilih `s.db`, `s.db.pembelian`, `s.db.alias`, dst. ikut ter-render ulang, dan
// useMemo berbasis referensi db bisa dipakai. Isi baris (objek pembelian, produk) tetap sama.

/** @template {Record<string, unknown>} T @param {T} db @returns {T} */
export function salinDb(db) {
  const out = { ...db };
  for (const [k, v] of Object.entries(db)) {
    if (Array.isArray(v)) out[k] = [...v];
    else if (v && typeof v === 'object') out[k] = { ...v };
  }
  return out;
}
