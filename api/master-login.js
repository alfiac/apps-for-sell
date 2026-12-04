import { handlers } from '../server/deps.js';

// POST /api/master-login { password } -> { token } (MASTER_PASSWORD di env)
export const POST = (request) => handlers.postMasterLogin(request);
