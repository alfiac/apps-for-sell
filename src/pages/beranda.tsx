import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChevronRight, FlaskConical, Image, PencilLine, PlayCircle } from 'lucide-react';
import { PageLayout } from '@/components/app-shell';
import { Card, StatCard } from '@/components/ui/card';
import { gantiMode, useBukaContoh } from '@/components/fab-menu';
import { useBantuan } from '@/components/bantuan';
import { isSimulasi } from '@/lib/api';
import { daftarUtang } from '@/legacy/core.js';
import { belanjaBulanIni, getCaraNilai, hitungKulak, hitungNilai } from '@/lib/hitung';
import { MENU } from '@/lib/menu';
import { useNota } from '@/lib/nota';
import { useKulak } from '@/lib/store';
import { angka, hariLokal, rupiah } from '@/lib/utils';
import { useToko } from '@/lib/toko';

const tile = 'flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-left hover:bg-[var(--border)]/50';
// Di luar komponen halaman: kalau didefinisikan di dalam, React menganggapnya komponen baru tiap render (dibongkar-pasang)
function Tile({ icon: Icon, label, ket, onClick, to }: { icon: typeof Image; label: string; ket: string; onClick?: () => void; to?: string }) {
  const isi = (<><Icon className="size-7 shrink-0 text-[var(--accent)]" /><span className="flex flex-col"><strong className="text-sm">{label}</strong><small className="text-xs text-[var(--muted)]">{ket}</small></span></>);
  return to ? <Link to={to} className={tile}>{isi}</Link> : <button type="button" onClick={onClick} className={tile}>{isi}</button>;
}

const sapaan = () => { const j = new Date().getHours(); return j < 11 ? 'Selamat pagi' : j < 15 ? 'Selamat siang' : j < 18 ? 'Selamat sore' : 'Selamat malam'; };

export default function Beranda() {
  const tk = useToko();
  const db = useKulak((s) => s.db);
  const nav = useNavigate();
  const bukaContoh = useBukaContoh();
  const bukaBantuan = useBantuan((s) => s.buka);
  const bukaKosong = useNota((s) => s.bukaKosong);
  // ringkasan hanya dihitung ulang bila data berubah (store membuat referensi db baru di setiap perubahan)
  const { bulan, nilai, kulak, utang } = useMemo(
    () => ({ bulan: belanjaBulanIni(db), nilai: hitungNilai(db, getCaraNilai()), kulak: hitungKulak(db), utang: daftarUtang(db, hariLokal()) }),
    [db],
  );
  const ingatUtang = utang.telat.jumlah + utang.segera.jumlah;

  return (
    <PageLayout title={sapaan()} back={null} bantuan="beranda">
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Belanja bulan ini" value={rupiah(bulan.total)} hint={`${angka(bulan.nota)} nota`} />
        <StatCard label="Nilai stok" value={rupiah(nilai.total)} hint={tk.aktif.map((x) => x.nama).join(' + ')} />
      </div>
      {db.outbox.length ? <p className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm">{angka(db.outbox.length)} catatan menunggu dikirim</p> : null}
      {kulak.length ? (
        <button type="button" onClick={() => nav('/stok#kulak')} className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--warning)] p-3 text-left">
          <span className="flex flex-col"><strong>{kulak.length} barang perlu kulak</strong><span className="text-sm">{kulak.slice(0, 3).map((x) => x.nama).join(', ')}{kulak.length > 3 ? ', …' : ''}</span></span>
          <ChevronRight className="size-5" />
        </button>
      ) : null}
      {utang.nota.length ? (
        <button type="button" onClick={() => nav('/utang')} className={`flex items-center justify-between gap-2 rounded-2xl p-3 text-left ${ingatUtang ? 'bg-[var(--warning)]' : 'border border-[var(--border)] bg-[var(--card)]'}`}>
          <span className="flex flex-col">
            <strong>Utang supplier {rupiah(utang.total)}</strong>
            <span className="text-sm">{utang.telat.jumlah ? `${utang.telat.jumlah} nota lewat jatuh tempo (${rupiah(utang.telat.total)})` : utang.segera.jumlah ? `${utang.segera.jumlah} nota jatuh tempo dalam 3 hari` : `${utang.nota.length} nota tempo`}</span>
          </span>
          <ChevronRight className="size-5" />
        </button>
      ) : null}
      <Card>
        <div className="grid gap-2 sm:grid-cols-2">
          {MENU.filter((m) => ['/catat', '/stok', '/laporan', '/master', '/pengaturan'].includes(m.href)).slice(0, 1).map((m) => <Tile key={m.href} icon={m.icon} label={m.label} ket={m.ket} to={m.href} />)}
          <Tile icon={PencilLine} label="Catat tanpa foto" ket="Ketik barang yang dibeli satu per satu" onClick={() => { bukaKosong(); nav('/nota'); }} />
          {MENU.filter((m) => ['/stok', '/laporan'].includes(m.href)).map((m) => <Tile key={m.href} icon={m.icon} label={m.label} ket={m.ket} to={m.href} />)}
          <Tile icon={Image} label="Coba contoh nota" ket="Latihan memakai foto nota contoh" onClick={bukaContoh} />
          {MENU.filter((m) => ['/master', '/pengaturan'].includes(m.href)).map((m) => <Tile key={m.href} icon={m.icon} label={m.label} ket={m.ket} to={m.href} />)}
          <Tile icon={FlaskConical} label={isSimulasi() ? 'Keluar simulasi' : 'Mode simulasi'} ket="Latihan dengan database terpisah" onClick={gantiMode} />
          <Tile icon={PlayCircle} label="Cara pakai" ket="Penjelasan singkat langkah demi langkah" onClick={() => bukaBantuan('beranda')} />
        </div>
      </Card>
    </PageLayout>
  );
}
