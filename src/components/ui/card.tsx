import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Satu komponen kartu untuk semua kartu di aplikasi. StatCard = kartu dengan angka besar.
export function Card({ title, actions, children, className, id }: { title?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn('rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm', className)}>
      {title || actions ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title ? <h2 className="text-sm font-medium text-[var(--muted)]">{title}</h2> : <span />}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function StatCard({ label, value, hint, className }: { label: string; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <p className="text-xs text-[var(--muted)]">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p> : null}
    </Card>
  );
}
