import { useMemo, useState } from 'react';
import { PageLayout } from '@/components/app-shell';
import { Card, StatCard } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/seg';
import { BayarDialog, type TargetBayar } from '@/components/bayar-dialog';
import { daftarUtang, type NotaUtang } from '@/legacy/core.js';
import { useKulak, type StatusBayar } from '@/lib/store';
import { angka, hariLokal, rupiah } from '@/lib/utils';
import { useToko } from '@/lib/toko';

function keteranganTempo(n: NotaUtang) {
  if (n.sisaHari == null) return { teks: 'tanpa jatuh tempo', tone: 'muted' as const };
  if (n.sisaHari < 0) return { teks: `telat ${angka(-n.sisaHari)} hari`, tone: 'bad' as const };
  if (n.sisaHari === 0) return { teks: 'jatuh tempo hari ini', tone: 'warn' as const };
  return { teks: `${angka(n.sisaHari)} hari lagi`, tone: n.status === 'segera' ? ('warn' as const) : ('muted' as const) };
}

// Utang ke supplier: nota tempo yang belum lunas, per supplier dan per nota (urut jatuh tempo terdekat).
export default function Utang() {
  const tk = useToko();
  const db = useKulak((s) => s.db);
  const [supplier, setSupplier] = useState<string | null>(null);
  const [target, setTarget] = useState<{ t: TargetBayar; awal: StatusBayar } | null>(null);
  const hari = useMemo(() => hariLokal(), []);
  const u = useMemo(() => daftarUtang(db, hari), [db, hari]);
  const nota = supplier == null ? u.nota : u.nota.filter((n) => (n.supplier.trim() || '(tanpa nama)') === supplier);

  return (
    <PageLayout title="Utang supplier" bantuan="utang">
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Total utang" value={rupiah(u.total)} hint={`${angka(u.nota.length)} nota tempo`} />
        <StatCard label="Lewat jatuh tempo" value={rupiah(u.telat.total)} hint={u.segera.jumlah ? `${angka(u.telat.jumlah)} nota · ${angka(u.segera.jumlah)} segera` : `${angka(u.telat.jumlah)} nota`} />
      </div>

      <Card title="Per supplier">
        {u.perSupplier.length ? (
          <ul className="flex flex-col divide-y divide-[var(--border)] text-sm">
            {u.perSupplier.map((s) => (
              <li key={s.supplier}>
                <button type="button" onClick={() => setSupplier(supplier === s.supplier ? null : s.supplier)} aria-pressed={supplier === s.supplier}
                  className="flex w-full items-center justify-between gap-2 py-2 text-left">
                  <span className="flex flex-col">
                    <b>{s.supplier}</b>
                    <span className="text-xs text-[var(--muted)]">{angka(s.jumlah)} nota{s.terdekat ? ` · terdekat ${s.terdekat}` : ''}</span>
                  </span>
                  <span className="flex flex-col items-end">
                    <b>{rupiah(s.total)}</b>
                    {s.telat ? <Chip tone="bad">telat {rupiah(s.totalTelat)}</Chip> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-[var(--muted)]">Tidak ada utang. Nota yang dibayar tempo dicatat dengan memilih <b>Tempo</b> saat menyimpan nota.</p>}
      </Card>

      {nota.length ? (
        <Card title={supplier ? `Nota ${supplier}` : 'Semua nota tempo'} actions={supplier ? <Button size="sm" variant="ghost" onClick={() => setSupplier(null)}>Semua</Button> : null}>
          <ul className="flex flex-col divide-y divide-[var(--border)]">
            {nota.map((n) => {
              const k = keteranganTempo(n);
              const t: TargetBayar = { id: n.id, tanggal: n.tanggal, supplier: n.supplier, total: n.total, bayar: 'tempo', jatuhTempo: n.jatuhTempo };
              return (
                <li key={n.id} className="flex flex-col gap-2 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-1">
                    <b>{rupiah(n.total)}</b> · {n.supplier || '-'} · nota {n.tanggal} → {tk.nama(n.tokoSimpan)}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[var(--muted)]">Jatuh tempo {n.jatuhTempo ?? '-'}</span>
                    <Chip tone={k.tone}>{k.teks}</Chip>
                    {n.lokal ? <Chip tone="new">belum terkirim</Chip> : null}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" onClick={() => setTarget({ t, awal: 'lunas' })}>Tandai lunas</Button>
                    <Button size="sm" variant="outline" onClick={() => setTarget({ t, awal: 'tempo' })}>Ubah jatuh tempo</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <BayarDialog target={target?.t ?? null} awal={target?.awal} tutup={() => setTarget(null)} />
    </PageLayout>
  );
}
