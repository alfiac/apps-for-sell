import { cn } from '@/lib/utils';

// Satu tombol pilihan bersegmen (Toko A/B, periode, cara nilai, tema, ukuran teks).
export function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-xl border border-[var(--border)] bg-[var(--background)] p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('flex-1 rounded-lg px-3 py-1.5 text-sm', value === o.value ? 'bg-[var(--card)] font-medium text-[var(--accent)] shadow-sm' : 'text-[var(--muted)]')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// Label kecil berwarna (produk lama/baru, peringatan, belum terkirim)
export function Chip({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'ok' | 'new' | 'warn' | 'bad' | 'muted' }) {
  const t = { ok: 'bg-[var(--ok)]/15 text-[var(--ok)]', new: 'bg-[var(--new)]/15 text-[var(--new)]', warn: 'bg-[var(--warning)] text-[var(--foreground)]', bad: 'bg-[var(--danger)]/15 text-[var(--danger)]', muted: 'bg-[var(--border)] text-[var(--muted)]' }[tone];
  return <span className={cn('inline-block rounded-full px-2 py-0.5 text-xs', t)}>{children}</span>;
}
