import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { getToken, setToken } from '@/lib/api';
import { useKulak } from '@/lib/store';
import { cn } from '@/lib/utils';

const warna = { ok: 'bg-[var(--ok)]', busy: 'bg-[var(--new)]', warn: 'bg-amber-500', error: 'bg-[var(--danger)]', offline: 'bg-[var(--muted)]' };

// Status sinkron di kanan atas setiap halaman. Diketuk: detail, antrean, dan isi token langsung.
export function SyncStatus() {
  const status = useKulak((s) => s.status);
  const antrean = useKulak((s) => s.db.outbox.length);
  const runSync = useKulak((s) => s.runSync);
  const [buka, setBuka] = useState(false);
  const [token, setTok] = useState('');
  const [lihat, setLihat] = useState(false);
  const [sudahMuncul, setSudahMuncul] = useState(false);

  // token salah: buka pop-up sekali supaya bisa langsung diisi
  useEffect(() => {
    if (status.state === 'error' && /Token/.test(status.text) && !sudahMuncul) { setSudahMuncul(true); setBuka(true); }
  }, [status, sudahMuncul]);
  useEffect(() => { if (buka) setTok(getToken()); }, [buka]);

  return (
    <>
      <button type="button" onClick={() => setBuka(true)} aria-label="Status sinkron, ketuk untuk detail" className="flex max-w-40 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs">
        <span className={cn('size-2 shrink-0 rounded-full', warna[status.state])} />
        <span className="truncate">{status.state === 'ok' ? (antrean ? `${antrean} antre` : 'Tersinkron') : status.state === 'busy' ? 'Sinkron…' : status.state === 'offline' ? 'Offline' : status.state === 'warn' ? 'Perhatian' : 'Gagal'}</span>
      </button>
      <Dialog open={buka} onOpenChange={setBuka} title="Status sinkron">
        <p className={cn('rounded-xl p-3 text-sm', status.state === 'error' ? 'bg-[var(--danger)]/10 text-[var(--danger)]' : 'bg-[var(--accent-soft)]')}>{status.text}</p>
        <p className="text-sm text-[var(--muted)]">{antrean ? `${antrean} data menunggu dikirim ke server.` : 'Tidak ada data yang menunggu dikirim.'}</p>
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setToken(token);
            setSudahMuncul(false);
            await runSync();
            if (useKulak.getState().status.state === 'ok') setTimeout(() => setBuka(false), 700);
          }}
        >
          <Field label="Token aplikasi">
            <Input type={lihat ? 'text' : 'password'} value={token} onChange={(e) => setTok(e.target.value)} autoComplete="off" />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[var(--muted)]"><input type="checkbox" checked={lihat} onChange={(e) => setLihat(e.target.checked)} /> Tampilkan token</label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => runSync()}><RefreshCw className="size-4" /> Sinkron sekarang</Button>
            <Button type="submit">Simpan token</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
