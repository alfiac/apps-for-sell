import { handlers } from '../server/deps.js';

// POST /api/pembelian — simpan satu pembelian (idempotent lewat clientId)
export const POST = (request) => handlers.postPembelian(request);
