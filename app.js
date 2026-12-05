import {
  emptyDb, ensureStok, normKey,
  applyPurchase, applyEdit, applyOpname,
  buildPayload, buildEditPayload, buildOpnamePayload,
  validateRow, rowsFromLines, summarizeRows, parseAngka,
  detectTotal, bestMatch, diffItems, barisTumpangTindih,
  applyPindah, buildPindahPayload, detailProduk, peringatanNota,
  applyBatal, buildBatalPayload,
  buildBatasPayload, perluKulak, nilaiStok,
} from './core.js';
import { fotoPut, fotoGet, fotoDel, prepareImage } from './idb.js';
import { syncNow } from './sync.js';
import { initMaster, openMaster } from './master-ui.js';
import { initFab } from './fab.js';
import { getMode, isSimulasi, modeHeaders, setMode, kunciData } from './mode.js';
import { pasangTombolBantuan, bukaBantuan, bantuanPertamaKali, resetBantuan } from './bantuan.js';
import { initLaporan, muatLaporan, ringkasBulanIni } from './laporan-ui.js';

// data lokal dipisah per mode: kulak-db-v1 (asli) dan kulak-db-v1-simulasi (latihan)
const STORAGE_KEY = kunciData('kulak-db-v1');
const TOKEN_KEY = 'kulak-token';
const OCR_ENGINE = 'tesseract.js@5.1.1';
const OCR_LANG = 'ind+eng';

// ---------- penyimpanan lokal (localStorage dibungkus try/catch) ----------
function loadDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const db = raw ? JSON.parse(raw) : emptyDb();
    for (const pid of Object.keys(db.produk ?? {})) ensureStok(db, pid);
    db.outbox ??= [];
    db.opname ??= [];
    db.alias ??= {};
    db.batas ??= {};
    db.harga ??= {};
    return db;
  } catch {
    return { ...emptyDb(), outbox: [], opname: [], alias: {} };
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

// Foto + OCR untuk nota yang sedang diinput
let halaman = []; // foto-foto nota yang sedang diinput, lihat bagian FOTO

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const num = (n) => Number(n || 0).toLocaleString('id-ID');
const today = () => new Date().toISOString().slice(0, 10);
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const authHeaders = () => ({ ...(getToken() ? { 'x-app-token': getToken() } : {}), ...modeHeaders() });

// ---------- navigasi tab ----------
let currentTab = 'input';
function showTab(name) {
  currentTab = name;
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + name));
  document.querySelectorAll('.menu-item[data-go]').forEach((b) => b.classList.toggle('current', b.dataset.go === name));
  if (name === 'data') renderData();
  if (name === 'nota') renderEditor();
  if (name === 'master') openMaster();
  if (name === 'laporan') muatLaporan();
  if (name === 'beranda') renderBeranda();
  bantuanPertamaKali(name);
  window.scrollTo({ top: 0 });
}

// ---------- menu mengambang ----------
const menu = $('menu');
initFab($('fab'), () => (menu.open ? menu.close() : menu.showModal()));
// keyboard: Enter/Spasi tetap membuka menu
$('fab').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); menu.showModal(); } });
document.querySelectorAll('dialog').forEach((d) => {
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }); // klik di luar = tutup
});
menu.addEventListener('click', (e) => {
  const item = e.target.closest('.menu-item');
  if (!item) return;
  menu.close();
  if (item.dataset.go) showTab(item.dataset.go);
  else if (item.dataset.act === 'contoh') openContoh();
  else if (item.dataset.act === 'pasang') pasang();
  else if (item.dataset.act === 'simulasi') gantiMode();
});

// ---------- contoh nota (foto simulasi untuk mencoba OCR) ----------
async function openContoh() {
  if (!isSimulasi()) {
    if (!confirm('Contoh nota dijalankan di MODE SIMULASI, supaya latihan tidak tercampur dengan data asli. Pindah ke mode simulasi sekarang?')) return;
    setMode('simulasi', { bukaContoh: true });
    return;
  }
  const dlg = $('contoh');
  const list = $('contoh-list');
  dlg.showModal();
  bantuanPertamaKali('contoh');
  if (list.childElementCount) return;
  try {
    const items = await (await fetch('/samples/index.json')).json();
    list.innerHTML = items.map((s) => `
      <button class="contoh-item" data-src="/samples/${esc(s.file)}" data-files="${esc((s.files ?? [s.file]).join(','))}">
        <img src="/samples/${esc(s.file)}" alt="" loading="lazy" />
        <strong>${esc(s.judul)}</strong><small>${esc(s.ket)}</small>
      </button>`).join('');
  } catch {
    list.innerHTML = '<p class="muted">Contoh nota tidak bisa dimuat (offline?).</p>';
  }
}
$('contoh-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('.contoh-item');
  if (!btn) return;
  $('contoh').close();
  showTab('input');
  // contoh bisa terdiri dari beberapa foto (nota panjang): foto berikutnya diproses sebagai lanjutan
  const files = btn.dataset.files.split(',');
  for (const [i, nama] of files.entries()) {
    const blob = await (await fetch('/samples/' + nama)).blob();
    await prosesFoto(new File([blob], nama, { type: blob.type || 'image/jpeg' }), i > 0);
  }
});

// ---------- 1. FOTO + OCR + koreksi per baris (bisa beberapa foto untuk nota panjang) ----------
// halaman: [{ foto: { id, url, width, height, bitmap }, ocr: { width, height, text, lines } | null, gt: [{ text, abaikan, dup }] }]
const MAKS_FOTO = 5;
let tambahHalaman = false; // true bila foto berikutnya ditambahkan sebagai lanjutan, bukan mengganti

async function resetFoto() {
  for (const h of halaman) {
    await fotoDel(h.foto.id).catch(() => {});
    URL.revokeObjectURL(h.foto.url);
    h.foto.bitmap?.close?.();
  }
  halaman = [];
}
const adaOcr = () => halaman.some((h) => h.ocr && h.ocr.lines.length);

function showFotoCard(show) {
  $('foto-card').hidden = !show;
  $('foto-drop').hidden = show;
}
function renderStrip() {
  $('foto-strip').hidden = halaman.length < 2;
  $('foto-strip').innerHTML = halaman.map((h, i) => `<figure><img src="${h.foto.url}" alt="Foto ${i + 1}" /><figcaption>Foto ${i + 1}</figcaption></figure>`).join('');
  $('tambah-wrap').hidden = halaman.length === 0 || halaman.length >= MAKS_FOTO;
}

// seret dan lepas foto (desktop)
const drop = $('foto-drop');
['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('drag')));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file || !file.type.startsWith('image/')) return;
  const dt = new DataTransfer();
  dt.items.add(file);
  $('foto').files = dt.files;
  $('foto').dispatchEvent(new Event('change'));
});

// tombol "+ Foto lanjutan" / "+ Dari galeri": foto berikutnya ditambahkan, tidak mengganti
document.querySelectorAll('label[data-tambah]').forEach((l) => l.addEventListener('click', () => { tambahHalaman = true; }));
$('btn-ulang-foto').addEventListener('click', async () => {
  await resetFoto();
  $('foto').value = '';
  $('ocr-status').textContent = '';
  renderBaris();
  renderStrip();
  showFotoCard(false);
});

// kamera: teruskan ke input utama supaya diproses sama persis
$('foto-kamera').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const dt = new DataTransfer();
  dt.items.add(file);
  $('foto').files = dt.files;
  e.target.value = '';
  $('foto').dispatchEvent(new Event('change'));
});
// label tombol bisa dibuka dengan Enter/Spasi (keyboard)
document.querySelectorAll('label[for="foto"], label[for="foto-kamera"]').forEach((l) => l.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (l.dataset.tambah !== undefined) tambahHalaman = true; $(l.htmlFor).click(); }
}));

$('foto').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const lanjutan = tambahHalaman && halaman.length > 0;
  tambahHalaman = false;
  prosesFoto(file, lanjutan);
});

// Proses satu foto: simpan, OCR, lalu tampilkan barisnya. lanjutan = tambahkan ke foto sebelumnya.
async function prosesFoto(file, lanjutan) {
  if (!lanjutan) await resetFoto();
  if (halaman.length >= MAKS_FOTO) { $('ocr-status').textContent = `Maksimal ${MAKS_FOTO} foto per nota.`; return; }
  const no = halaman.length + 1;
  showFotoCard(true);
  $('ocr-status').textContent = `Memproses foto ${no}…`;
  if (!lanjutan) { $('foto-preview').removeAttribute('src'); renderBaris(); }

  let hal;
  try {
    const img = await prepareImage(file);
    const id = newId();
    await fotoPut(id, img.blob);
    hal = { foto: { id, url: URL.createObjectURL(img.blob), width: img.width, height: img.height, bitmap: await createImageBitmap(img.blob), blob: img.blob }, ocr: null, gt: [] };
    halaman.push(hal);
    $('foto-preview').src = hal.foto.url;
    renderStrip();
  } catch (err) {
    $('ocr-status').textContent = `Foto ${no} tidak bisa diproses: ${err.message}`;
    return;
  }

  if (!window.Tesseract) {
    $('ocr-status').textContent = 'Mesin OCR belum termuat (perlu internet sekali untuk unduh). Ketik teks nota di bawah, atau isi langsung di tabel.';
    return;
  }
  $('ocr-status').textContent = `Membaca foto ${no}… (pertama kali bisa lama)`;
  try {
    // OCR pada foto yang disimpan, supaya posisi baris cocok untuk dataset
    const { data } = await window.Tesseract.recognize(hal.foto.blob, OCR_LANG, {
      logger: (m) => {
        if (m.status === 'recognizing text') $('ocr-status').textContent = `Membaca foto ${no}… ${Math.round(m.progress * 100)}%`;
      },
    });
    const lines = (data.lines ?? [])
      .map((l) => ({
        text: l.text.replace(/\s+/g, ' ').trim(),
        conf: Math.round(l.confidence ?? 0),
        bbox: [l.bbox.x0, l.bbox.y0, l.bbox.x1, l.bbox.y1].map(Math.round),
      }))
      .filter((l) => l.text);
    hal.ocr = { width: hal.foto.width, height: hal.foto.height, text: data.text, lines };
    hal.gt = lines.map((l) => ({ text: l.text, abaikan: false }));
    // baris di awal foto lanjutan yang sama dengan akhir foto sebelumnya: tandai abaikan
    let dup = 0;
    const sebelumnya = [...halaman].slice(0, -1).reverse().find((h) => h.ocr);
    if (sebelumnya) {
      dup = barisTumpangTindih(sebelumnya.gt.filter((g) => !g.abaikan).map((g) => g.text), hal.gt.map((g) => g.text));
      for (let i = 0; i < dup; i++) Object.assign(hal.gt[i], { abaikan: true, dup: true });
    }
    $('ocr-status').textContent = lines.length
      ? `Foto ${no}: terbaca ${lines.length} baris${dup ? `, ${dup} baris sama dengan foto sebelumnya dilewati` : ''}. Cocokkan setiap baris dengan potongan gambarnya.`
      : `Foto ${no}: tidak ada teks terbaca.`;
    renderBaris();
    if (lanjutan) document.querySelector(`#baris-list [data-halaman="${halaman.length - 1}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  } catch (err) {
    $('ocr-status').textContent = `OCR foto ${no} gagal: ${err.message}. Ketik teks nota di bawah, atau isi langsung di tabel.`;
  }
}

function renderBaris() {
  const ocrMode = adaOcr();
  $('baris-wrap').hidden = !ocrMode;
  $('manual-wrap').hidden = ocrMode;
  const list = $('baris-list');
  if (!ocrMode) { list.innerHTML = ''; return; }
  const banyak = halaman.length > 1;
  list.innerHTML = halaman.map((h, hi) => !h.ocr ? '' : `
    ${banyak ? `<li class="halaman-judul" data-halaman="${hi}">Foto ${hi + 1}</li>` : ''}
    ${h.ocr.lines.map((l, i) => `
    <li class="${h.gt[i].abaikan ? 'ignored' : ''}">
      <canvas data-crop="${hi}:${i}" aria-label="Potongan gambar foto ${hi + 1} baris ${i + 1}"></canvas>
      <div class="baris-row">
        <input type="text" data-gt="${hi}:${i}" value="${esc(h.gt[i].text)}" aria-label="Teks foto ${hi + 1} baris ${i + 1}" />
        <label class="abaikan"><input type="checkbox" data-abaikan="${hi}:${i}" ${h.gt[i].abaikan ? 'checked' : ''} /> abaikan</label>
      </div>
      <span class="ocr-asli">${h.gt[i].dup ? '<b>Sama dengan foto sebelumnya</b> · ' : ''}OCR: ${esc(l.text)} · yakin ${l.conf}%</span>
    </li>`).join('')}`).join('');
  // gambar potongan baris dari fotonya masing-masing
  list.querySelectorAll('canvas[data-crop]').forEach((cv) => {
    const [hi, i] = cv.dataset.crop.split(':').map(Number);
    const { foto } = halaman[hi];
    const [x0, y0, x1, y1] = halaman[hi].ocr.lines[i].bbox;
    const pad = 4;
    const sx = Math.max(0, x0 - pad);
    const sy = Math.max(0, y0 - pad);
    const sw = Math.min(foto.width - sx, x1 - x0 + pad * 2);
    const sh = Math.min(foto.height - sy, y1 - y0 + pad * 2);
    const scale = Math.min(1, 700 / sw);
    cv.width = Math.max(1, Math.round(sw * scale));
    cv.height = Math.max(1, Math.round(sh * scale));
    if (foto.bitmap) cv.getContext('2d').drawImage(foto.bitmap, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  });
}

const gtDari = (key) => { const [hi, i] = key.split(':').map(Number); return halaman[hi].gt[i]; };
$('baris-list').addEventListener('input', (e) => {
  if (e.target.dataset.gt) gtDari(e.target.dataset.gt).text = e.target.value;
});
$('baris-list').addEventListener('change', (e) => {
  if (!e.target.dataset.abaikan) return;
  gtDari(e.target.dataset.abaikan).abaikan = e.target.checked;
  e.target.closest('li').classList.toggle('ignored', e.target.checked);
});

// Teks nota yang dipakai untuk membangun tabel: semua foto berurutan
function notaLines() {
  if (adaOcr()) return halaman.flatMap((h) => (h.ocr ? h.gt.filter((g) => !g.abaikan).map((g) => g.text) : []));
  return $('raw').value.split(/\r?\n/);
}

// Data untuk dikirim: id foto, OCR per halaman (dengan nomor fotonya) dan koreksinya
function dataFotoUntukSimpan() {
  const pakaiOcr = halaman.map((h, i) => ({ h, i })).filter(({ h }) => h.ocr && h.ocr.lines.length);
  return {
    fotoIds: halaman.map((h) => h.foto.id),
    ocr: pakaiOcr.length ? { engine: OCR_ENGINE, lang: OCR_LANG, halaman: pakaiOcr.map(({ h, i }) => ({ foto: i, ...h.ocr })) } : null,
    ocrGt: pakaiOcr.length ? pakaiOcr.map(({ h }) => h.gt.map(({ text, abaikan }) => ({ text, abaikan }))) : null,
  };
}

$('btn-ke-nota').addEventListener('click', () => {
  const lines = notaLines();
  const rows = rowsFromLines(lines, db.alias);
  const total = detectTotal(lines);
  openEditorNew(rows.length ? rows : [blankRow()], total);
});
$('btn-nota-kosong').addEventListener('click', () => openEditorNew([blankRow(), blankRow(), blankRow()], null));

// ---------- 2. NOTA: tabel editable ----------
// mode 'baru' = pembelian baru, mode 'edit' = mengubah pembelian yang sudah tersimpan
let editor = null;
const blankRow = () => ({ teks: '', nama: '', qty: '', harga: '' });
const rowToItem = (row) => {
  const nama = String(row.nama).trim();
  return { nama, teks: String(row.teks ?? '').trim() || nama, qty: parseAngka(row.qty, { desimal: true }), harga: parseAngka(row.harga) };
};

function openEditorNew(rows, totalNota) {
  editor = { mode: 'baru', recId: null, rows, supplier: '', tanggal: today(), toko: 'A', totalNota: totalNota ? String(totalNota) : '', alasan: '' };
  showTab('nota');
}

function openEditorEdit(rec) {
  editor = {
    mode: 'edit',
    recId: rec.id,
    rows: rec.items.map((it) => ({ teks: it.teks ?? it.nama, nama: it.nama, qty: String(it.qty), harga: String(it.harga) })),
    supplier: rec.supplier,
    tanggal: rec.tanggal,
    toko: rec.tokoSimpan,
    totalNota: rec.totalNota == null ? '' : String(rec.totalNota),
    alasan: '',
    fotoUrls: fotoDari(rec),
  };
  showTab('nota');
}

// daftar foto sebuah pembelian (data lama hanya punya fotoUrl tunggal)
function fotoDari(rec) {
  return rec.fotoUrls?.length ? rec.fotoUrls : rec.fotoUrl ? [rec.fotoUrl] : [];
}

function renderEditor() {
  if (!editor) editor = { mode: 'baru', recId: null, rows: [blankRow()], supplier: '', tanggal: today(), toko: 'A', totalNota: '', alasan: '' };
  const isEdit = editor.mode === 'edit';

  $('edit-banner').hidden = !isEdit;
  if (isEdit) {
    const rec = findRec(editor.recId);
    $('edit-banner-text').textContent = rec
      ? `Mengedit pembelian ${rec.tanggal} · ${rec.supplier || '-'} · Toko ${rec.tokoSimpan}`
      : 'Mengedit pembelian';
  }
  $('alasan-wrap').hidden = !isEdit;
  $('alasan').value = editor.alasan;
  $('btn-simpan').textContent = isEdit ? 'Simpan perubahan' : 'Simpan pembelian';

  // semua foto nota, berurutan (foto baru: dari HP; edit: dari server)
  const daftarFoto = isEdit ? (editor.fotoUrls ?? []) : halaman.map((h) => h.foto.url);
  const wadah = $('nota-foto');
  wadah.hidden = !daftarFoto.length;
  $('nota-foto-kosong').hidden = daftarFoto.length > 0;
  $('nota-foto-kosong').textContent = 'Tidak ada foto. Cocokkan dengan nota fisik.';
  wadah.innerHTML = daftarFoto.map((_, i) => `<figure><img data-i="${i}" alt="Foto nota ${i + 1}" />${daftarFoto.length > 1 ? `<figcaption>Foto ${i + 1}</figcaption>` : ''}</figure>`).join('');
  daftarFoto.forEach((u, i) => urlFoto(u)
    .then((src) => { wadah.querySelector(`img[data-i="${i}"]`).src = src; })
    .catch(() => { $('nota-foto-kosong').hidden = false; $('nota-foto-kosong').textContent = 'Sebagian foto tidak bisa dimuat (offline atau token salah).'; }));
  document.querySelector('#nota-foto-wrap summary').textContent = daftarFoto.length > 1 ? `Lihat foto nota (${daftarFoto.length})` : 'Lihat foto nota';

  $('supplier').value = editor.supplier;
  $('tanggal').value = editor.tanggal;
  $('toko-simpan').value = editor.toko;
  syncSeg();
  $('total-nota').value = editor.totalNota;

  $('produk-list').innerHTML = produkAktif()
    .map((p) => `<option value="${esc(p.nama)}"></option>`).join('');
  $('supplier-list').innerHTML = (db.supplier ?? []).map((s) => `<option value="${esc(s)}"></option>`).join('');

  document.querySelector('#nota-table tbody').innerHTML = editor.rows.map((r, i) => `
    <tr data-i="${i}">
      <td class="no" data-label="#">${i + 1}</td>
      <td class="c-nama" data-label="Nama produk">
        <input data-i="${i}" data-f="nama" value="${esc(r.nama)}" list="produk-list" autocomplete="off" aria-label="Nama produk baris ${i + 1}" />
        <span class="teks-nota" data-teks="${i}"></span>
      </td>
      <td data-label="Qty"><input data-i="${i}" data-f="qty" value="${esc(r.qty)}" inputmode="decimal" aria-label="Qty baris ${i + 1}" /></td>
      <td data-label="Harga satuan"><input data-i="${i}" data-f="harga" value="${esc(r.harga)}" inputmode="numeric" aria-label="Harga baris ${i + 1}" /></td>
      <td class="subtotal num" data-label="Subtotal"></td>
      <td class="status" data-label="Status"></td>
      <td class="c-hapus"><button class="hapus" data-hapus="${i}" title="Hapus baris" aria-label="Hapus baris ${i + 1}">✕</button></td>
    </tr>`).join('');
  editor.rows.forEach((_, i) => updateRowView(i));
  updateSummary();
}

function updateRowView(i) {
  const tr = document.querySelector(`#nota-table tr[data-i="${i}"]`);
  if (!tr) return;
  const row = editor.rows[i];
  const err = validateRow(row);
  for (const f of ['nama', 'qty', 'harga']) {
    const input = tr.querySelector(`input[data-f="${f}"]`);
    input.classList.toggle('invalid', !!err[f]);
    input.title = err[f] ?? '';
  }
  // teks persis di nota, ditampilkan bila berbeda dengan nama produk
  const teksEl = tr.querySelector('.teks-nota');
  const showTeks = row.teks && normKey(row.teks) !== normKey(row.nama);
  teksEl.textContent = showTeks ? `di nota: ${row.teks}` : '';

  const statusEl = tr.querySelector('.status');
  const subEl = tr.querySelector('.subtotal');
  const first = err.nama ?? err.qty ?? err.harga;
  const produkList = produkAktif();
  const lama = Object.values(db.produk).some((p) => p.key === normKey(row.nama));
  const saran = !err.nama && !lama ? bestMatch(row.nama, produkList) : null;
  const saranHtml = saran ? ` <button class="saran" data-pakai="${i}" data-nama="${esc(saran.nama)}" title="Pakai produk ini">mirip: ${esc(saran.nama)}?</button>` : '';
  if (first) {
    statusEl.innerHTML = `<span class="chip bad">${esc(first)}</span>${saranHtml}`;
    subEl.textContent = '—';
  } else {
    const it = rowToItem(row);
    statusEl.innerHTML = (lama ? '<span class="chip ok">produk lama</span>' : '<span class="chip new">produk baru</span>') + saranHtml
      + (row.peringatan ? ` <span class="chip warn">${esc(row.peringatan)}</span>` : '')
      + (row.peringatan && row.saranHarga ? ` <button class="saran" data-harga="${i}" data-nilai="${esc(row.saranHarga)}">harga mungkin ${num(row.saranHarga)}?</button>` : '');
    subEl.textContent = num(it.qty * it.harga);
  }
  tr.classList.toggle('row-bad', !!first);
}

function updateSummary() {
  const s = summarizeRows(editor.rows, editor.totalNota);
  $('total-hitung').textContent = rp(s.total);
  const sel = $('selisih');
  if (s.selisih != null && Math.abs(s.selisih) >= 1) {
    sel.hidden = false;
    sel.textContent = `Selisih ${rp(Math.abs(s.selisih))}: total hitungan ${s.selisih > 0 ? 'lebih kecil' : 'lebih besar'} dari nota. Cek baris yang terlewat atau salah baca.`;
  } else {
    sel.hidden = true;
  }
  const empty = editor.rows.length === 0;
  $('btn-simpan').disabled = s.errors > 0 || empty;
  $('nota-msg').textContent = empty
    ? 'Tambahkan minimal satu baris.'
    : s.errors > 0 ? `${s.errors} baris belum benar (ditandai merah).` : `${editor.rows.length} baris siap disimpan.`;
}

const tbody = document.querySelector('#nota-table tbody');
tbody.addEventListener('input', (e) => {
  const { i, f } = e.target.dataset;
  if (i == null || !f) return;
  const row = editor.rows[Number(i)];
  // baris yang diisi manual: teks di nota mengikuti nama sampai dibedakan
  if (f === 'nama' && !row.teks) row.teks = '';
  row[f] = e.target.value;
  if (f === 'qty' || f === 'harga') { delete row.peringatan; delete row.saranHarga; } // sudah dicek manual
  updateRowView(Number(i));
  updateSummary();
});
tbody.addEventListener('click', (e) => {
  if (e.target.dataset.harga != null) {
    const i = Number(e.target.dataset.harga);
    const row = editor.rows[i];
    row.harga = e.target.dataset.nilai;
    delete row.peringatan;
    delete row.saranHarga;
    const input = document.querySelector(`#nota-table input[data-i="${i}"][data-f="harga"]`);
    if (input) input.value = row.harga;
    updateRowView(i);
    updateSummary();
    return;
  }
  const pakai = e.target.dataset.pakai;
  if (pakai != null) {
    const i = Number(pakai);
    const row = editor.rows[i];
    if (!row.teks) row.teks = row.nama; // simpan teks asli di nota sebelum diganti nama produk
    row.nama = e.target.dataset.nama;
    const input = document.querySelector(`#nota-table input[data-i="${i}"][data-f="nama"]`);
    if (input) input.value = row.nama;
    updateRowView(i);
    updateSummary();
    return;
  }
  const i = e.target.dataset.hapus;
  if (i == null) return;
  editor.rows.splice(Number(i), 1);
  renderEditor();
});
// Enter di kolom harga baris terakhir: tambah baris baru
tbody.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.target.dataset.f !== 'harga') return;
  e.preventDefault();
  if (Number(e.target.dataset.i) === editor.rows.length - 1) addRow();
});
function addRow() {
  editor.rows.push(blankRow());
  renderEditor();
  document.querySelector(`#nota-table input[data-i="${editor.rows.length - 1}"][data-f="nama"]`)?.focus();
}
$('btn-tambah-baris').addEventListener('click', addRow);

$('supplier').addEventListener('input', (e) => { editor.supplier = e.target.value; });
$('tanggal').addEventListener('input', (e) => { editor.tanggal = e.target.value; });
$('toko-simpan').addEventListener('change', (e) => { editor.toko = e.target.value; syncSeg(); });
// tombol Toko A / Toko B mengendalikan select tersembunyi
function syncSeg() {
  const v = $('toko-simpan').value;
  document.querySelectorAll('.seg').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.toko === v)));
}
document.querySelectorAll('.seg').forEach((b) => b.addEventListener('click', () => {
  $('toko-simpan').value = b.dataset.toko;
  $('toko-simpan').dispatchEvent(new Event('change'));
}));
$('total-nota').addEventListener('input', (e) => { editor.totalNota = e.target.value; updateSummary(); });
$('alasan').addEventListener('input', (e) => { editor.alasan = e.target.value; });
$('btn-batal-edit').addEventListener('click', () => { editor = null; showTab('data'); });

const findRec = (id) => db.pembelian.find((r) => r.id === id);

// Pelajari alias di perangkat: teks di nota -> nama produk (server juga mencatatnya)
function learnAlias(items) {
  for (const it of items) {
    const k = normKey(it.teks);
    if (k && k !== normKey(it.nama)) db.alias[k] = it.nama;
  }
}

$('btn-simpan').addEventListener('click', async () => {
  const s = summarizeRows(editor.rows, editor.totalNota);
  if (s.errors > 0 || editor.rows.length === 0) return updateSummary();
  const items = editor.rows.map(rowToItem);
  const input = { tanggal: editor.tanggal || today(), supplier: editor.supplier, tokoSimpan: editor.toko, items };
  const totalNota = s.totalNota;
  // peringatan: tanggal mundur / masa depan, dan produk yang sudah di-opname setelah tanggal nota
  const peringatan = peringatanNota({ tanggal: input.tanggal, toko: input.tokoSimpan, items }, db.opname, today());
  if (peringatan.length && !confirm(`Periksa dulu:\n\n• ${peringatan.join('\n• ')}\n\nTetap simpan?`)) return;

  try {
    if (editor.mode === 'baru') {
      const clientId = newId();
      const rec = applyPurchase(db, input);
      rec.items.forEach((it, i) => { it.teks = items[i].teks; });
      Object.assign(rec, { clientId, lokal: true, totalNota });
      db.outbox.push(buildPayload({
        ...input, clientId, totalNota,
        rawText: notaLines().join('\n'),
        ...dataFotoUntukSimpan(),
      }));
      learnAlias(items);
      saveDb();
      // reset untuk nota berikutnya (foto tetap di IndexedDB sampai terkirim, jadi tidak dihapus di sini)
      for (const h of halaman) { URL.revokeObjectURL(h.foto.url); h.foto.bitmap?.close?.(); }
      halaman = [];
      $('raw').value = '';
      $('foto').value = '';
      showFotoCard(false);
      $('ocr-status').textContent = '';
      renderBaris();
      renderStrip();
      editor = null;
      setStatus('busy', `Tersimpan di perangkat: ${rec.items.length} item ke Toko ${rec.tokoSimpan}.`);
    } else {
      const alasan = editor.alasan.trim();
      if (!alasan) { $('nota-msg').textContent = 'Isi alasan edit dulu.'; $('alasan').focus(); return; }
      const rec = findRec(editor.recId);
      if (!rec) { $('nota-msg').textContent = 'Pembelian tidak ditemukan. Coba sinkron ulang.'; return; }
      const queued = db.outbox.find((o) => (o.type ?? 'pembelian') === 'pembelian' && o.clientId === rec.clientId);
      if (rec.lokal && !queued) {
        $('nota-msg').textContent = 'Pembelian ini baru saja terkirim. Tunggu sinkron selesai, lalu edit lagi.';
        runSync();
        return;
      }
      applyEdit(db, rec, input);
      rec.items.forEach((it, i) => { it.teks = items[i].teks; });
      rec.totalNota = totalNota;
      if (queued) {
        // belum sampai server: cukup ubah isi antrean (OCR dan foto tetap)
        const fotoIds = queued.fotoIds ?? (queued.fotoId ? [queued.fotoId] : []);
        const fotoUrls = queued.fotoUrls ?? (queued.fotoUrl ? [queued.fotoUrl] : []);
        const updated = buildPayload({ ...input, clientId: queued.clientId, rawText: queued.rawText, fotoIds, totalNota, ocr: queued.ocr, ocrGt: queued.ocrGt });
        Object.assign(queued, updated, { fotoUrls });
      } else {
        db.outbox.push(buildEditPayload({ ...input, clientId: newId(), pembelianId: rec.id, alasan, totalNota }));
      }
      learnAlias(items);
      saveDb();
      editor = null;
      setStatus('busy', 'Perubahan tersimpan di perangkat.');
    }
    showTab('data');
    runSync();
  } catch (err) {
    $('nota-msg').textContent = err.message;
  }
});

// ---------- SINKRON ----------
let syncing = false;
function setStatus(state, text) {
  const el = $('sync-status');
  el.dataset.state = state;
  el.textContent = text;
  if ($('status-dlg').open) isiStatusDlg();
  // token salah: buka pop-up sekali supaya bisa langsung diisi
  if (state === 'error' && /Token/.test(text) && !tokenDlgSudahMuncul) {
    tokenDlgSudahMuncul = true;
    bukaStatusDlg();
  }
}
let tokenDlgSudahMuncul = false;

// ---------- pop-up status: detail sinkron + isi token langsung ----------
function isiStatusDlg() {
  const el = $('sync-status');
  $('status-dlg-teks').textContent = el.textContent;
  $('status-dlg-teks').dataset.state = el.dataset.state;
  const n = db.outbox.length;
  $('status-dlg-antrean').textContent = n ? `${n} data menunggu dikirim ke server.` : 'Tidak ada data yang menunggu dikirim.';
}
function bukaStatusDlg() {
  isiStatusDlg();
  $('status-token').value = getToken();
  $('status-dlg').showModal();
  if (/Token/.test($('sync-status').textContent)) setTimeout(() => $('status-token').focus(), 50);
}
$('sync-status').addEventListener('click', bukaStatusDlg);
$('status-lihat').addEventListener('change', (e) => { $('status-token').type = e.target.checked ? 'text' : 'password'; });
$('status-dlg-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  setToken($('status-token').value.trim());
  $('token').value = getToken();
  tokenDlgSudahMuncul = false;
  await runSync();
  isiStatusDlg();
  if ($('sync-status').dataset.state === 'ok') setTimeout(() => $('status-dlg').close(), 700);
});
$('status-sync').addEventListener('click', async () => { await runSync(); isiStatusDlg(); });
// Bila sinkron diminta saat sinkron lain masih berjalan, jalankan sekali lagi setelahnya,
// supaya data yang baru disimpan tidak tertahan sampai sinkron berikutnya.
let syncLagi = false;
async function runSync() {
  if (syncing) { syncLagi = true; return; }
  syncing = true;
  try {
    do {
      syncLagi = false;
      setStatus('busy', 'Menyinkronkan…');
      await syncNow({
        getDb: () => db,
        setDb: (next) => { db = { ...next, alias: { ...db.alias, ...(next.alias ?? {}) } }; },
        saveDb,
        fotoGet,
        fotoDel,
        token: getToken(),
        extraHeaders: modeHeaders(),
        onStatus: setStatus,
      });
    } while (syncLagi);
  } finally {
    syncing = false;
  }
  if (document.querySelector('#tab-data.active')) renderData();
}
window.addEventListener('online', runSync);
$('btn-sync').addEventListener('click', runSync);
$('token').value = getToken();
$('token').addEventListener('change', () => { setToken($('token').value.trim()); runSync(); });

// ---------- DATA: stok, opname, antrean, riwayat ----------
let opnameProdukId = null;

function produkAktif() {
  return Object.values(db.produk).filter((p) => p.aktif !== false);
}
// harga dari riwayat di HP, dipakai bila server belum punya harga (produk baru yang belum tersinkron)
const hargaLokal = (p) => detailProduk(db.pembelian, p).hargaTerakhir;
let caraNilai = 'terakhir';
try { caraNilai = localStorage.getItem('kulak-cara-nilai') || 'terakhir'; } catch { /* abaikan */ }

function renderNilaiDanKulak() {
  const n = nilaiStok(db, caraNilai, hargaLokal);
  document.querySelectorAll('#cara-nilai .seg').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cara === caraNilai)));
  $('nilai-ringkas').innerHTML = `
    <div class="nilai-total"><small>Total nilai stok</small><strong>${rp(n.total)}</strong></div>
    <div><small>Toko A</small><strong>${rp(n.A)}</strong></div>
    <div><small>Toko B</small><strong>${rp(n.B)}</strong></div>`;
  $('nilai-catatan').textContent = (n.tanpaHarga ? `${n.tanpaHarga} produk belum punya harga beli sehingga tidak dihitung. ` : '')
    + 'Stok minus tidak dihitung. Penjualan belum dicatat, jadi angka ini adalah nilai barang masuk sampai opname terakhir.';
  $('nilai-top').innerHTML = n.produk.slice(0, 5).map((p) => `<li><span>${esc(p.nama)}</span><strong>${rp(p.nilai)}</strong></li>`).join('')
    || '<li class="muted">Belum ada stok bernilai.</li>';

  const k = perluKulak(db);
  $('kulak-jumlah').textContent = k.length ? `${k.length} barang` : '';
  $('kulak-list').innerHTML = k.length
    ? k.map((x) => `<li><button class="link-produk" data-detail="${x.produkId}">${esc(x.nama)}</button>
        <span class="chip">Toko ${x.toko}</span>
        <span class="muted small">stok ${num(x.stok)} · batas ${num(x.min)}</span></li>`).join('')
    : `<li class="muted">${Object.values(db.batas).some((b) => b.A != null || b.B != null)
        ? 'Semua stok masih di atas batas minimum.'
        : 'Belum ada batas minimum. Ketuk nama barang di daftar stok, lalu isi "Batas minimum".'}</li>`;
}

function renderData() {
  renderNilaiDanKulak();
  const cari = normKey($('cari-stok').value);
  const arsip = $('tampil-arsip').checked;
  const produk = Object.values(db.produk)
    .filter((p) => {
      const s = ensureStok(db, p.id);
      if (p.aktif === false && !arsip && !s.A && !s.B) return false; // arsip disembunyikan bila stok kosong
      return !cari || p.key.includes(cari);
    })
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  document.querySelector('#tabel-stok tbody').innerHTML = produk.map((p) => {
    const s = ensureStok(db, p.id);
    const b = db.batas[p.id] ?? {};
    const kurang = (t) => b[t] != null && s[t] <= b[t];
    const sel = (t) => `<td class="num ${s[t] < 0 ? 'neg' : ''} ${kurang(t) ? 'kurang' : ''}" title="${b[t] != null ? `Batas minimum ${num(b[t])}` : ''}">${num(s[t])}</td>`;
    return `<tr class="${p.aktif === false ? 'arsip' : ''}">
      <td><button class="link-produk" data-detail="${p.id}">${esc(p.nama)}</button>${kurang('A') || kurang('B') ? ' <span class="chip warn">perlu kulak</span>' : ''}</td>
      ${sel('A')}
      ${sel('B')}
      <td class="aksi-stok"><div class="aksi-wrap"><button class="btn small" data-pindah="${p.id}">Pindah</button><button class="btn small" data-opname="${p.id}">Sesuaikan</button></div></td>
    </tr>`;
  }).join('') || `<tr><td colspan="4" class="muted">${cari ? 'Tidak ada produk yang cocok' : 'Belum ada produk'}</td></tr>`;

  const label = { pembelian: 'Pembelian', edit: 'Edit pembelian', opname: 'Penyesuaian stok', foto: 'Foto susulan', pindah: 'Pindah stok', batas: 'Batas minimum', batal: 'Pembatalan' };
  $('antrean').innerHTML = db.outbox.length
    ? db.outbox.map((o) => {
      const t = o.type ?? 'pembelian';
      const info = t === 'foto'
        ? 'Foto nota menunggu penyimpanan foto diatur di Vercel'
        : t === 'opname'
        ? `${esc(o.nama)} · Toko ${o.tokoKode} → ${num(o.qtyBaru)}`
        : t === 'batal'
        ? `Pembelian #${o.pembelianId} · ${esc(o.alasan)}`
        : t === 'batas'
        ? `${esc(o.nama)} · A ${o.minA ?? '-'} · B ${o.minB ?? '-'}`
        : t === 'pindah'
        ? `${esc(o.nama)} · ${num(o.qty)} dari Toko ${o.dari} ke Toko ${o.ke}`
        : `${esc(o.tanggal)} · ${esc(o.supplier || '-')} → Toko ${o.tokoSimpan} · ${o.items?.length ?? 0} item${(o.fotoIds?.length || o.fotoId) ? ` · ${o.fotoIds?.length || 1} foto` : ''}${o.ocr ? ' · data OCR' : ''}`;
      return `<li><span class="chip">${label[t]}</span> ${info}${o.error ? ` <span class="err-text">${esc(o.error)}</span>` : ''}</li>`;
    }).join('')
    : '<li class="muted">Tidak ada. Semua sudah terkirim.</li>';

  const pendingIds = new Set(db.outbox.filter((o) => (o.type ?? 'pembelian') === 'pembelian').map((o) => o.clientId));
  $('riwayat').innerHTML = [...db.pembelian].reverse().map((r) => `
    <li data-rec="${r.id}">
      <div><strong>${esc(r.tanggal)}</strong> · ${esc(r.supplier || '-')} → Toko ${r.tokoSimpan} · ${r.items.length} item · ${rp(r.total)}
        ${pendingIds.has(r.clientId) ? '<span class="chip new">belum terkirim</span>' : ''}
        ${r.totalNota != null && Math.abs(r.totalNota - r.total) >= 1 ? `<span class="chip bad">selisih nota ${rp(Math.abs(r.totalNota - r.total))}</span>` : ''}
      </div>
      <div class="actions">
        <button class="btn small" data-edit="${r.id}">Edit</button>
        <button class="btn small btn-batal" data-batal="${r.id}">Batalkan</button>
        ${r.revisi && !r.lokal ? `<button class="btn small" data-revisi="${r.id}">Lihat revisi (${r.revisi})</button>` : ''}
        ${fotoDari(r).length === 1 ? `<button class="btn small" data-foto="${esc(fotoDari(r)[0])}">Lihat foto nota</button>`
          : fotoDari(r).map((u, i) => `<button class="btn small" data-foto="${esc(u)}">Foto ${i + 1}</button>`).join('')}
      </div>
    </li>`).join('') || '<li class="muted">Belum ada pembelian</li>';

  $('riwayat-opname').innerHTML = (db.opname ?? []).map((o) =>
    `<li>${esc(o.waktu ?? '')} · ${esc(o.nama)} · Toko ${o.tokoKode}: ${num(o.sebelum)} → ${num(o.sesudah)} · <span class="muted">${esc(o.alasan)}</span></li>`,
  ).join('') || '<li class="muted">Belum ada penyesuaian</li>';
}

document.querySelector('#tabel-stok tbody').addEventListener('click', (e) => {
  const d = e.target.dataset;
  if (d.opname != null) openOpname(Number(d.opname));
  else if (d.pindah != null) openPindah(Number(d.pindah));
  else if (d.detail != null) openDetail(Number(d.detail));
});

// ---------- pindah stok antar toko ----------
let pindahProdukId = null;
function openPindah(produkId) {
  pindahProdukId = produkId;
  $('pindah-nama').textContent = db.produk[produkId].nama;
  const s = ensureStok(db, produkId);
  $('pindah-dari').value = s.A >= s.B ? 'A' : 'B';
  $('pindah-qty').value = '';
  $('pindah-alasan').value = '';
  $('pindah-msg').textContent = '';
  refreshPindah();
  $('opname-form').hidden = true;
  $('pindah-form').hidden = false;
  $('pindah-form').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  $('pindah-qty').focus();
}
function refreshPindah() {
  const dari = $('pindah-dari').value;
  const ke = dari === 'A' ? 'B' : 'A';
  const s = ensureStok(db, pindahProdukId);
  $('pindah-ke').textContent = `Toko ${ke}`;
  $('pindah-info').textContent = `Stok sekarang: Toko A ${num(s.A)} · Toko B ${num(s.B)}`;
}
$('pindah-dari').addEventListener('change', refreshPindah);
$('btn-pindah-batal').addEventListener('click', () => { $('pindah-form').hidden = true; });
$('pindah-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const qty = parseAngka($('pindah-qty').value, { desimal: true });
  const dari = $('pindah-dari').value;
  const ke = dari === 'A' ? 'B' : 'A';
  if (!Number.isFinite(qty) || qty <= 0) { $('pindah-msg').textContent = 'Isi jumlah yang dipindah (lebih dari 0).'; return; }
  const s = ensureStok(db, pindahProdukId);
  if (qty > s[dari] && !confirm(`Stok tercatat di Toko ${dari} hanya ${num(s[dari])}. Tetap pindahkan ${num(qty)}? Stok Toko ${dari} akan minus.`)) return;
  try {
    const p = db.produk[pindahProdukId];
    applyPindah(db, pindahProdukId, dari, ke, qty);
    db.outbox.push(buildPindahPayload({ clientId: newId(), nama: p.nama, dari, ke, qty, alasan: $('pindah-alasan').value }));
    saveDb();
    $('pindah-form').hidden = true;
    setStatus('busy', `${num(qty)} ${p.nama} dipindah dari Toko ${dari} ke Toko ${ke}.`);
    runSync(); // kirim dulu; tampilan diperbarui sesudahnya, supaya error tampilan tidak menahan sinkron
    renderData();
  } catch (err) {
    $('pindah-msg').textContent = err.message;
  }
});

// ---------- detail produk ----------
function openDetail(produkId) {
  const p = db.produk[produkId];
  const s = ensureStok(db, produkId);
  const d = detailProduk(db.pembelian, p);
  $('detail-judul').textContent = p.nama;
  $('detail-isi').innerHTML = `
    <div class="detail-stat">
      <div><small>Toko A</small><strong>${num(s.A)}</strong></div>
      <div><small>Toko B</small><strong>${num(s.B)}</strong></div>
      <div><small>Harga terakhir</small><strong>${d.hargaTerakhir == null ? '—' : rp(d.hargaTerakhir)}</strong></div>
      <div><small>Harga rata-rata</small><strong>${d.hargaRata == null ? '—' : rp(Math.round(d.hargaRata))}</strong></div>
    </div>
    ${d.jumlahBeli ? `<p class="muted small">Dibeli ${d.jumlahBeli}× · total ${num(d.qtyTotal)} · harga ${rp(d.hargaMin)} – ${rp(d.hargaMax)}</p>` : ''}
    <h3>Batas minimum</h3>
    <p class="muted small">Bila stok sama dengan atau di bawah angka ini, barang masuk daftar <b>Perlu kulak</b>. Kosongkan untuk tanpa batas.</p>
    <form id="batas-form" class="batas-form" data-id="${produkId}">
      <label>Toko A <input id="batas-a" inputmode="decimal" value="${db.batas[produkId]?.A ?? ''}" placeholder="tanpa batas" /></label>
      <label>Toko B <input id="batas-b" inputmode="decimal" value="${db.batas[produkId]?.B ?? ''}" placeholder="tanpa batas" /></label>
      <button type="submit" class="btn small primary">Simpan batas</button>
    </form>
    <p id="batas-msg" class="muted small"></p>
    <h3>Riwayat beli</h3>
    ${d.riwayat.length ? `<div class="table-scroll"><table class="grid-table"><thead><tr><th>Tanggal</th><th>Supplier</th><th>Toko</th><th>Qty</th><th>Harga</th></tr></thead><tbody>
      ${d.riwayat.map((r) => `<tr><td>${esc(r.tanggal)}</td><td class="long">${esc(r.supplier || '-')}</td><td>${esc(r.toko)}</td><td class="n">${num(r.qty)}</td><td class="n">${rp(r.harga)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="muted">Belum ada pembelian untuk produk ini di HP ini.</p>'}
    <p class="muted small">Dari 200 pembelian terbaru yang ada di HP. Riwayat lengkap ada di Master data → Item pembelian.</p>
    <div class="actions">
      <button class="btn small" data-aksi-detail="pindah" data-id="${produkId}">Pindah stok</button>
      <button class="btn small" data-aksi-detail="opname" data-id="${produkId}">Sesuaikan stok</button>
    </div>`;
  $('produk-dlg').showModal();
}
$('kulak-list').addEventListener('click', (e) => { if (e.target.dataset.detail) openDetail(Number(e.target.dataset.detail)); });
$('cara-nilai').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cara]');
  if (!b) return;
  caraNilai = b.dataset.cara;
  try { localStorage.setItem('kulak-cara-nilai', caraNilai); } catch { /* abaikan */ }
  renderNilaiDanKulak();
});
$('detail-isi').addEventListener('submit', (e) => {
  if (e.target.id !== 'batas-form') return;
  e.preventDefault();
  const id = Number(e.target.dataset.id);
  const baca = (el) => { const v = el.value.trim(); return v === '' ? null : parseAngka(v, { desimal: true }); };
  const minA = baca($('batas-a'));
  const minB = baca($('batas-b'));
  if ([minA, minB].some((m) => m !== null && (!Number.isFinite(m) || m < 0))) { $('batas-msg').textContent = 'Isi angka 0 atau lebih, atau kosongkan.'; return; }
  db.batas[id] = { A: minA, B: minB };
  db.outbox.push(buildBatasPayload({ clientId: newId(), nama: db.produk[id].nama, minA, minB }));
  saveDb();
  runSync();
  $('batas-msg').textContent = 'Batas tersimpan.';
  renderData();
});
$('detail-isi').addEventListener('click', (e) => {
  const b = e.target.closest('[data-aksi-detail]');
  if (!b) return;
  $('produk-dlg').close();
  if (b.dataset.aksiDetail === 'pindah') openPindah(Number(b.dataset.id));
  else openOpname(Number(b.dataset.id));
});
$('riwayat').addEventListener('click', (e) => {
  if (e.target.dataset.batal != null) {
    bukaBatal(Number(e.target.dataset.batal));
    return;
  }
  if (e.target.dataset.edit != null) {
    const rec = findRec(Number(e.target.dataset.edit));
    if (rec) openEditorEdit(rec);
  } else if (e.target.dataset.revisi != null) {
    toggleRevisi(e.target.closest('li'), Number(e.target.dataset.revisi));
  } else if (e.target.dataset.foto != null) {
    bukaFoto(e.target.dataset.foto, e.target);
  }
});

// ---------- batalkan pembelian ----------
let batalId = null;
function bukaBatal(id) {
  const rec = findRec(id);
  if (!rec) return;
  batalId = id;
  $('batal-info').textContent = `${rec.tanggal} · ${rec.supplier || '-'} · Toko ${rec.tokoSimpan} · ${rec.items.length} barang · ${rp(rec.total)}`;
  $('batal-alasan').value = '';
  $('batal-msg').textContent = '';
  $('batal-dlg').showModal();
  setTimeout(() => $('batal-alasan').focus(), 50);
}
$('batal-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const alasan = $('batal-alasan').value.trim();
  if (!alasan) { $('batal-msg').textContent = 'Tulis alasan pembatalan dulu.'; return; }
  const rec = findRec(batalId);
  if (!rec) { $('batal-dlg').close(); return; }
  const queued = db.outbox.find((o) => (o.type ?? 'pembelian') === 'pembelian' && o.clientId === rec.clientId);
  if (rec.lokal && !queued) {
    $('batal-msg').textContent = 'Pembelian ini baru saja terkirim. Tunggu sinkron selesai, lalu batalkan lagi.';
    runSync();
    return;
  }
  applyBatal(db, rec);
  if (queued) {
    // belum sampai server: cukup buang dari antrean beserta fotonya
    db.outbox = db.outbox.filter((o) => o !== queued && !(o.type === 'foto' && o.clientId === rec.clientId));
    for (const id of queued.fotoIds ?? (queued.fotoId ? [queued.fotoId] : [])) await fotoDel(id).catch(() => {});
  } else {
    db.outbox.push(buildBatalPayload({ clientId: newId(), pembelianId: rec.id, alasan }));
  }
  saveDb();
  $('batal-dlg').close();
  setStatus('busy', `Pembelian ${rec.tanggal} dibatalkan, stok Toko ${rec.tokoSimpan} dikembalikan.`);
  runSync();
  renderData();
});

// Foto di store private dibuka lewat server dengan token; foto lama (public) langsung dari URL-nya.
async function urlFoto(url, headers = authHeaders()) {
  if (!url?.startsWith('/api/foto-lihat')) return url;
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(r.status === 401 ? 'Token aplikasi salah.' : `Foto tidak bisa dimuat (${r.status}).`);
  return URL.createObjectURL(await r.blob());
}
async function bukaFoto(url, tombol) {
  const label = tombol.textContent;
  tombol.textContent = 'Memuat…';
  try {
    const u = await urlFoto(url);
    const link = Object.assign(document.createElement('a'), { href: u, target: '_blank', rel: 'noopener' });
    document.body.append(link);
    link.click();
    link.remove();
    tombol.textContent = label;
  } catch (err) {
    tombol.textContent = err.message;
    setTimeout(() => { tombol.textContent = label; }, 2500);
  }
}

// ---------- before / after revisi ----------
async function toggleRevisi(li, pembelianId) {
  const existing = li.querySelector('.revisi-panel');
  if (existing) { existing.remove(); return; }
  const panel = document.createElement('div');
  panel.className = 'revisi-panel';
  panel.textContent = 'Memuat riwayat edit…';
  li.appendChild(panel);
  try {
    const r = await fetch(`/api/revisi?pembelianId=${pembelianId}`, { headers: authHeaders() });
    if (!r.ok) throw new Error(r.status === 401 ? 'Token aplikasi salah.' : `Server error ${r.status}`);
    const { revisi } = await r.json();
    panel.innerHTML = revisi.length ? revisi.map(renderRevisi).join('') : '<p class="muted">Belum ada riwayat edit.</p>';
  } catch (err) {
    panel.innerHTML = `<p class="err-text">Riwayat edit hanya bisa dilihat saat online. ${esc(err.message)}</p>`;
  }
}

function renderRevisi(rv) {
  const a = rv.sebelum;
  const b = rv.sesudah;
  const head = [];
  if (a.tanggal !== b.tanggal) head.push(`Tanggal: ${esc(a.tanggal)} → ${esc(b.tanggal)}`);
  if ((a.supplier ?? '') !== (b.supplier ?? '')) head.push(`Supplier: ${esc(a.supplier || '-')} → ${esc(b.supplier || '-')}`);
  if (a.toko !== b.toko) head.push(`Toko: ${esc(a.toko)} → ${esc(b.toko)}`);
  if (Number(a.total) !== Number(b.total)) head.push(`Total: ${rp(a.total)} → ${rp(b.total)}`);
  const label = { sama: 'sama', ubah: 'diubah', tambah: 'ditambah', hapus: 'dihapus' };
  const rows = diffItems(a.items, b.items).map((d) => `
    <tr class="d-${d.status}">
      <td>${label[d.status]}</td>
      <td>${d.sebelum ? `${esc(d.sebelum.nama)} · ${num(d.sebelum.qty)} × ${rp(d.sebelum.harga)}` : '—'}</td>
      <td>${d.sesudah ? `${esc(d.sesudah.nama)} · ${num(d.sesudah.qty)} × ${rp(d.sesudah.harga)}` : '—'}</td>
    </tr>`).join('');
  return `<div class="revisi">
    <h4>${esc(rv.waktu)} · ${esc(rv.alasan)}</h4>
    ${head.length ? `<div class="muted">${head.join(' · ')}</div>` : ''}
    <table><thead><tr><th></th><th>Sebelum</th><th>Sesudah</th></tr></thead><tbody>${rows}</tbody></table>
  </div>`;
}

// ---------- stock opname ----------
function openOpname(produkId) {
  opnameProdukId = produkId;
  const p = db.produk[produkId];
  $('opname-nama').textContent = p.nama;
  $('opname-toko').value = 'A';
  $('opname-baru').value = '';
  $('opname-alasan').value = '';
  $('opname-msg').textContent = '';
  refreshOpnameSekarang();
  $('pindah-form').hidden = true;
  $('opname-form').hidden = false;
  $('opname-form').scrollIntoView({ block: 'nearest' });
  $('opname-baru').focus();
}
function refreshOpnameSekarang() {
  const s = ensureStok(db, opnameProdukId);
  $('opname-sekarang').value = num(s[$('opname-toko').value]);
}
$('opname-toko').addEventListener('change', refreshOpnameSekarang);
$('btn-opname-batal').addEventListener('click', () => { $('opname-form').hidden = true; });

$('opname-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const qtyBaru = parseAngka($('opname-baru').value, { desimal: true });
  const alasan = $('opname-alasan').value.trim();
  const toko = $('opname-toko').value;
  if (!Number.isFinite(qtyBaru) || qtyBaru < 0) { $('opname-msg').textContent = 'Isi stok sebenarnya dengan angka 0 atau lebih.'; return; }
  if (!alasan) { $('opname-msg').textContent = 'Isi alasan penyesuaian.'; return; }
  try {
    const p = db.produk[opnameProdukId];
    const r = applyOpname(db, opnameProdukId, toko, qtyBaru);
    db.opname.unshift({ nama: p.nama, tokoKode: toko, sebelum: r.sebelum, sesudah: r.sesudah, alasan, waktu: 'baru saja' });
    db.outbox.push(buildOpnamePayload({ clientId: newId(), nama: p.nama, tokoKode: toko, qtyBaru, alasan }));
    saveDb();
    $('opname-form').hidden = true;
    runSync();
    renderData();
  } catch (err) {
    $('opname-msg').textContent = err.message;
  }
});

// ---------- PWA: bisa dipasang seperti aplikasi ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installEvent = null;
function setPasangVisible(v) {
  $('menu-pasang').hidden = !v;
  $('btn-pasang-2').hidden = !v;
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  if (!standalone) setPasangVisible(true);
});
async function pasang() {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice.catch(() => {});
  installEvent = null;
  setPasangVisible(false);
}
$('btn-pasang-2').addEventListener('click', pasang);
window.addEventListener('appinstalled', () => setPasangVisible(false));
$('pasang-info').textContent = standalone
  ? 'Aplikasi sedang berjalan dalam mode terpasang.'
  : 'Di iPhone: Safari → Bagikan → Tambahkan ke Layar Utama. Di Android: tombol Pasang muncul bila tersedia.';
// iPhone/iPad tidak punya tombol pasang otomatis: tampilkan petunjuk sekali
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let hintClosed = false;
try { hintClosed = localStorage.getItem('kulak-ios-hint') === '1'; } catch { /* abaikan */ }
if (isIos && !standalone && !hintClosed) $('ios-hint').hidden = false;
$('btn-tutup-hint').addEventListener('click', () => {
  $('ios-hint').hidden = true;
  try { localStorage.setItem('kulak-ios-hint', '1'); } catch { /* abaikan */ }
});

// versi yang sedang berjalan (untuk memastikan update sudah masuk)
fetch('/api/health', { headers: modeHeaders() }).then((r) => r.json()).then((h) => {
  $('app-versi').textContent = `Versi ${h.commit} · ${h.mode === 'simulasi' ? 'MODE SIMULASI · ' : ''}database ${h.db}${h.blob ? '' : ' · penyimpanan foto belum diatur'}${h.master ? '' : ' · master belum diatur'}${h.simulasi ? '' : ' · database simulasi belum diatur'}`;
}).catch(() => { $('app-versi').textContent = 'Server tidak terjangkau (offline).'; });

// ---------- mode simulasi ----------
function terapkanMode() {
  const sim = isSimulasi();
  document.documentElement.classList.toggle('mode-simulasi', sim);
  $('banner-simulasi').hidden = !sim;
  $('mode-teks').textContent = sim
    ? 'Sedang di MODE SIMULASI: semua catatan masuk ke database latihan, terpisah dari data asli.'
    : 'Sedang memakai data asli.';
  $('btn-mode').textContent = sim ? 'Kembali ke data asli' : 'Masuk mode simulasi';
  document.querySelectorAll('[data-act="simulasi"] strong').forEach((s) => { s.textContent = sim ? 'Keluar simulasi' : 'Mode simulasi'; });
}
function gantiMode() {
  const ke = isSimulasi() ? 'utama' : 'simulasi';
  const pesan = ke === 'simulasi'
    ? 'Masuk MODE SIMULASI? Catatan yang dibuat masuk ke database latihan dan tidak mengubah data asli.'
    : 'Kembali ke data asli? Catatan simulasi tetap tersimpan di database latihan.';
  if (confirm(pesan)) setMode(ke);
}
$('btn-mode').addEventListener('click', gantiMode);
$('banner-keluar').addEventListener('click', gantiMode);
terapkanMode();

$('cari-stok').addEventListener('input', renderData);
$('tampil-arsip').addEventListener('change', renderData);
initMaster({
  getDb: () => db,
  onChanged: runSync,
  // database simulasi dikosongkan: data lokal simulasi ikut dikosongkan
  onKosong: () => { db = { ...emptyDb(), outbox: [], opname: [], alias: {} }; saveDb(); runSync(); },
});
initLaporan({ getDb: () => db, authHeaders });
pasangTombolBantuan();

// ---------- beranda ----------
function renderBeranda() {
  const jam = new Date().getHours();
  $('sapaan').textContent = jam < 11 ? 'Selamat pagi' : jam < 15 ? 'Selamat siang' : jam < 18 ? 'Selamat sore' : 'Selamat malam';
  const r = ringkasBulanIni(db);
  $('ringkas-beranda').innerHTML = `
    <div><small>Belanja bulan ini</small><strong>${rp(r.total)}</strong><small>${num(r.nota)} nota</small></div>
    <div><small>Nilai stok</small><strong>${rp(nilaiStok(db, caraNilai, hargaLokal).total)}</strong><small>Toko A + B</small></div>
    ${r.antrean ? `<div class="antrean-info">${num(r.antrean)} catatan menunggu dikirim</div>` : ''}`;
  const k = perluKulak(db);
  $('beranda-kulak').hidden = !k.length;
  $('beranda-kulak').innerHTML = k.length ? `<strong>${k.length} barang perlu kulak</strong><span>${k.slice(0, 3).map((x) => esc(x.nama)).join(', ')}${k.length > 3 ? ', …' : ''}</span>` : '';
}
$('beranda-kulak').addEventListener('click', () => { showTab('data'); setTimeout(() => $('kartu-kulak').scrollIntoView({ block: 'start', behavior: 'smooth' }), 50); });
document.querySelector('#tab-beranda .tiles').addEventListener('click', (e) => {
  const t = e.target.closest('.tile');
  if (!t) return;
  if (t.dataset.go) showTab(t.dataset.go);
  else if (t.dataset.act === 'manual') openEditorNew([blankRow(), blankRow(), blankRow()], null);
  else if (t.dataset.act === 'contoh') openContoh();
  else if (t.dataset.act === 'tur') bukaBantuan('beranda');
  else if (t.dataset.act === 'simulasi') gantiMode();
});
$('ke-beranda').addEventListener('click', () => showTab('beranda'));
$('reset-bantuan').addEventListener('click', () => { resetBantuan(); bukaBantuan(currentTab); });

// ---------- ukuran teks ----------
function terapkanTeks(v) {
  document.documentElement.dataset.teks = v;
  document.querySelectorAll('#pilih-teks .seg').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.teks === v)));
}
let ukuranTeks = 'normal';
try { ukuranTeks = localStorage.getItem('kulak-teks') || 'normal'; } catch { /* abaikan */ }
terapkanTeks(ukuranTeks);
$('pilih-teks').addEventListener('click', (e) => {
  const b = e.target.closest('[data-teks]');
  if (!b) return;
  try { localStorage.setItem('kulak-teks', b.dataset.teks); } catch { /* abaikan */ }
  terapkanTeks(b.dataset.teks);
});

renderBaris();
renderStrip();
showFotoCard(false);
showTab('beranda');
runSync();
try {
  if (localStorage.getItem('kulak-buka-contoh') === '1') { localStorage.removeItem('kulak-buka-contoh'); openContoh(); }
} catch { /* abaikan */ }
