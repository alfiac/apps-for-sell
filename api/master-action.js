import { handlers } from '../server/deps.js';

// POST /api/master-action { aksi: gabung|arsip|aktifkan, ... } (header x-master-token)
export const POST = (request) => handlers.postMasterAction(request);
