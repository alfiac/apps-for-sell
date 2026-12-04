// Penyimpanan foto nota di perangkat (IndexedDB) sampai berhasil di-upload.
const DB_NAME = 'kulak-foto';
const STORE = 'foto';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const result = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(result.result);
    t.onerror = () => reject(t.error);
  });
}

export const fotoPut = (id, blob) => tx('readwrite', (s) => s.put(blob, id));
export const fotoGet = (id) => tx('readonly', (s) => s.get(id));
export const fotoDel = (id) => tx('readwrite', (s) => s.delete(id));

// Perkecil foto supaya hemat kuota dan cepat di-upload (sisi terpanjang maks 1600 px, JPEG).
export async function compressImage(file, maxSide = 1600, quality = 0.8) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal memproses foto.'))), 'image/jpeg', quality),
  );
}
