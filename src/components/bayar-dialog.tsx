import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FormDialog } from '@/components/form-dialog';
import { Field, Input } from '@/components/ui/input';
import { Seg } from '@/components/ui/seg';
import { tambahHari } from '@/legacy/core.js';
import { useKulak, type StatusBayar } from '@/lib/store';
import { rupiah } from '@/lib/utils';

// Nota yang status pembayarannya diubah (dari riwayat pembelian atau daftar utang)
export type TargetBayar = { id: number; tanggal: string; supplier: string; total: number; bayar?: StatusBayar; jatuhTempo?: string | null };

const tombolHari = 'rounded-full border border-[var(--accent)] px-2 py-0.5 text-[var(--accent)]';

// Satu dialog untuk: tandai lunas, jadikan tempo, atau ubah jatuh tempo.
// awal: pilihan yang langsung terpilih saat dibuka (mis. 'lunas' dari tombol "Tandai lunas").
export function BayarDialog({ target, awal, tutup }: { target: TargetBayar | null; awal?: StatusBayar; tutup: () => void }) {
  const ubahBayar = useKulak((s) => s.ubahBayar);
  const [bayar, setBayar] = useState<StatusBayar>('lunas');
  const [jatuhTempo, setJatuhTempo] = useState('');
  useEffect(() => {
    if (!target) return;
    setBayar(awal ?? (target.bayar === 'tempo' ? 'tempo' : 'lunas'));
    setJatuhTempo(target.jatuhTempo ?? tambahHari(target.tanggal, 14));
  }, [target, awal]);

  return (
    <FormDialog
      open={Boolean(target)}
      onOpenChange={(v) => !v && tutup()}
      title="Status pembayaran"
      description={target ? `${target.tanggal} · ${target.supplier || '-'} · ${rupiah(target.total)}` : ''}
      submitLabel={bayar === 'lunas' ? 'Tandai lunas' : 'Simpan tempo'}
      onSubmit={(fd) => {
        ubahBayar(target!.id, bayar, bayar === 'tempo' ? jatuhTempo : null, String(fd.get('catatan') ?? ''));
        toast.success(bayar === 'lunas' ? 'Nota ditandai lunas.' : `Tempo sampai ${jatuhTempo}.`);
      }}
    >
      <Seg<StatusBayar> label="Status pembayaran" value={bayar} onChange={setBayar} options={[{ value: 'lunas', label: 'Lunas' }, { value: 'tempo', label: 'Tempo (utang)' }]} />
      {bayar === 'tempo' && target ? (
        <Field label="Jatuh tempo">
          <Input type="date" value={jatuhTempo} min={target.tanggal} onChange={(e) => setJatuhTempo(e.target.value)} required />
          <span className="flex flex-wrap gap-1 text-xs">
            {[7, 14, 30].map((n) => <button key={n} type="button" className={tombolHari} onClick={() => setJatuhTempo(tambahHari(target.tanggal, n))}>{n} hari dari nota</button>)}
          </span>
        </Field>
      ) : null}
      <Field label="Catatan (boleh kosong)"><Input name="catatan" placeholder={bayar === 'lunas' ? 'mis. transfer BCA' : 'mis. janji bayar akhir bulan'} /></Field>
    </FormDialog>
  );
}
