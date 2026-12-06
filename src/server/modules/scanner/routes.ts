import type { Rute } from '@/server/http';

// Modul scanner: foto nota (upload, lihat, foto susulan). OCR jalan di HP (client), bukan di server.
export const rute: Rute[] = [
  { method: 'POST', path: 'foto', handle: (r, h) => h.postFoto(r) },
  { method: 'GET', path: 'foto/lihat', handle: (r, h) => h.getFotoLihat(r) },
  { method: 'POST', path: 'foto/susulan', handle: (r, h) => h.postFotoSusulan(r) },
];
