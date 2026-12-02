import { parseText, emptyDb, applyPurchase, ensureStok } from './core.js';

const STORAGE_KEY = 'kulak-db-v1';

// ---------- penyimpanan (localStorage dibungkus try/catch) ----------
function loadDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyDb();
    const db = JSON.parse(raw);
    for (const pid of Object.keys(db.produk ?? {})) ensureStok(db, pid);
    return db;
  } catch {
    return emptyDb();
  }
}
function saveDb() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    alert('Gagal menyimpan ke perangkat: ' + e.message);
  }
}

let db = loadDb();
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');

// ---------- navigasi tab ----------
function showTab(name) {
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + name));
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'data') renderData();
}
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------- 1. OCR ----------
$('foto').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!window.Tesseract) {
    $('ocr-status').textContent = 'Mesin OCR belum termuat (cek koneksi sekali untuk unduh). Tempel teks secara manual.';
    return;
  }
  $('ocr-status').textContent = 'Membaca foto… (pertama kali bisa lama)';
  try {
    const { data } = await window.Tesseract.recognize(file, 'ind+eng', {
      logger: (m) => {
        if (m.status === 'recognizing text') $('ocr-status').textContent = `Membaca foto… ${Math.round(m.progress * 100)}%`;
      },
    });
    $('raw').value = data.text.trim();
    $('ocr-status').textContent = 'Selesai. Periksa teks lalu lanjut ke koreksi.';
  } catch (err) {
    $('ocr-status').textContent = 'OCR gagal: ' + err.message + '. Tempel teks manual.';
  }
});

$('btn-ke-koreksi').addEventListener('click', () => {
  $('koreksi').value = $('raw').value;
  renderPreview();
  showTab('koreksi');
});

// ---------- 2. KOREKSI ----------
let parsed = [];
function renderPreview() {
  parsed = parseText($('koreksi').value);
  $('preview').innerHTML = parsed.length
    ? `<p class="muted">${parsed.filter((p) => !p.error).length} valid, ${parsed.filter((p) => p.error).length} error</p>` +
      parsed.map((p) => (p.error
        ? `<div class="row err">✖ ${esc(p.raw)} — ${esc(p.error)}</div>`
        : `<div class="row ok">✔ ${esc(p.nama)} · ${p.qty} × ${rp(p.harga)}</div>`)).join('')
    : '<p class="muted">Belum ada baris.</p>';
}
$('koreksi').addEventListener('input', renderPreview);

$('btn-ke-mapping').addEventListener('click', () => {
  renderPreview();
  if (!parsed.length) return alert('Belum ada item.');
  renderMapping();
  showTab('mapping');
});

// ---------- 3. MAPPING ----------
function renderMapping() {
  $('tanggal').value ||= new Date().toISOString().slice(0, 10);
  const tbody = document.querySelector('#tabel-mapping tbody');
  let total = 0;
  tbody.innerHTML = parsed.map((p) => {
    const sub = p.error ? 0 : p.qty * p.harga;
    total += sub;
    const produkLama = p.error ? null : Object.values(db.produk).find((x) => x.nama.toLowerCase() === p.nama.toLowerCase());
    return `<tr class="${p.error ? 'err' : ''}">
      <td>${esc(p.nama)}</td>
      <td>${p.qty ?? '-'}</td>
      <td>${p.harga != null ? rp(p.harga) : '-'}</td>
      <td>${p.error ? '-' : rp(sub)}</td>
      <td>${p.error ? esc(p.error) : (produkLama ? 'produk lama' : 'produk baru')}</td>
    </tr>`;
  }).join('');
  $('total').textContent = rp(total);
}

$('btn-simpan').addEventListener('click', () => {
  try {
    const rec = applyPurchase(db, {
      tanggal: $('tanggal').value,
      supplier: $('supplier').value,
      tokoSimpan: $('toko-simpan').value,
      items: parsed,
    });
    saveDb();
    $('simpan-msg').textContent = `Tersimpan: ${rec.items.length} item ke Toko ${rec.tokoSimpan}.`;
    $('koreksi').value = '';
    $('raw').value = '';
    parsed = [];
    renderMapping();
  } catch (err) {
    $('simpan-msg').textContent = err.message;
  }
});

// ---------- DATA ----------
function renderData() {
  const rows = Object.values(db.produk).map((p) => {
    const s = ensureStok(db, p.id);
    return `<tr><td>${esc(p.nama)}</td><td>${s.A}</td><td>${s.B}</td></tr>`;
  });
  document.querySelector('#tabel-stok tbody').innerHTML = rows.join('') || '<tr><td colspan="3" class="muted">Belum ada produk</td></tr>';
  $('riwayat').innerHTML = [...db.pembelian].reverse().map((r) =>
    `<li><strong>${esc(r.tanggal)}</strong> · ${esc(r.supplier || '-')} → Toko ${r.tokoSimpan} · ${r.items.length} item · ${rp(r.total)}</li>`
  ).join('') || '<li class="muted">Belum ada pembelian</li>';
}

showTab('input');
