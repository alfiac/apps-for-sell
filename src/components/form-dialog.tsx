import { useState, type FormEvent, type ReactNode } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

// Satu dialog formulir untuk semua form kecil (batas minimum, pindah, opname, login master, gabung, ...).
// onSubmit boleh melempar Error: pesannya ditampilkan di dialog.
export function FormDialog({
  open, onOpenChange, title, description, submitLabel = 'Simpan', onSubmit, children, danger, tutupSetelahSimpan = true, wajib = false,
}: {
  open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: string; submitLabel?: string;
  onSubmit: (data: FormData) => Promise<void> | void; children: ReactNode; danger?: boolean; tutupSetelahSimpan?: boolean;
  wajib?: boolean; // tidak bisa ditutup tanpa mengisi (mis. login master)
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onSubmit(new FormData(e.currentTarget));
      if (tutupSetelahSimpan) onOpenChange(false);
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      if (m !== 'Dibatalkan.') setError(m);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) setError(''); onOpenChange(v); }} title={title} description={description} wajib={wajib}>
      <form onSubmit={kirim} className="flex flex-col gap-3">
        {children}
        {error ? <p role="alert" className="text-sm text-[var(--danger)]">{error}</p> : null}
        <div className="flex justify-end gap-2">
          {wajib ? null : <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Tutup</Button>}
          <Button type="submit" variant={danger ? 'danger' : 'default'} disabled={busy}>{busy ? 'Memproses…' : submitLabel}</Button>
        </div>
      </form>
    </Dialog>
  );
}
