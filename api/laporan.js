import { handlers } from '../server/deps.js';

// GET /api/laporan?dari=&sampai= — data pembelian untuk laporan pengeluaran
export const GET = (request) => handlers.getLaporanHandler(request);
