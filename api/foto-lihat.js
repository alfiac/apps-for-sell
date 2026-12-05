import { handlers } from '../server/deps.js';

// GET /api/foto-lihat?u=... — foto nota dari Blob private (perlu token aplikasi atau sesi master)
export const GET = (request) => handlers.getFotoLihat(request);
