import { useEffect } from 'react';
import { HelpCircle } from 'lucide-react';
import { create } from 'zustand';
import { Dialog } from '@/components/ui/dialog';
import { BANTUAN } from '@/lib/bantuan-isi.js';

// Bantuan per halaman: muncul otomatis sekali, tombol "?" membukanya lagi. Kunci sama dengan versi lama.
const KEY = 'kulak-bantuan-dilihat';
type Isi = { judul: string; intro: string; langkah: string[]; tips?: string[] };
const daftar = BANTUAN as Record<string, Isi>;
const dilihat = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') || {}; } catch { return {}; } };
const tandai = (id: string) => { try { localStorage.setItem(KEY, JSON.stringify({ ...dilihat(), [id]: true })); } catch { /* abaikan */ } };
export const resetBantuan = () => { try { localStorage.removeItem(KEY); } catch { /* abaikan */ } };

export const useBantuan = create<{ id: string | null; buka: (id: string) => void; tutup: () => void }>((set) => ({
  id: null,
  buka: (id) => { if (daftar[id]) { tandai(id); set({ id }); } },
  tutup: () => set({ id: null }),
}));

export function IsiBantuan({ id }: { id: string }) {
  const b = daftar[id];
  if (!b) return null;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p dangerouslySetInnerHTML={{ __html: b.intro }} />
      <ol className="flex list-decimal flex-col gap-1 pl-5">
        {b.langkah.map((l, i) => <li key={i} dangerouslySetInnerHTML={{ __html: l }} />)}
      </ol>
      {b.tips?.length ? (
        <div className="rounded-xl bg-[var(--accent-soft)] p-3">
          <strong>Tips</strong>
          <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">{b.tips.map((t, i) => <li key={i} dangerouslySetInnerHTML={{ __html: t }} />)}</ul>
        </div>
      ) : null}
    </div>
  );
}

export function BantuanDialog() {
  const { id, tutup } = useBantuan();
  return (
    <Dialog open={Boolean(id)} onOpenChange={(v) => !v && tutup()} title={id ? daftar[id]?.judul ?? '' : ''}>
      {id ? <IsiBantuan id={id} /> : null}
    </Dialog>
  );
}

// Tombol "?" di judul halaman; bantuan dibuka otomatis bila halaman ini belum pernah dibuka
export function TombolBantuan({ id }: { id: string }) {
  const buka = useBantuan((s) => s.buka);
  useEffect(() => {
    if (!daftar[id] || dilihat()[id]) return;
    const t = setTimeout(() => { if (!document.querySelector('[role="dialog"]')) buka(id); }, 350);
    return () => clearTimeout(t);
  }, [id, buka]);
  if (!daftar[id]) return null;
  return (
    <button type="button" onClick={() => buka(id)} aria-label={`Bantuan: ${daftar[id].judul}`} className="rounded-full p-1 text-[var(--muted)] hover:bg-[var(--border)]">
      <HelpCircle className="size-5" />
    </button>
  );
}
