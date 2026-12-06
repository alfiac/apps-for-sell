import { useState } from 'react';
import { PageLayout } from '@/components/app-shell';
import { PilihProduk } from '@/components/pilih-produk';
import { OpnameDialog } from '@/components/stok-dialogs';

export default function Opname() {
  const [id, setId] = useState<number | null>(null);
  return (
    <PageLayout title="Sesuaikan stok">
      <p className="text-sm text-[var(--muted)]">Hitung barang di rak, lalu samakan stok di aplikasi. Alasan wajib diisi supaya tercatat di riwayat.</p>
      <PilihProduk aksi="Sesuaikan" onPilih={setId} />
      <OpnameDialog produkId={id} tutup={() => setId(null)} />
    </PageLayout>
  );
}
