// Mode aplikasi: 'utama' (data asli) atau 'simulasi' (latihan, database terpisah).
// Disimpan per perangkat. Setiap permintaan ke server membawa header x-kulak-mode.
const KEY = 'kulak-mode';

export function getMode() {
  try { return localStorage.getItem(KEY) === 'simulasi' ? 'simulasi' : 'utama'; } catch { return 'utama'; }
}
export const isSimulasi = () => getMode() === 'simulasi';
export const modeHeaders = () => ({ 'x-kulak-mode': getMode() });

// Ganti mode lalu muat ulang supaya semua data di layar ikut berganti
export function setMode(mode, { bukaContoh = false } = {}) {
  try {
    localStorage.setItem(KEY, mode === 'simulasi' ? 'simulasi' : 'utama');
    if (bukaContoh) localStorage.setItem('kulak-buka-contoh', '1');
  } catch { /* abaikan */ }
  location.reload();
}

// Kunci penyimpanan data lokal per mode, supaya data simulasi tidak bercampur dengan data asli
export const kunciData = (dasar) => (isSimulasi() ? `${dasar}-simulasi` : dasar);
