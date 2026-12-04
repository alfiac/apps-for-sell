import {
  emptyDb, ensureStok, normKey,
  applyPurchase, applyEdit, applyOpname,
  buildPayload, buildEditPayload, buildOpnamePayload,
  validateRow, rowToItem, rowsFromText, rowsFromItems, summarizeRows, parseAngka,
} from './core.js';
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
    db.opname ??= [];
    return db;
  } catch {
    return { ...emptyDb(), outbox: [], opname: [] };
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
let currentFotoUrl = null; // object URL foto yang baru dipilih (untuk ditampilkan di samping tabel)

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const num = (n) => Number(n || 0).toLocaleString('id-ID');
const today = () => new Date().toISOString().slice(0, 10);
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- navigasi tab ----------
function showTab(name) {
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + name));
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'data') renderData();
  if (name === 'nota') renderEditor();
}
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------- 1. FOTO + OCR ----------
$('foto').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  try {
    const small = await compressImage(file);
    if (currentFotoId) await fotoDel(currentFotoId).catch(() => {});
    currentFotoId = newId();
    await fotoPut(currentFotoId, small);
    if (currentFotoUrl) URL.revokeObjectURL(currentFotoUrl);
    currentFotoUrl = URL.createObjectURL(small);
    $('foto-preview').src = currentFotoUrl;
    $('foto-preview').hidden = false;
  } catch (err) {
    currentFotoId = null;
    $('ocr-status').textContent = 'Foto tidak bisa disimpan: ' + err.message;
  }

  if (!window.Tesseract) {
    $('ocr-status').textContent = 'Mesin OCR belum termuat (perlu internet sekali untuk unduh). Ketik atau tempel teks, atau isi langsung di tabel.';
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
    $('ocr-status').textContent = 'Selesai. Lanjutkan ke tabel nota untuk dicek dan dikoreksi.';
  } catch (err) {
    $('ocr-status').textContent = 'OCR gagal: ' + err.message + '. Ketik teks atau isi langsung di tabel.';
  }
});

$('btn-ke-nota').addEventListener('click', () => {
  const rows = rowsFromText($('raw').value);
  openEditorNew(rows.length ? rows : [blankRow()]);
});
$('btn-nota-kosong').addEventListener('click', () => openEditorNew([blankRow(), blankRow(), blankRow()]));

// ---------- 2. NOTA: tabel editable ----------
// mode 'baru' = pembelian baru, mode 'edit' = mengubah pembelian yang sudah tersimpan
let editor = null;
const blankRow = () => ({ nama: '', qty: '', harga: '' });

function openEditorNew(rows) {
  editor = { mode: 'baru', recId: null, rows, supplier: '', tanggal: today(), toko: 'A', totalNota: '', alasan: '' };
  showTab('nota');
}

function openEditorEdit(rec) {
  editor = {
    mode: 'edit',
    recId: rec.id,
    rows: rowsFromItems(rec.items),
    supplier: rec.supplier,
    tanggal: rec.tanggal,
    toko: rec.tokoSimpan,
    totalNota: rec.totalNota == null ? '' : String(rec.totalNota),
    alasan: '',
    fotoUrl: rec.fotoUrl ?? null,
  };
  showTab('nota');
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

  const foto = isEdit ? editor.fotoUrl : currentFotoUrl;
  $('nota-foto').hidden = !foto;
  $('nota-foto-kosong').hidden = !!foto;
  if (foto) $('nota-foto').src = foto;

  $('supplier').value = editor.supplier;
  $('tanggal').value = editor.tanggal;
  $('toko-simpan').value = editor.toko;
  $('total-nota').value = editor.totalNota;

  $('produk-list').innerHTML = Object.values(db.produk)
    .map((p) => `<option value="${esc(p.nama)}"></option>`).join('');

  const tbody = document.querySelector('#nota-table tbody');
  tbody.innerHTML = editor.rows.map((r, i) => `
    <tr data-i="${i}">
      <td class="no" data-label="#">${i + 1}</td>
      <td class="c-nama" data-label="Nama produk"><input data-i="${i}" data-f="nama" value="${esc(r.nama)}" list="produk-list" autocomplete="off" aria-label="Nama produk baris ${i + 1}" /></td>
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
  const statusEl = tr.querySelector('.status');
  const subEl = tr.querySelector('.subtotal');
  const first = err.nama ?? err.qty ?? err.harga;
  if (first) {
    statusEl.innerHTML = `<span class="chip bad">${esc(first)}</span>`;
    subEl.textContent = '—';
  } else {
    const it = rowToItem(row);
    const lama = Object.values(db.produk).some((p) => p.key === normKey(it.nama));
    statusEl.innerHTML = lama ? '<span class="chip ok">produk lama</span>' : '<span class="chip new">produk baru</span>';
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
  editor.rows[Number(i)][f] = e.target.value;
  updateRowView(Number(i));
  updateSummary();
});
tbody.addEventListener('click', (e) => {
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
$('toko-simpan').addEventListener('change', (e) => { editor.toko = e.target.value; });
$('total-nota').addEventListener('input', (e) => { editor.totalNota = e.target.value; updateSummary(); });
$('alasan').addEventListener('input', (e) => { editor.alasan = e.target.value; });
$('btn-batal-edit').addEventListener('click', () => { editor = null; showTab('data'); });

const findRec = (id) => db.pembelian.find((r) => r.id === id);

$('btn-simpan').addEventListener('click', () => {
  const s = summarizeRows(editor.rows, editor.totalNota);
  if (s.errors > 0 || editor.rows.length === 0) return updateSummary();
  const input = {
    tanggal: editor.tanggal || today(),
    supplier: editor.supplier,
    tokoSimpan: editor.toko,
    items: editor.rows.map(rowToItem),
  };
  const totalNota = s.totalNota;

  try {
    if (editor.mode === 'baru') {
      const clientId = newId();
      const rec = applyPurchase(db, input);
      Object.assign(rec, { clientId, lokal: true, totalNota });
      db.outbox.push(buildPayload({ ...input, clientId, rawText: $('raw').value, fotoId: currentFotoId, totalNota }));
      saveDb();
      // reset untuk nota berikutnya
      $('raw').value = '';
      $('foto').value = '';
      $('foto-preview').hidden = true;
      currentFotoId = null;
      currentFotoUrl = null;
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
      rec.totalNota = totalNota;
      if (queued) {
        // belum sampai server: cukup ubah isi antrean
        Object.assign(queued, buildPayload({ ...input, clientId: queued.clientId, rawText: queued.rawText, fotoId: queued.fotoId, totalNota }), { fotoUrl: queued.fotoUrl });
      } else {
        db.outbox.push(buildEditPayload({ ...input, clientId: newId(), pembelianId: rec.id, alasan, totalNota }));
      }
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

// ---------- DATA: stok, opname, antrean, riwayat ----------
let opnameProdukId = null;

function renderData() {
  const produk = Object.values(db.produk).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  document.querySelector('#tabel-stok tbody').innerHTML = produk.map((p) => {
    const s = ensureStok(db, p.id);
    return `<tr>
      <td>${esc(p.nama)}</td>
      <td class="num ${s.A < 0 ? 'neg' : ''}">${num(s.A)}</td>
      <td class="num ${s.B < 0 ? 'neg' : ''}">${num(s.B)}</td>
      <td><button class="small" data-opname="${p.id}">Sesuaikan</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="4" class="muted">Belum ada produk</td></tr>';

  const label = { pembelian: 'Pembelian', edit: 'Edit pembelian', opname: 'Penyesuaian stok' };
  $('antrean').innerHTML = db.outbox.length
    ? db.outbox.map((o) => {
      const t = o.type ?? 'pembelian';
      const info = t === 'opname'
        ? `${esc(o.nama)} · Toko ${o.tokoKode} → ${num(o.qtyBaru)}`
        : `${esc(o.tanggal)} · ${esc(o.supplier || '-')} → Toko ${o.tokoSimpan} · ${o.items.length} item${o.fotoId ? ' · ada foto' : ''}`;
      return `<li><span class="chip">${label[t]}</span> ${info}${o.error ? ` <span class="err-text">${esc(o.error)}</span>` : ''}</li>`;
    }).join('')
    : '<li class="muted">Tidak ada. Semua sudah terkirim.</li>';

  const pendingIds = new Set(db.outbox.filter((o) => (o.type ?? 'pembelian') === 'pembelian').map((o) => o.clientId));
  $('riwayat').innerHTML = [...db.pembelian].reverse().map((r) => `
    <li>
      <div><strong>${esc(r.tanggal)}</strong> · ${esc(r.supplier || '-')} → Toko ${r.tokoSimpan} · ${r.items.length} item · ${rp(r.total)}
        ${r.revisi ? `<span class="chip">direvisi ${r.revisi}×</span>` : ''}
        ${pendingIds.has(r.clientId) ? '<span class="chip new">belum terkirim</span>' : ''}
        ${r.totalNota != null && Math.abs(r.totalNota - r.total) >= 1 ? `<span class="chip bad">selisih nota ${rp(Math.abs(r.totalNota - r.total))}</span>` : ''}
      </div>
      <div class="actions">
        <button class="small" data-edit="${r.id}">Edit</button>
        ${r.fotoUrl ? `<a href="${esc(r.fotoUrl)}" target="_blank" rel="noopener">lihat nota</a>` : ''}
      </div>
    </li>`).join('') || '<li class="muted">Belum ada pembelian</li>';

  $('riwayat-opname').innerHTML = (db.opname ?? []).map((o) =>
    `<li>${esc(o.waktu ?? '')} · ${esc(o.nama)} · Toko ${o.tokoKode}: ${num(o.sebelum)} → ${num(o.sesudah)} · <span class="muted">${esc(o.alasan)}</span></li>`,
  ).join('') || '<li class="muted">Belum ada penyesuaian</li>';
}

document.querySelector('#tabel-stok tbody').addEventListener('click', (e) => {
  const id = e.target.dataset.opname;
  if (id == null) return;
  openOpname(Number(id));
});
$('riwayat').addEventListener('click', (e) => {
  const id = e.target.dataset.edit;
  if (id == null) return;
  const rec = findRec(Number(id));
  if (rec) openEditorEdit(rec);
});

function openOpname(produkId) {
  opnameProdukId = produkId;
  const p = db.produk[produkId];
  $('opname-nama').textContent = p.nama;
  $('opname-toko').value = 'A';
  $('opname-baru').value = '';
  $('opname-alasan').value = '';
  $('opname-msg').textContent = '';
  refreshOpnameSekarang();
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
    renderData();
    runSync();
  } catch (err) {
    $('opname-msg').textContent = err.message;
  }
});

showTab('input');
runSync();
