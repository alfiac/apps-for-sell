import { handlers } from '../server/deps.js';

// POST /api/pembelian-foto { clientId, fotoUrl } — foto yang menyusul setelah pembelian tersimpan
export const POST = (request) => handlers.postFotoSusulan(request);
