import { parseText, emptyDb, applyPurchase, ensureStok, buildPayload } from './core.js';
import { fotoPut, fotoGet, fotoDel, compressImage } from './idb.js';
import { syncNow } from './sync.js';

const STORAGE_KEY = 'kulak-db-v1';
const TOKEN_KEY = 'kulak-token';

// ---------- penyimpanan lokal (localStorage dibungkus try/catch) ----------
function loadDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const db = raw ? JSON.parse(raw) : emptyDb();
    for (const pid of Object.keys(db.produk ?? {})) ensureStok(db, pid);
    db.outbox ??= [];
    return db;
  } catch {
    return { ...emptyDb(), outbox: [] };
  }
}
function saveDb() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    alert('Gagal menyimpan ke perangkat: ' + e.message);
  }
}
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) ?? ''; } catch { return ''; } };
const setToken = (t) => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* abaikan */ } };

let db = loadDb();
let currentFotoId = null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- navigasi tab ----------
function showTab(name) {
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + name));
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'data') renderData();
}
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------- 1. FOTO + OCR ----------
$('foto').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  // simpan versi kecil foto di perangkat untuk di-upload nanti
  try {
    const small = await compressImage(file);
    if (currentFotoId) await fotoDel(currentFotoId).catch(() => {});
    currentFotoId = newId();
    await fotoPut(currentFotoId, small);
    $('foto-preview').src = URL.createObjectURL(small);
    $('foto-preview').hidden = false;
  } catch (err) {
    currentFotoId = null;
    $('ocr-status').textContent = 'Foto tidak bisa disimpan: ' + err.message;
  }

  if (!window.Tesseract) {
    $('ocr-status').textContent = 'Mesin OCR belum termuat (perlu internet sekali untuk unduh). Tempel teks secara manual.';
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
    const input = {
      tanggal: $('tanggal').value || new Date().toISOString().slice(0, 10),
      supplier: $('supplier').value,
      tokoSimpan: $('toko-simpan').value,
      items: parsed,
    };
    const rec = applyPurchase(db, input); // langsung terlihat di perangkat, walau offline
    db.outbox.push(buildPayload({ ...input, clientId: newId(), rawText: $('koreksi').value, fotoId: currentFotoId }));
    saveDb();
    $('simpan-msg').textContent = `Tersimpan di perangkat: ${rec.items.length} item ke Toko ${rec.tokoSimpan}. Mengirim ke server…`;
    $('koreksi').value = '';
    $('raw').value = '';
    $('foto').value = '';
    $('foto-preview').hidden = true;
    currentFotoId = null;
    parsed = [];
    renderMapping();
    runSync();
  } catch (err) {
    $('simpan-msg').textContent = err.message;
  }
});

// ---------- SINKRON ----------
let syncing = false;
function setStatus(state, text) {
  const el = $('sync-status');
  el.dataset.state = state;
  el.textContent = text;
}
async function runSync() {
  if (syncing) return;
  syncing = true;
  setStatus('busy', 'Menyinkronkan…');
  await syncNow({
    getDb: () => db,
    setDb: (next) => { db = next; },
    saveDb,
    fotoGet,
    fotoDel,
    token: getToken(),
    onStatus: setStatus,
  });
  syncing = false;
  if (document.querySelector('#tab-data.active')) renderData();
}
window.addEventListener('online', runSync);
$('btn-sync').addEventListener('click', runSync);
$('token').value = getToken();
$('token').addEventListener('change', () => { setToken($('token').value.trim()); runSync(); });

// ---------- DATA ----------
function renderData() {
  const rows = Object.values(db.produk).map((p) => {
    const s = ensureStok(db, p.id);
    return `<tr><td>${esc(p.nama)}</td><td>${s.A}</td><td>${s.B}</td></tr>`;
  });
  document.querySelector('#tabel-stok tbody').innerHTML = rows.join('') || '<tr><td colspan="3" class="muted">Belum ada produk</td></tr>';

  $('antrean').innerHTML = db.outbox.length
    ? db.outbox.map((o) => `<li>${esc(o.tanggal)} · ${esc(o.supplier || '-')} → Toko ${o.tokoSimpan} · ${o.items.length} item${o.fotoId ? ' · ada foto' : ''}${o.error ? ` <span class="err-text">${esc(o.error)}</span>` : ''}</li>`).join('')
    : '<li class="muted">Tidak ada. Semua sudah terkirim.</li>';

  $('riwayat').innerHTML = [...db.pembelian].reverse().map((r) =>
    `<li><strong>${esc(r.tanggal)}</strong> · ${esc(r.supplier || '-')} → Toko ${r.tokoSimpan} · ${r.items.length} item · ${rp(r.total)}` +
    (r.fotoUrl ? ` · <a href="${esc(r.fotoUrl)}" target="_blank" rel="noopener">lihat nota</a>` : '') + '</li>'
  ).join('') || '<li class="muted">Belum ada pembelian</li>';
}

showTab('input');
runSync();
