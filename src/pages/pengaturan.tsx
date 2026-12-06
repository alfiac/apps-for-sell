import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Seg } from '@/components/ui/seg';
import { gantiMode } from '@/components/fab-menu';
import { getToken, isSimulasi, setToken } from '@/lib/api';
import { useKulak } from '@/lib/store';
import { useBatasNaik, useTeks, useTema, type Teks, type Tema } from '@/lib/tampilan';

type Health = { commit: string; mode: string; db: string; blob: boolean; master: boolean; simulasi: boolean };
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
let installEvent: InstallEvent | null = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e as InstallEvent; });

export default function Pengaturan() {
  const runSync = useKulak((s) => s.runSync);
  const [token, setTok] = useState(getToken);
  const [lihat, setLihat] = useState(false);
  const [tema, setTema] = useTema();
  const [teks, setTeks] = useTeks();
  const [batasNaik, setBatasNaik] = useBatasNaik();
  const [bisaPasang, setBisaPasang] = useState(Boolean(installEvent) && !standalone());
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await (await fetch('/api/system/health', { headers: { 'x-kulak-mode': isSimulasi() ? 'simulasi' : 'utama' } })).json()) as Health,
  });
  useEffect(() => {
    const f = (e: Event) => { e.preventDefault(); installEvent = e as InstallEvent; setBisaPasang(!standalone()); };
    addEventListener('beforeinstallprompt', f);
    return () => removeEventListener('beforeinstallprompt', f);
  }, []);
  const h = health.data;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  return (
    <PageLayout title="Pengaturan" bantuan="pengaturan">
      <Card title="Token aplikasi">
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); setToken(token); toast.success('Token disimpan.'); void runSync(); }}>
          <Field label="Sama dengan APP_TOKEN di server"><Input type={lihat ? 'text' : 'password'} value={token} onChange={(e) => setTok(e.target.value)} autoComplete="off" /></Field>
          <label className="flex items-center gap-2 text-xs text-[var(--muted)]"><input type="checkbox" checked={lihat} onChange={(e) => setLihat(e.target.checked)} /> Tampilkan token</label>
          <Button type="submit" className="self-start">Simpan token</Button>
        </form>
      </Card>
      <Card title="Mode data">
        <p className="mb-2 text-sm">{isSimulasi() ? 'Sedang di MODE SIMULASI: semua catatan masuk ke database latihan, terpisah dari data asli.' : 'Sedang memakai data asli.'}</p>
        <Button variant="outline" onClick={gantiMode}>{isSimulasi() ? 'Kembali ke data asli' : 'Masuk mode simulasi'}</Button>
      </Card>
      <Card title="Tampilan">
        <div className="flex flex-col gap-3">
          <Field label="Ukuran teks"><Seg<Teks> label="Ukuran teks" value={teks} onChange={setTeks} options={[{ value: 'normal', label: 'Normal' }, { value: 'besar', label: 'Besar' }, { value: 'sangat', label: 'Sangat besar' }]} /></Field>
          <Field label="Peringatan harga beli naik"><Seg<string> label="Batas kenaikan harga" value={String(batasNaik)} onChange={(v) => setBatasNaik(Number(v))} options={[{ value: '5', label: '5%' }, { value: '10', label: '10%' }, { value: '20', label: '20%' }, { value: '0', label: 'Mati' }]} /></Field>
          <Field label="Tema"><Seg<Tema> label="Tema" value={tema} onChange={setTema} options={[{ value: 'light', label: 'Terang' }, { value: 'dark', label: 'Gelap' }, { value: 'auto', label: 'Ikuti HP' }]} /></Field>
          <Button variant="outline" className="self-start" onClick={() => { localStorage.removeItem('kulak-fab-pos'); location.reload(); }}>Kembalikan posisi tombol menu</Button>
        </div>
      </Card>
      <Card title="Pasang di HP">
        <p className="text-sm text-[var(--muted)]">{standalone() ? 'Aplikasi sedang berjalan dalam mode terpasang.' : ios ? 'Di iPhone: Safari → Bagikan → Tambahkan ke Layar Utama.' : 'Di Android: tombol Pasang muncul bila tersedia, atau lewat menu browser → Instal aplikasi.'}</p>
        {bisaPasang ? <Button className="mt-2" onClick={async () => { await installEvent?.prompt(); await installEvent?.userChoice.catch(() => {}); installEvent = null; setBisaPasang(false); }}>Pasang aplikasi</Button> : null}
      </Card>
      <p className="text-center text-xs text-[var(--muted)]">
        {health.isError ? 'Server tidak terjangkau (offline).' : h ? `Versi ${h.commit} · ${h.mode === 'simulasi' ? 'MODE SIMULASI · ' : ''}database ${h.db}${h.blob ? '' : ' · penyimpanan foto belum diatur'}${h.master ? '' : ' · master belum diatur'}${h.simulasi ? '' : ' · database simulasi belum diatur'}` : 'Memeriksa server…'}
      </p>
    </PageLayout>
  );
}
