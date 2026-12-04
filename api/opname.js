import { handlers } from '../server/deps.js';

// POST /api/opname — stock opname: set stok satu produk di satu toko, dengan alasan
export const POST = (request) => handlers.postOpname(request);
