// Menu Master: lihat semua tabel database, cari, halaman, unduh CSV, arsip dan gabung produk.
// Password dicek di server (MASTER_PASSWORD). Token sesi disimpan di sessionStorage (hilang saat tab ditutup).
import { modeHeaders, isSimulasi } from './mode.js';

// token sesi dipisah per mode (database asli dan simulasi punya sesi sendiri)
const SESSION_KEY = isSimulasi() ? 'kulak-master-token-simulasi' : 'kulak-master-token';
const LIMIT = 50;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let deps = null;
let tables = [];
let state = { tabel: 'produk', page: 1, cari: '', total: 0, rows: [] };
let gabungDari = null;
let searchTimer = null;

const getToken = () => { try { return sessionStorage.getItem(SESSION_KEY) || ''; } catch { return ''; } };
const setToken = (t) => { try { t ? sessionStorage.setItem(SESSION_KEY, t) : sessionStorage.removeItem(SESSION_KEY); } catch { /* abaikan */ } };

async function api(path, init = {}) {
  const r = await fetch(path, { ...init, headers: { 'content-type': 'application/json', 'x-master-token': getToken(), ...modeHeaders(), ...(init.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/master-login') {
    lock('Sesi master berakhir. Masukkan password lagi.');
    throw new Error(body.error ?? 'Sesi berakhir');
  }
  if (!r.ok) throw new Error(body.error ?? `Server error ${r.status}`);
  return body;
}

function lock(msg = '') {
  setToken('');
  $('master-body').hidden = true;
  $('master-login').hidden = false;
  $('master-login-msg').textContent = msg;
}

export function initMaster(d) {
  deps = d;
  $('master-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('master-login-msg').textContent = 'Memeriksa…';
    try {
      const r = await api('/api/master-login', { method: 'POST', body: JSON.stringify({ password: $('master-password').value }) });
      setToken(r.token);
      tables = r.tabel;
      try { sessionStorage.setItem(SESSION_KEY + '-tabel', JSON.stringify(tables)); } catch { /* abaikan */ }
      $('master-password').value = '';
      $('master-login-msg').textContent = '';
      showBody();
    } catch (err) {
      $('master-login-msg').textContent = navigator.onLine ? err.message : 'Master data hanya bisa dibuka saat online.';
    }
  });
  $('master-keluar').addEventListener('click', () => lock());
  $('master-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tabel]');
    if (!b) return;
    state = { ...state, tabel: b.dataset.tabel, page: 1, cari: '' };
    $('master-cari').value = '';
    renderTabs();
    load();
  });
  $('master-cari').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.cari = $('master-cari').value; state.page = 1; load(); }, 300);
  });
  $('master-prev').addEventListener('click', () => { if (state.page > 1) { state.page--; load(); } });
  $('master-next').addEventListener('click', () => { if (state.page * LIMIT < state.total) { state.page++; load(); } });
  $('master-csv').addEventListener('click', downloadCsv);
  $('master-table').addEventListener('click', onTableClick);
  $('gabung-form').addEventListener('submit', onGabung);
  $('gabung-batal').addEventListener('click', () => { $('gabung-form').hidden = true; });
  $('kosongkan-wrap').hidden = !isSimulasi();
  $('kosongkan-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const konfirmasi = $('kosongkan-teks').value.trim();
    if (konfirmasi !== 'HAPUS SEMUA') { $('kosongkan-msg').textContent = 'Ketik HAPUS SEMUA (huruf besar) untuk melanjutkan.'; return; }
    $('kosongkan-msg').textContent = 'Mengosongkan…';
    try {
      await api('/api/master-action', { method: 'POST', body: JSON.stringify({ aksi: 'kosongkan', konfirmasi }) });
      $('kosongkan-teks').value = '';
      $('kosongkan-msg').textContent = 'Database simulasi sudah kosong.';
      await load();
      deps.onKosong?.();
    } catch (err) {
      $('kosongkan-msg').textContent = err.message;
    }
  });
}

export function openMaster() {
  if (getToken()) {
    try { tables = JSON.parse(sessionStorage.getItem(SESSION_KEY + '-tabel') || '[]'); } catch { tables = []; }
    showBody();
  } else {
    lock($('master-login-msg').textContent);
    setTimeout(() => $('master-password').focus(), 50);
  }
}

function showBody() {
  $('master-login').hidden = true;
  $('master-body').hidden = false;
  renderTabs();
  load();
}

function renderTabs() {
  $('master-tabs').innerHTML = tables.map((t) =>
    `<button role="tab" data-tabel="${esc(t.id)}" aria-selected="${t.id === state.tabel}">${esc(t.label)}</button>`).join('');
}

async function load() {
  $('master-info').textContent = 'Memuat…';
  try {
    const p = new URLSearchParams({ tabel: state.tabel, page: String(state.page), limit: String(LIMIT), cari: state.cari });
    const r = await api(`/api/master-table?${p}`);
    state = { ...state, total: r.total, rows: r.rows };
    renderTable();
  } catch (err) {
    $('master-info').textContent = err.message;
  }
}

const NUMERIC = /^(id|.*_id|qty.*|harga.*|total.*|subtotal|stok_.*|jumlah.*|delta|revisi|baris_ocr)$/;
const LONG = /^(detail|alasan|teks_nota|nama|produk|supplier|di_nota)$/;

function cell(key, v) {
  if (v === null || v === undefined || v === '') return '<td class="muted">—</td>';
  if (key === 'foto_url') return `<td><button class="btn small" data-foto="${esc(v)}">foto</button></td>`;
  if (key === 'foto_urls' && Array.isArray(v)) return `<td>${v.map((u, i) => `<button class="btn small" data-foto="${esc(u)}">foto ${i + 1}</button>`).join(' ')}</td>`;
  if (typeof v === 'boolean') return `<td>${v ? 'ya' : 'tidak'}</td>`;
  if (NUMERIC.test(key) && !Number.isNaN(Number(v))) return `<td class="n">${Number(v).toLocaleString('id-ID')}</td>`;
  return `<td class="${LONG.test(key) ? 'long' : ''}">${esc(v)}</td>`;
}

function renderTable() {
  const { rows, total, page, tabel } = state;
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const isProduk = tabel === 'produk';
  $('master-table').querySelector('thead').innerHTML = cols.length
    ? `<tr>${cols.map((c) => `<th>${esc(c.replace(/_/g, ' '))}</th>`).join('')}${isProduk ? '<th></th>' : ''}</tr>` : '';
  $('master-table').querySelector('tbody').innerHTML = rows.length
    ? rows.map((r) => `<tr>${cols.map((c) => cell(c, r[c])).join('')}${isProduk ? `<td>
        <button class="btn small" data-gabung="${r.id}" data-nama="${esc(r.nama)}">Gabung</button>
        <button class="btn small" data-${r.aktif ? 'arsip' : 'aktifkan'}="${r.id}">${r.aktif ? 'Arsip' : 'Aktifkan'}</button>
      </td>` : ''}</tr>`).join('')
    : `<tr><td class="muted">${state.cari ? 'Tidak ada yang cocok.' : 'Tabel ini masih kosong.'}</td></tr>`;
  const from = total ? (page - 1) * LIMIT + 1 : 0;
  const to = Math.min(page * LIMIT, total);
  $('master-info').textContent = `${total.toLocaleString('id-ID')} baris${state.cari ? ` cocok dengan "${state.cari}"` : ''}`;
  $('master-page').textContent = total ? `${from}–${to} dari ${total.toLocaleString('id-ID')}` : '';
  $('master-prev').disabled = page <= 1;
  $('master-next').disabled = to >= total;
}

async function onTableClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.foto) {
    // foto private dibuka dengan token sesi master
    const url = b.dataset.foto;
    try {
      let src = url;
      if (url.startsWith('/api/foto-lihat')) {
        const r = await fetch(url, { headers: { 'x-master-token': getToken(), ...modeHeaders() } });
        if (!r.ok) throw new Error(`Foto tidak bisa dimuat (${r.status}).`);
        src = URL.createObjectURL(await r.blob());
      }
      const a = Object.assign(document.createElement('a'), { href: src, target: '_blank', rel: 'noopener' });
      document.body.append(a); a.click(); a.remove();
    } catch (err) {
      $('master-info').textContent = err.message;
    }
    return;
  }
  if (b.dataset.gabung) {
    gabungDari = { id: Number(b.dataset.gabung), nama: b.dataset.nama };
    $('gabung-dari').textContent = gabungDari.nama;
    $('gabung-ke').value = '';
    $('gabung-msg').textContent = '';
    $('gabung-form').hidden = false;
    $('gabung-form').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    $('gabung-ke').focus();
    return;
  }
  const id = Number(b.dataset.arsip ?? b.dataset.aktifkan);
  if (!id) return;
  b.disabled = true;
  try {
    await api('/api/master-action', { method: 'POST', body: JSON.stringify({ aksi: b.dataset.arsip ? 'arsip' : 'aktifkan', id }) });
    await load();
    deps.onChanged?.();
  } catch (err) {
    $('master-info').textContent = err.message;
    b.disabled = false;
  }
}

async function onGabung(e) {
  e.preventDefault();
  const nama = $('gabung-ke').value.trim().toLowerCase().replace(/\s+/g, ' ');
  const tujuan = Object.values(deps.getDb().produk).find((p) => p.key === nama);
  if (!tujuan) { $('gabung-msg').textContent = 'Produk tujuan tidak ditemukan. Pilih dari daftar saran.'; return; }
  if (tujuan.id === gabungDari.id) { $('gabung-msg').textContent = 'Produk tujuan harus berbeda.'; return; }
  $('gabung-msg').textContent = 'Menggabungkan…';
  try {
    const r = await api('/api/master-action', { method: 'POST', body: JSON.stringify({ aksi: 'gabung', dari: gabungDari.id, ke: tujuan.id }) });
    $('gabung-form').hidden = true;
    $('master-info').textContent = `${r.dari} digabung ke ${r.ke}.`;
    await load();
    deps.onChanged?.();
  } catch (err) {
    $('gabung-msg').textContent = err.message;
  }
}

// Unduh CSV tabel saat ini (sesuai pencarian), maksimal 5.000 baris
async function downloadCsv() {
  $('master-info').textContent = 'Menyiapkan CSV…';
  try {
    const p = new URLSearchParams({ tabel: state.tabel, page: '1', limit: '5000', cari: state.cari });
    const r = await api(`/api/master-table?${p}`);
    const cols = r.rows.length ? Object.keys(r.rows[0]) : [];
    const q = (v) => {
      const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [cols.join(','), ...r.rows.map((row) => cols.map((c) => q(row[c])).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `kulak-${state.tabel}-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('master-info').textContent = `CSV diunduh: ${r.rows.length.toLocaleString('id-ID')} baris${r.total > r.rows.length ? ` (dari ${r.total})` : ''}.`;
  } catch (err) {
    $('master-info').textContent = err.message;
  }
}
