// Penyimpanan foto nota di perangkat (IndexedDB) sampai berhasil di-upload. Sama dengan versi lama.
const DB_NAME = 'kulak-foto';
const STORE = 'foto';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const result = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(result.result);
    t.onerror = () => reject(t.error);
  });
}

export const fotoPut = (id: string, blob: Blob) => tx('readwrite', (s) => s.put(blob, id));
export const fotoGet = (id: string) => tx<Blob | undefined>('readonly', (s) => s.get(id));
export const fotoDel = (id: string) => tx('readwrite', (s) => s.delete(id));

// Siapkan foto: sisi terpanjang maks 3000 px, JPEG 0.9, di bawah batas upload server (~3.8 MB).
// OCR dijalankan pada blob ini supaya posisi baris (bbox) cocok dengan foto tersimpan.
const MAX_BYTES = 3.8 * 1024 * 1024;
export async function siapkanFoto(file: Blob, maxSide = 3000): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  let side = Math.min(maxSide, Math.max(bmp.width, bmp.height));
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = side / Math.max(bmp.width, bmp.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.82, 0.75]) {
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal memproses foto.'))), 'image/jpeg', quality));
        if (blob.size <= MAX_BYTES) return { blob, width: canvas.width, height: canvas.height };
      }
      side = Math.round(side * 0.8);
    }
    throw new Error('Foto terlalu besar untuk diproses.');
  } finally {
    bmp.close?.();
  }
}
