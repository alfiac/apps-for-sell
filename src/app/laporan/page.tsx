import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';

export default function Halaman() {
  return (
    <PageLayout title="laporan" back="/">
      <Card>
        <p className="text-sm text-[var(--muted)]">Belum dipindah dari versi lama. Lihat MIGRASI.md.</p>
      </Card>
    </PageLayout>
  );
}
