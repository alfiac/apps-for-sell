import { handlers } from '../server/deps.js';

// POST /api/foto — upload foto nota (body = file gambar), balas { url }
export const POST = (request) => handlers.postFoto(request);
