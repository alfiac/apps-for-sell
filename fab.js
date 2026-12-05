// Tombol menu: posisi bisa diatur (preset atau tahan lalu geser) dan tema terang/gelap.
// Semua tersimpan di localStorage perangkat ini.
const KEY_POS = 'kulak-fab-pos';
const KEY_TEMA = 'kulak-tema';
const TAHAN_MS = 450;
const MARGIN = 16;

const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* abaikan */ } };

// ---------- tema ----------
export function terapkanTema(tema = get(KEY_TEMA) ?? 'auto') {
  const root = document.documentElement;
  if (tema === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', tema);
  const gelap = tema === 'dark' || (tema === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute('media');
    m.content = gelap ? '#0f1413' : '#e7ecea';
  });
  document.querySelectorAll('#pilih-tema .seg').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tema === tema)));
}

// ---------- posisi ----------
function clamp(x, y, el) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  return {
    x: Math.min(Math.max(MARGIN, x), innerWidth - w - MARGIN),
    y: Math.min(Math.max(MARGIN, y), innerHeight - h - MARGIN),
  };
}

function presetKeXY(p, el) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const bawah = innerHeight - h - MARGIN - 8;
  return {
    'kiri-atas': { x: MARGIN, y: MARGIN + 60 },
    'kanan-atas': { x: innerWidth - w - MARGIN, y: MARGIN + 60 },
    'kiri-bawah': { x: MARGIN, y: bawah },
    'kanan-bawah': { x: innerWidth - w - MARGIN, y: bawah },
  }[p];
}

function terapkanPosisi(el) {
  const pos = get(KEY_POS);
  document.querySelectorAll('#pilih-posisi .seg').forEach((b) => b.setAttribute('aria-checked', String(pos?.preset === b.dataset.posisi || (!pos && b.dataset.posisi === 'kanan-bawah'))));
  if (!pos) { el.classList.remove('bebas'); el.style.left = el.style.top = ''; return; }
  // posisi disimpan sebagai proporsi layar supaya tetap pas saat layar diputar
  const xy = pos.preset ? presetKeXY(pos.preset, el) : { x: pos.fx * innerWidth, y: pos.fy * innerHeight };
  const c = clamp(xy.x, xy.y, el);
  el.classList.add('bebas');
  el.style.left = `${c.x}px`;
  el.style.top = `${c.y}px`;
}

export function initFab(el, onTap) {
  terapkanTema();
  terapkanPosisi(el);
  addEventListener('resize', () => terapkanPosisi(el));
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => terapkanTema());

  document.getElementById('pilih-tema').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tema]');
    if (!b) return;
    set(KEY_TEMA, b.dataset.tema);
    terapkanTema(b.dataset.tema);
  });
  document.getElementById('pilih-posisi').addEventListener('click', (e) => {
    const b = e.target.closest('[data-posisi]');
    if (!b) return;
    if (b.dataset.posisi === 'kanan-bawah') { try { localStorage.removeItem(KEY_POS); } catch { /* abaikan */ } }
    else set(KEY_POS, { preset: b.dataset.posisi });
    terapkanPosisi(el);
  });

  // tahan lalu geser (sentuh dan mouse)
  let timer = null;
  let geser = false;
  let awal = null;
  let offset = null;
  let bergerak = false;
  let batal = false;

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    awal = { x: e.clientX, y: e.clientY };
    bergerak = false;
    batal = false;
    const r = el.getBoundingClientRect();
    offset = { x: e.clientX - r.left, y: e.clientY - r.top };
    timer = setTimeout(() => {
      geser = true;
      el.setPointerCapture(e.pointerId);
      el.classList.add('geser', 'bebas');
      el.style.left = `${r.left}px`;
      el.style.top = `${r.top}px`;
      navigator.vibrate?.(30);
    }, TAHAN_MS);
  });
  el.addEventListener('pointermove', (e) => {
    if (!awal) return;
    if (!geser) {
      // jari bergeser sebelum waktu tahan habis = gulir biasa, batalkan
      if (Math.hypot(e.clientX - awal.x, e.clientY - awal.y) > 10) { clearTimeout(timer); awal = null; batal = true; }
      return;
    }
    e.preventDefault();
    bergerak = true;
    const c = clamp(e.clientX - offset.x, e.clientY - offset.y, el);
    el.style.left = `${c.x}px`;
    el.style.top = `${c.y}px`;
  });
  const selesai = () => {
    clearTimeout(timer);
    if (geser) {
      el.classList.remove('geser');
      // tempelkan ke sisi kiri/kanan terdekat
      const r = el.getBoundingClientRect();
      const kiri = r.left + r.width / 2 < innerWidth / 2;
      const c = clamp(kiri ? MARGIN : innerWidth - r.width - MARGIN, r.top, el);
      el.style.left = `${c.x}px`;
      el.style.top = `${c.y}px`;
      set(KEY_POS, { fx: c.x / innerWidth, fy: c.y / innerHeight });
      terapkanPosisi(el);
    }
    awal = null;
  };
  el.addEventListener('pointerup', (e) => {
    const sedangGeser = geser;
    selesai();
    if (!sedangGeser && !batal && !bergerak) onTap(e);
    geser = false;
  });
  el.addEventListener('pointercancel', () => { selesai(); geser = false; });
  el.addEventListener('contextmenu', (e) => e.preventDefault()); // tahan lama di HP tidak membuka menu browser
  el.style.touchAction = 'none';
}
