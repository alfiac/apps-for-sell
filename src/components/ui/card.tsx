import type { ReactNode } from 'react';

// Satu komponen kartu untuk semua kartu di aplikasi. StatCard = kartu dengan angka besar.
export function Card({ title, children, className = '' }: { title?: string; children?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm ${className}`}>
      {title ? <h2 className="mb-2 text-sm font-medium text-[var(--muted)]">{title}</h2> : null}
      {children}
    </section>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <Card>
      <p className="text-xs text-[var(--muted)]">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p> : null}
    </Card>
  );
}
