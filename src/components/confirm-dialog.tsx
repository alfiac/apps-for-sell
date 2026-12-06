
import { useState } from 'react';
import { FormDialog } from '@/components/form-dialog';
import { Field, Input } from '@/components/ui/input';

// Satu dialog konfirmasi untuk aksi berisiko (batal pembelian, kosongkan data, arsip, ...).
// ketik: kata yang wajib diketik dulu (mis. "HAPUS SEMUA"). alasan: minta alasan wajib.
export function ConfirmDialog({
  open, onOpenChange, title, description, confirmLabel = 'Ya, lanjutkan', ketik, alasan, onConfirm, children,
}: {
  open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: string; confirmLabel?: string;
  ketik?: string; alasan?: boolean; onConfirm: (alasan: string) => Promise<void> | void; children?: React.ReactNode;
}) {
  const [teks, setTeks] = useState('');
  return (
    <FormDialog
      open={open}
      onOpenChange={(v) => { if (!v) setTeks(''); onOpenChange(v); }}
      title={title}
      description={description}
      submitLabel={confirmLabel}
      danger
      onSubmit={async (fd) => {
        if (ketik && teks !== ketik) throw new Error(`Ketik ${ketik} untuk konfirmasi.`);
        const a = String(fd.get('alasan') ?? '').trim();
        if (alasan && a.length < 3) throw new Error('Alasan wajib diisi.');
        await onConfirm(a);
        setTeks('');
      }}
    >
      {children}
      {alasan ? <Field label="Alasan"><Input name="alasan" required minLength={3} autoFocus /></Field> : null}
      {ketik ? <Field label={`Ketik ${ketik}`}><Input value={teks} onChange={(e) => setTeks(e.target.value)} /></Field> : null}
    </FormDialog>
  );
}
