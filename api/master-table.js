import { handlers } from '../server/deps.js';

// GET /api/master-table?tabel=produk&page=1&cari= (header x-master-token)
export const GET = (request) => handlers.getMasterTable(request);
