// Jalankan skema ke database Neon secara manual: npm run migrate (DATABASE_URL di .env)
// Biasanya tidak perlu: server menjalankan migrasi otomatis saat request pertama.
// Alternatif: salin isi db/schema.sql ke SQL Editor di dashboard Neon.
import { neon } from '@neondatabase/serverless';
import { migrate } from '../src/legacy/server/migrate.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL dulu (lihat .env.example).');
  process.exit(1);
}
const sql = neon(url);
const r = await migrate((t, p = []) => sql.query(t, p));
console.log(r.migrated ? `Skema diperbarui (${r.hash}).` : `Skema sudah terbaru (${r.hash}).`);
