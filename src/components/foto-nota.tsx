import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { urlFoto } from '@/lib/api';

// Tombol buka foto nota (foto private dibuka lewat server dengan token)
export function TombolFoto({ url, label }: { url: string; label: string }) {
  const [teks, setTeks] = useState(label);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async () => {
        setTeks('Memuat…');
        try {
          window.open(await urlFoto(url), '_blank', 'noopener');
          setTeks(label);
        } catch (err) {
          setTeks((err as Error).message);
          setTimeout(() => setTeks(label), 2500);
        }
      }}
    >
      {teks}
    </Button>
  );
}

// Gambar foto nota (untuk editor): url private dimuat dengan token
export function GambarFoto({ url, alt }: { url: string; alt: string }) {
  const [src, setSrc] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    let batal = false;
    urlFoto(url).then((s) => !batal && setSrc(s)).catch((e) => !batal && setErr((e as Error).message));
    return () => { batal = true; };
  }, [url]);
  if (err) return <p className="text-xs text-[var(--danger)]">Foto tidak bisa dimuat (offline atau token salah).</p>;
  return src ? <img src={src} alt={alt} className="w-full rounded-xl border border-[var(--border)]" /> : <p className="text-xs text-[var(--muted)]">Memuat foto…</p>;
}
