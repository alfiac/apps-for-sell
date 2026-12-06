import { useState } from 'react';
import { PageLayout } from '@/components/app-shell';
import { PilihProduk } from '@/components/pilih-produk';
import { PindahDialog } from '@/components/stok-dialogs';

export default function Pindah() {
  const [id, setId] = useState<number | null>(null);
  return (
    <PageLayout title="Pindah stok">
      <p className="text-sm text-[var(--muted)]">Pilih barang yang dipindah dari satu toko ke toko lain. Total stok tidak berubah.</p>
      <PilihProduk aksi="Pindah" onPilih={setId} />
      <PindahDialog produkId={id} tutup={() => setId(null)} />
    </PageLayout>
  );
}
