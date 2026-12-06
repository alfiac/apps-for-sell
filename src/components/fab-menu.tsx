'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Dialog } from '@/components/ui/dialog';
import { MENU } from '@/lib/menu';
import { cn } from '@/lib/utils';

const KEY_POS = 'kulak-fab-pos'; // sama dengan versi lama

// Satu tombol menu mengambang untuk semua halaman. Bisa digeser; posisi disimpan per perangkat.
export function FabMenu() {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number; moved: boolean } | null>(null);
  const path = usePathname();
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(KEY_POS) ?? 'null');
      if (p && typeof p.x === 'number') setPos(p);
    } catch { /* abaikan */ }
  }, []);

  const batasi = (x: number, y: number) => ({
    x: Math.min(Math.max(8, x), window.innerWidth - 64),
    y: Math.min(Math.max(8, y), window.innerHeight - 64),
  });
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return;
    const p = batasi(e.clientX - drag.current.dx, e.clientY - drag.current.dy);
    if (!drag.current.moved && pos && Math.hypot(p.x - pos.x, p.y - pos.y) < 6) return;
    drag.current.moved = true;
    setPos(p);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved && pos) localStorage.setItem(KEY_POS, JSON.stringify(pos));
    else setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        aria-label="Buka menu"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        style={pos ? { left: pos.x, top: pos.y } : undefined}
        className={cn('fixed z-30 grid size-14 touch-none place-items-center rounded-full bg-[var(--accent)] text-white shadow-lg', !pos && 'bottom-6 right-6')}
      >
        <Menu className="size-6" />
      </button>
      <Dialog open={open} onOpenChange={setOpen} title="Menu" sheet>
        <nav className="grid grid-cols-3 gap-2">
          {MENU.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={cn('flex flex-col items-center gap-1 rounded-2xl border border-[var(--border)] p-3 text-center text-xs hover:bg-[var(--border)]', path === href && 'border-[var(--accent)] text-[var(--accent)]')}
            >
              <Icon className="size-6" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex gap-2 text-xs">
          {(['light', 'dark', 'system'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTheme(t)} className={cn('flex-1 rounded-xl border border-[var(--border)] py-2', theme === t && 'border-[var(--accent)] text-[var(--accent)]')}>
              {t === 'light' ? 'Terang' : t === 'dark' ? 'Gelap' : 'Ikuti HP'}
            </button>
          ))}
        </div>
      </Dialog>
    </>
  );
}
