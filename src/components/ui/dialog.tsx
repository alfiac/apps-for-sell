
import { Dialog as D } from 'radix-ui';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Satu dialog dasar (Radix). Varian "sheet" muncul dari bawah seperti menu di HP.
export function Dialog({
  open, onOpenChange, title, description, children, sheet = false, trigger, wajib = false,
}: {
  open?: boolean; onOpenChange?: (v: boolean) => void; title: string; description?: string;
  children: ReactNode; sheet?: boolean; trigger?: ReactNode; wajib?: boolean;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <D.Trigger asChild>{trigger}</D.Trigger> : null}
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <D.Content
          onEscapeKeyDown={wajib ? (e) => e.preventDefault() : undefined}
          onPointerDownOutside={wajib ? (e) => e.preventDefault() : undefined}
          className={cn(
            'fixed z-50 flex max-h-[85dvh] w-full flex-col gap-3 overflow-y-auto border border-[var(--border)] bg-[var(--card)] p-5 shadow-xl',
            sheet
              ? 'inset-x-0 bottom-0 mx-auto max-w-2xl rounded-t-3xl'
              : 'left-1/2 top-1/2 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl',
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <D.Title className="text-lg font-semibold">{title}</D.Title>
              {description ? <D.Description className="text-sm text-[var(--muted)]">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            {wajib ? null : <D.Close aria-label="Tutup" className="rounded-full p-1 hover:bg-[var(--border)]"><X className="size-5" /></D.Close>}
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
