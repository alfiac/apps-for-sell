import { handlers } from '../server/deps.js';

// GET /api/state — produk + stok A/B + riwayat pembelian terbaru
export const GET = (request) => handlers.getStateHandler(request);
