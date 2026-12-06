import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Satu tabel data untuk semua daftar (stok, master, laporan, riwayat).
export type Kolom<T> = { key: string; label: string; render?: (row: T) => ReactNode; angka?: boolean };

export function DataTable<T extends Record<string, unknown>>({
  kolom, rows, kosong = 'Belum ada data.', onRowClick, rowKey,
}: {
  kolom: Kolom<T>[]; rows: T[]; kosong?: string; onRowClick?: (row: T) => void; rowKey?: (row: T, i: number) => string | number;
}) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-[var(--muted)]">{kosong}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
      <table className="w-full text-sm">
        <thead className="bg-[var(--background)] text-left text-xs text-[var(--muted)]">
          <tr>{kolom.map((k) => <th key={k.key} className={cn('px-3 py-2 font-medium', k.angka && 'text-right')}>{k.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={rowKey ? rowKey(row, i) : i}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn('border-t border-[var(--border)]', onRowClick && 'cursor-pointer hover:bg-[var(--border)]/40')}
            >
              {kolom.map((k) => (
                <td key={k.key} className={cn('px-3 py-2', k.angka && 'text-right tabular-nums')}>
                  {k.render ? k.render(row) : String(row[k.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
