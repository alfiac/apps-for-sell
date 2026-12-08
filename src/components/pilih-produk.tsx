import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { normKey } from '@/legacy/core.js';
import { produkAktif, stokDari, useKulak } from '@/lib/store';
import { angka } from '@/lib/utils';
import { useToko } from '@/lib/toko';

// Daftar produk dengan pencarian + satu tombol aksi (dipakai halaman Pindah dan Sesuaikan stok)
export function PilihProduk({ aksi, onPilih }: { aksi: string; onPilih: (id: number) => void }) {
  const tk = useToko();
  const db = useKulak((s) => s.db);
  useKulak((s) => s.versi);
  const [cari, setCari] = useState('');
  const k = normKey(cari);
  const list = produkAktif(db).filter((p) => !k || p.key.includes(k)).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  return (
    <Card>
      <Input placeholder="Cari produk…" value={cari} onChange={(e) => setCari(e.target.value)} className="mb-3" />
      <ul className="flex flex-col divide-y divide-[var(--border)]">
        {list.map((p) => {
          const s = stokDari(db, p.id);
          return (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className="flex flex-col"><b>{p.nama}</b><small className="text-[var(--muted)]">{tk.aktif.map((x) => `${x.nama} ${angka(s[x.kode] ?? 0)}`).join(' · ')}</small></span>
              <Button size="sm" variant="outline" onClick={() => onPilih(p.id)}>{aksi}</Button>
            </li>
          );
        })}
        {!list.length ? <li className="py-4 text-center text-sm text-[var(--muted)]">{cari ? 'Tidak ada produk yang cocok' : 'Belum ada produk. Catat pembelian dulu.'}</li> : null}
      </ul>
    </Card>
  );
}
