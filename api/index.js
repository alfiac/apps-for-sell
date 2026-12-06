// SATU fungsi Vercel untuk semua /api/* (paket Hobby membatasi 12 fungsi per deploy).
// vercel.json menulis ulang /api/<path> ke /api?__path=<path>; pembagian per modul ada di src/server/modules.
import { handlers, handlersSimulasi, simulasiSiap } from '../src/legacy/server/deps.js';
import { buatRouterMode } from '../src/server/router.js';

const route = buatRouterMode({ utama: handlers, simulasi: simulasiSiap() ? handlersSimulasi : null });

export const GET = route;
export const POST = route;
