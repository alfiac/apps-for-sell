import { handlers } from '../server/deps.js';

// POST /api/pembelian-edit — edit pembelian tersimpan; stok disesuaikan dengan selisih, revisi dicatat
export const POST = (request) => handlers.postEdit(request);
