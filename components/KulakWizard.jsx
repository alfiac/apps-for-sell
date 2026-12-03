'use client';

// Alur input kulak 3 langkah, semuanya di browser kecuali simpan:
//   1. Foto nota -> OCR (tesseract.js dari CDN, jalan di perangkat)
//   2. Koreksi teks per baris (parser yang sama dengan server)
//   3. Mapping: cek produk lama/baru, pilih toko, simpan -> POST /api/pembelian
import { useEffect, useMemo, useState } from 'react';
import Script from 'next/script';
import { parseText } from '@/lib/parser';

const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const today = () => new Date().toISOString().slice(0, 10);
const STEPS = ['1. Foto & teks', '2. Koreksi', '3. Mapping & simpan'];

export default function KulakWizard() {
  const [step, setStep] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [nota, setNota] = useState({ engine: 'manual', confidence: null });
  const [koreksi, setKoreksi] = useState('');
  const [supplier, setSupplier] = useState('');
  const [tanggal, setTanggal] = useState(today());
  const [tokoKode, setTokoKode] = useState('A');
  const [status, setStatus] = useState({ produk: {}, msg: '', saving: false });

  const parsed = useMemo(() => parseText(koreksi), [koreksi]);
  const valid = parsed.filter((p) => !p.error);
  const total = valid.reduce((s, p) => s + Math.round(p.qty * p.harga), 0);

  // Langkah 3: tanyakan ke server mana produk yang sudah ada.
  useEffect(() => {
    if (step !== 2 || valid.length === 0) return;
    let aktif = true;
    fetch('/api/produk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nama: valid.map((p) => p.nama) }),
    })
      .then((r) => r.json())
      .then((rows) => {
        if (!aktif || !Array.isArray(rows)) return;
        setStatus((s) => ({ ...s, produk: Object.fromEntries(rows.map((r) => [r.nama, r])) }));
      })
      .catch(() => {});
    return () => { aktif = false; };
  }, [step, koreksi]); // eslint-disable-line react-hooks/exhaustive-deps

  async function onFoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!window.Tesseract) {
      setOcrStatus('Mesin OCR belum termuat (perlu internet sekali). Tempel teks secara manual.');
      return;
    }
    setOcrStatus('Membaca foto… (pertama kali bisa lama)');
    try {
      const { data } = await window.Tesseract.recognize(file, 'ind+eng', {
        logger: (m) => {
          if (m.status === 'recognizing text') setOcrStatus(`Membaca foto… ${Math.round(m.progress * 100)}%`);
        },
      });
      setOcrText(data.text.trim());
      setNota({ engine: 'tesseract.js@5', confidence: data.confidence ?? null });
      setOcrStatus(`Selesai (keyakinan OCR ${Math.round(data.confidence ?? 0)}%). Periksa teks lalu lanjut.`);
    } catch (err) {
      setOcrStatus('OCR gagal: ' + err.message + '. Tempel teks manual.');
    }
  }

  async function simpan() {
    setStatus((s) => ({ ...s, saving: true, msg: '' }));
    try {
      const res = await fetch('/api/pembelian', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tanggal, supplier, tokoKode, koreksiText: koreksi, nota: { ...nota, ocrText } }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Gagal menyimpan');
      setStatus({ produk: {}, saving: false, msg: `Tersimpan: ${out.jumlahItem} item ke Toko ${out.tokoKode} (${out.produkBaru} produk baru), total ${rp(out.total)}.` });
      setKoreksi('');
      setOcrText('');
      setNota({ engine: 'manual', confidence: null });
    } catch (err) {
      setStatus((s) => ({ ...s, saving: false, msg: err.message }));
    }
  }

  return (
    <>
      <Script src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js" strategy="lazyOnload" />

      <nav className="steps">
        {STEPS.map((s, i) => (
          <button key={s} className={i === step ? 'active' : ''} onClick={() => setStep(i)}>{s}</button>
        ))}
      </nav>

      {step === 0 && (
        <section>
          <h2>Foto nota / scan</h2>
          <input type="file" accept="image/*" capture="environment" onChange={onFoto} />
          <p className="muted">{ocrStatus}</p>
          <label>Atau tempel teks hasil scan
            <textarea rows={8} value={ocrText} onChange={(e) => setOcrText(e.target.value)}
              placeholder={'Indomie Goreng 5 x 3500\nGula Pasir 2 x 14000'} />
          </label>
          <button className="primary" onClick={() => { setKoreksi(ocrText); setStep(1); }}>Lanjut ke koreksi →</button>
        </section>
      )}

      {step === 1 && (
        <section>
          <h2>Koreksi teks</h2>
          <p className="muted">Satu baris = satu item. Format: <code>Nama 5 x 3500</code>. Baris merah belum valid.</p>
          <textarea rows={12} value={koreksi} onChange={(e) => setKoreksi(e.target.value)} />
          <p className="muted">{valid.length} valid, {parsed.length - valid.length} error</p>
          {parsed.map((p, i) => (
            <div key={i} className={'row ' + (p.error ? 'err' : 'ok')}>
              {p.error ? `✖ ${p.raw} — ${p.error}` : `✔ ${p.nama} · ${p.qty} × ${rp(p.harga)}`}
            </div>
          ))}
          <button className="primary" disabled={!parsed.length} onClick={() => setStep(2)}>Lanjut ke mapping →</button>
        </section>
      )}

      {step === 2 && (
        <section>
          <h2>Mapping & simpan</h2>
          <div className="grid">
            <label>Toko penjual (supplier)
              <input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Nama toko grosir" />
            </label>
            <label>Tanggal
              <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
            </label>
            <label>Simpan stok ke
              <select value={tokoKode} onChange={(e) => setTokoKode(e.target.value)}>
                <option value="A">Toko A</option>
                <option value="B">Toko B</option>
              </select>
            </label>
          </div>
          <table>
            <thead><tr><th>Nama</th><th>Qty</th><th>Harga</th><th>Subtotal</th><th>Produk</th></tr></thead>
            <tbody>
              {parsed.map((p, i) => {
                const cek = status.produk[p.nama];
                return (
                  <tr key={i} className={p.error ? 'err' : ''}>
                    <td>{p.nama}</td>
                    <td>{p.qty ?? '-'}</td>
                    <td>{p.harga != null ? rp(p.harga) : '-'}</td>
                    <td>{p.error ? '-' : rp(Math.round(p.qty * p.harga))}</td>
                    <td>{p.error ? p.error : cek ? (cek.produkId ? `produk lama (${cek.namaMaster})` : 'produk baru') : '…'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p><strong>Total: {rp(total)}</strong></p>
          <p className="muted">{status.msg}</p>
          <button className="primary" disabled={status.saving || !valid.length} onClick={simpan}>
            {status.saving ? 'Menyimpan…' : 'Simpan pembelian'}
          </button>
        </section>
      )}
    </>
  );
}
