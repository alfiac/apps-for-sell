// Grafik garis riwayat harga beli satu produk (di detail produk). SVG sendiri, tanpa library grafik.
// Ketuk titik untuk melihat tanggal, supplier, dan perubahan dari pembelian sebelumnya.
import { useState } from 'react';
import { jalurGrafik, type SeriHarga } from '@/legacy/core.js';
import { cn, rupiah } from '@/lib/utils';

const LEBAR = 320;
const TINGGI = 120;

const tglPendek = (t: string) => new Date(`${t}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: '2-digit' });
const persenTeks = (p: number) => `${p > 0 ? '▲' : p < 0 ? '▼' : ''} ${Math.abs(p).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
const warnaPersen = (p: number | null) => (p == null || p === 0 ? 'text-[var(--muted)]' : p > 0 ? 'text-[var(--danger)]' : 'text-[var(--ok)]');

export function GrafikHarga({ seri }: { seri: SeriHarga }) {
  const [pilih, setPilih] = useState<number | null>(null);
  const { titik } = seri;
  if (titik.length < 2) {
    return <p className="text-xs text-[var(--muted)]">{titik.length ? 'Grafik harga muncul setelah produk ini dibeli di 2 tanggal berbeda.' : 'Belum ada harga beli.'}</p>;
  }
  const { pos, d } = jalurGrafik(titik, { lebar: LEBAR, tinggi: TINGGI, pad: 10 });
  const aktif = pilih != null && pilih < titik.length ? pilih : titik.length - 1;
  const t = titik[aktif];
  return (
    <div className="rounded-xl bg-[var(--background)] p-2">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-[var(--muted)]">{titik.length} tanggal beli{seri.terpotong ? ` (terakhir; ${seri.terpotong} lebih lama tidak ditampilkan)` : ''}</span>
        {seri.persen != null ? <b className={cn('tabular-nums', warnaPersen(seri.persen))}>{persenTeks(seri.persen)} sejak awal</b> : null}
      </div>
      <div className="flex gap-1">
        <div className="flex flex-col justify-between py-1 text-right text-[10px] tabular-nums whitespace-nowrap text-[var(--muted)]">
          <span>{rupiah(seri.max ?? 0)}</span>
          <span>{rupiah(seri.min ?? 0)}</span>
        </div>
        <svg viewBox={`0 0 ${LEBAR} ${TINGGI}`} className="h-32 w-full" role="img" aria-label={`Grafik harga beli dari ${rupiah(seri.awal ?? 0)} ke ${rupiah(seri.akhir ?? 0)}`}>
          <line x1={0} x2={LEBAR} y1={TINGGI - 1} y2={TINGGI - 1} stroke="var(--border)" />
          <path d={d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {pos.map((p, i) => (
            <g key={titik[i].tanggal} onClick={() => setPilih(i)} className="cursor-pointer">
              {/* area ketuk lebih besar dari titiknya, supaya mudah di HP */}
              <circle cx={p.x} cy={p.y} r={12} fill="transparent" />
              <circle cx={p.x} cy={p.y} r={i === aktif ? 5 : 3} fill={i === aktif ? 'var(--accent)' : 'var(--card, #fff)'} stroke="var(--accent)" strokeWidth={2} />
            </g>
          ))}
        </svg>
      </div>
      <div className="flex justify-between pl-1 text-[10px] text-[var(--muted)]">
        <span>{tglPendek(titik[0].tanggal)}</span>
        <span>{tglPendek(titik[titik.length - 1].tanggal)}</span>
      </div>
      <p className="mt-1 text-xs" aria-live="polite">
        <b>{tglPendek(t.tanggal)}</b> · <b className="tabular-nums">{rupiah(t.harga)}</b>
        {t.supplier ? ` · ${t.supplier}` : ''}
        {t.jumlahBeli > 1 ? ` · rata-rata ${t.jumlahBeli} pembelian` : ''}
        {t.berubah != null ? <span className={cn('ml-1 tabular-nums', warnaPersen(t.berubah))}>{persenTeks(t.berubah)}</span> : null}
      </p>
      {seri.lonjakan && Math.abs(seri.lonjakan.berubah ?? 0) >= 10 && seri.lonjakan !== t ? (
        <button type="button" className="mt-1 text-xs underline text-[var(--muted)]" onClick={() => setPilih(titik.indexOf(seri.lonjakan!))}>
          Perubahan terbesar: {tglPendek(seri.lonjakan.tanggal)} ({persenTeks(seri.lonjakan.berubah ?? 0)})
        </button>
      ) : null}
    </div>
  );
}
