import { handlers } from '../server/deps.js';
import { makeRouter } from '../server/routes.js';

// Satu fungsi untuk semua /api/<nama> (lihat server/routes.js)
const route = makeRouter(handlers);
export const GET = (request) => route(request);
export const POST = (request) => route(request);
