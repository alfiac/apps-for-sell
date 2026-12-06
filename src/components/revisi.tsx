import { useQuery } from '@tanstack/react-query';
import { diffItems } from '@/legacy/core.js';
import { api } from '@/lib/api';
import { angka, cn, rupiah } from '@/lib/utils';

type Sisi = { tanggal: string; supplier?: string; toko: string; total: number; items: { nama: string; qty: number; harga: number }[] };
type Rev = { waktu: string; alasan: string; sebelum: Sisi; sesudah: Sisi };
const LABEL = { sama: 'sama', ubah: 'diubah', tambah: 'ditambah', hapus: 'dihapus' } as const;

// Sebelum / sesudah setiap edit pembelian (perlu online)
export function RevisiPanel({ pembelianId }: { pembelianId: number }) {
  const q = useQuery({ queryKey: ['revisi', pembelianId], queryFn: () => api<{ revisi: Rev[] }>(`operasional/pembelian/revisi?pembelianId=${pembelianId}`) });
  if (q.isLoading) return <p className="text-xs text-[var(--muted)]">Memuat riwayat edit…</p>;
  if (q.isError) return <p className="text-xs text-[var(--danger)]">Riwayat edit hanya bisa dilihat saat online. {(q.error as Error).message}</p>;
  if (!q.data?.revisi.length) return <p className="text-xs text-[var(--muted)]">Belum ada riwayat edit.</p>;
  return (
    <div className="flex flex-col gap-3">
      {q.data.revisi.map((rv, n) => {
        const a = rv.sebelum;
        const b = rv.sesudah;
        const head: string[] = [];
        if (a.tanggal !== b.tanggal) head.push(`Tanggal: ${a.tanggal} → ${b.tanggal}`);
        if ((a.supplier ?? '') !== (b.supplier ?? '')) head.push(`Supplier: ${a.supplier || '-'} → ${b.supplier || '-'}`);
        if (a.toko !== b.toko) head.push(`Toko: ${a.toko} → ${b.toko}`);
        if (Number(a.total) !== Number(b.total)) head.push(`Total: ${rupiah(a.total)} → ${rupiah(b.total)}`);
        const beda = diffItems(a.items, b.items) as { status: keyof typeof LABEL; sebelum?: Sisi['items'][0]; sesudah?: Sisi['items'][0] }[];
        const sel = (x?: Sisi['items'][0]) => (x ? `${x.nama} · ${angka(x.qty)} × ${rupiah(x.harga)}` : '—');
        return (
          <div key={n} className="rounded-xl border border-[var(--border)] p-2 text-xs">
            <p className="font-medium">{rv.waktu} · {rv.alasan}</p>
            {head.length ? <p className="text-[var(--muted)]">{head.join(' · ')}</p> : null}
            <table className="mt-1 w-full">
              <thead className="text-left text-[var(--muted)]"><tr><th /><th>Sebelum</th><th>Sesudah</th></tr></thead>
              <tbody>
                {beda.map((d, i) => (
                  <tr key={i} className={cn(d.status === 'ubah' && 'bg-[var(--warning)]/50', d.status === 'tambah' && 'bg-[var(--ok)]/10', d.status === 'hapus' && 'bg-[var(--danger)]/10')}>
                    <td className="pr-2">{LABEL[d.status]}</td><td>{sel(d.sebelum)}</td><td>{sel(d.sesudah)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
