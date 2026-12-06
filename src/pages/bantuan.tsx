import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { IsiBantuan, resetBantuan } from '@/components/bantuan';
import { BANTUAN } from '@/lib/bantuan-isi.js';

// Semua bantuan di satu halaman (isi sama dengan tombol "?" di setiap halaman)
export default function Bantuan() {
  const daftar = BANTUAN as Record<string, { judul: string }>;
  return (
    <PageLayout title="Bantuan">
      {Object.entries(daftar).map(([id, b]) => (
        <Card key={id} title={b.judul}><IsiBantuan id={id} /></Card>
      ))}
      <Button variant="outline" onClick={() => { resetBantuan(); location.href = '/'; }}>Tampilkan lagi bantuan otomatis</Button>
    </PageLayout>
  );
}
