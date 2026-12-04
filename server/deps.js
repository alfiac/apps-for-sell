import { put } from '@vercel/blob';
import { makeHandlers } from './handlers.js';
import { getQuery } from './neon.js';

// Handler produksi: Neon untuk data, Vercel Blob untuk foto.
export const handlers = makeHandlers({ getQuery, putBlob: put });
