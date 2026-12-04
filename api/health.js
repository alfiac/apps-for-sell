import { handlers } from '../server/deps.js';

// GET /api/health — cek server, database, dan pengaturan (tanpa token, tanpa data)
export const GET = () => handlers.healthHandler();
