// Master toko: tambah toko, ubah nama, arsipkan/aktifkan. Kode toko dibuat otomatis dan tidak berubah.
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/seg';
import { Field, Input } from '@/components/ui/input';
import { FormDialog } from '@/components/form-dialog';
import { api } from '@/lib/api';
import { useKulak } from '@/lib/store';
import { useToko } from '@/lib/toko';

export function MasterToko({ onUbah }: { onUbah: () => void }) {
  const t = useToko();
  const runSync = useKulak((s) => s.runSync);
  const [dialog, setDialog] = useState<{ kode: string | null; nama: string } | null>(null);
  const kirim = async (body: Record<string, unknown>) => {
    await api('master/aksi', { method: 'POST', master: true, body: JSON.stringify(body) });
    await runSync(); // ambil daftar toko terbaru ke HP
    onUbah();
  };
  return (
    <Card title="Master toko" actions={<Button size="sm" variant="outline" onClick={() => setDialog({ kode: null, nama: '' })}><Plus className="size-4" /> Tambah toko</Button>}>
      <ul className="flex flex-col divide-y divide-[var(--border)] text-sm">
        {t.semua.map((x) => (
          <li key={x.kode} className="flex flex-wrap items-center gap-2 py-2">
            <b className={x.aktif ? '' : 'text-[var(--muted)] line-through'}>{x.nama}</b>
            <Chip>kode {x.kode}</Chip>
            {x.aktif ? null : <Chip tone="warn">arsip</Chip>}
            <span className="ml-auto flex gap-1">
              <Button size="sm" variant="outline" onClick={() => setDialog({ kode: x.kode, nama: x.nama })}>Ubah nama</Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try { await kirim({ aksi: 'ubah_toko', kode: x.kode, aktif: !x.aktif }); toast.success(x.aktif ? `${x.nama} diarsipkan.` : `${x.nama} diaktifkan lagi.`); } catch (e) { toast.error((e as Error).message); }
                }}
              >
                {x.aktif ? 'Arsipkan' : 'Aktifkan'}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-[var(--muted)]">Toko yang diarsipkan tidak muncul di pilihan, tapi riwayatnya tetap ada. Toko hanya bisa diarsipkan bila stoknya sudah kosong (pindahkan dulu).</p>

      <FormDialog
        open={Boolean(dialog)}
        onOpenChange={(v) => !v && setDialog(null)}
        title={dialog?.kode ? `Ubah nama ${dialog.nama}` : 'Tambah toko'}
        submitLabel="Simpan"
        onSubmit={async (fd) => {
          const nama = String(fd.get('nama') ?? '').trim();
          if (!nama) throw new Error('Isi nama toko.');
          await kirim(dialog?.kode ? { aksi: 'ubah_toko', kode: dialog.kode, nama } : { aksi: 'tambah_toko', nama });
          toast.success(dialog?.kode ? 'Nama toko diubah.' : `${nama} ditambahkan.`);
        }}
      >
        <Field label="Nama toko"><Input name="nama" defaultValue={dialog?.nama ?? ''} key={dialog?.kode ?? 'baru'} autoFocus required maxLength={60} /></Field>
      </FormDialog>
    </Card>
  );
}
