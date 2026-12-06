'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

// Satu dialog formulir untuk semua form kecil (batas minimum, pindah, opname, login master, ...).
export function FormDialog({
  open, onOpenChange, title, description, submitLabel = 'Simpan', onSubmit, children, danger,
}: {
  open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: string; submitLabel?: string;
  onSubmit: (data: FormData) => Promise<void> | void; children: ReactNode; danger?: boolean;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onSubmit(new FormData(e.currentTarget));
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <form onSubmit={kirim} className="flex flex-col gap-3">
        {children}
        {error ? <p role="alert" className="text-sm text-[var(--danger)]">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button type="submit" variant={danger ? 'danger' : 'default'} disabled={busy}>{busy ? 'Menyimpan…' : submitLabel}</Button>
        </div>
      </form>
    </Dialog>
  );
}
