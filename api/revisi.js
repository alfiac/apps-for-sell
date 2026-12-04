import { handlers } from '../server/deps.js';

// GET /api/revisi?pembelianId=123 — riwayat edit (isi sebelum dan sesudah)
export const GET = (request) => handlers.getRevisiHandler(request);
