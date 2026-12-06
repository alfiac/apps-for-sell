import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { makeRouter } from '../src/legacy/server/routes.js';

test('router: semua endpoint terpetakan, metode salah 405, tidak dikenal 404', async () => {
  const called = [];
  const fake = new Proxy({}, { get: (_, k) => async () => { called.push(k); return new Response('ok'); } });
  const route = makeRouter(fake);
  const r = (m, p) => route(new Request('https://x' + p, { method: m }));
  assert.equal((await r('GET', '/api/health')).status, 200);
  assert.equal((await r('POST', '/api/pembelian')).status, 200);
  assert.equal((await r('GET', '/api/foto-lihat?u=x')).status, 200);
  assert.deepEqual(called, ['healthHandler', 'postPembelian', 'getFotoLihat']);
  assert.equal((await r('GET', '/api/pembelian')).status, 405);
  assert.equal((await r('GET', '/api/tidak-ada')).status, 404);
});

test('jumlah fungsi Vercel tetap di bawah batas paket Hobby (12): hanya api/index.js', () => {
  const files = readdirSync(new URL('../api/', import.meta.url), { recursive: true }).filter((f) => /.(js|ts|mjs)$/.test(String(f)));
  assert.deepEqual(files, ['index.js']);
});
