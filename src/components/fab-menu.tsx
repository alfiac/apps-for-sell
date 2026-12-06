import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { FlaskConical, Image, Menu } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { MENU } from '@/lib/menu';
import { isSimulasi, setMode } from '@/lib/api';
import { useTema } from '@/lib/tampilan';
import { cn } from '@/lib/utils';

const KEY_POS = 'kulak-fab-pos'; // sama dengan versi lama

// Contoh nota selalu dijalankan di mode simulasi supaya latihan tidak tercampur data asli
export function useBukaContoh() {
  const nav = useNavigate();
  return () => {
    if (isSimulasi()) return nav('/catat?contoh=1');
    if (confirm('Contoh nota dijalankan di MODE SIMULASI, supaya latihan tidak tercampur dengan data asli. Pindah ke mode simulasi sekarang?')) setMode('simulasi', { bukaContoh: true });
  };
}
export function gantiMode() {
  const ke = isSimulasi() ? 'utama' : 'simulasi';
  const pesan = ke === 'simulasi'
    ? 'Masuk MODE SIMULASI? Catatan yang dibuat masuk ke database latihan dan tidak mengubah data asli.'
    : 'Kembali ke data asli? Catatan simulasi tetap tersimpan di database latihan.';
  if (confirm(pesan)) setMode(ke);
}

// Satu tombol menu mengambang untuk semua halaman. Bisa digeser; posisi disimpan per perangkat.
export function FabMenu() {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number; x0: number; y0: number; moved: boolean } | null>(null);
  const { pathname } = useLocation();
  const [tema, setTema] = useTema();
  const bukaContoh = useBukaContoh();

  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(KEY_POS) ?? 'null');
      if (p && typeof p.x === 'number') setPos({ x: Math.min(p.x, innerWidth - 64), y: Math.min(p.y, innerHeight - 64) });
    } catch { /* abaikan */ }
  }, []);
  useEffect(() => setOpen(false), [pathname]);

  const batasi = (x: number, y: number) => ({ x: Math.min(Math.max(8, x), innerWidth - 64), y: Math.min(Math.max(8, y), innerHeight - 64) });
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 8) return; // ketukan, bukan geser
    d.moved = true;
    setPos(batasi(e.clientX - d.dx, e.clientY - d.dy));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) setPos((p) => { if (p) localStorage.setItem(KEY_POS, JSON.stringify(p)); return p; });
    else setOpen(true);
  };

  const item = 'flex flex-col items-center gap-1 rounded-2xl border border-[var(--border)] p-3 text-center text-xs hover:bg-[var(--border)]';
  return (
    <>
      <button
        type="button"
        aria-label="Buka menu"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true); } }}
        style={pos ? { left: pos.x, top: pos.y } : undefined}
        className={cn('fixed z-30 grid size-14 touch-none place-items-center rounded-full bg-[var(--accent)] text-white shadow-lg', !pos && 'bottom-6 right-6')}
      >
        <Menu className="size-6" />
      </button>
      <Dialog open={open} onOpenChange={setOpen} title="Menu" sheet>
        <nav className="grid grid-cols-3 gap-2">
          {MENU.map(({ href, label, icon: Icon }) => (
            <Link key={href} to={href} className={cn(item, pathname === href && 'border-[var(--accent)] text-[var(--accent)]')}>
              <Icon className="size-6" />{label}
            </Link>
          ))}
          <button type="button" className={item} onClick={() => { setOpen(false); bukaContoh(); }}><Image className="size-6" />Coba contoh nota</button>
          <button type="button" className={item} onClick={gantiMode}><FlaskConical className="size-6" />{isSimulasi() ? 'Keluar simulasi' : 'Mode simulasi'}</button>
        </nav>
        <div className="flex gap-2 text-xs" role="radiogroup" aria-label="Tema">
          {(['light', 'dark', 'auto'] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tema === t} onClick={() => setTema(t)} className={cn('flex-1 rounded-xl border border-[var(--border)] py-2', tema === t && 'border-[var(--accent)] text-[var(--accent)]')}>
              {t === 'light' ? 'Terang' : t === 'dark' ? 'Gelap' : 'Ikuti HP'}
            </button>
          ))}
        </div>
      </Dialog>
    </>
  );
}
