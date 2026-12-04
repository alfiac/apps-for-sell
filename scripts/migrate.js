// Jalankan skema ke database Neon: DATABASE_URL=... node scripts/migrate.js
// (Alternatif: salin isi db/schema.sql ke SQL Editor di dashboard Neon.)
import { readFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL dulu (lihat .env.example).');
  process.exit(1);
}
const sql = neon(url);
const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const statements = schema
  .split(/;\s*$/m)
  .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
  .filter(Boolean);

for (const s of statements) {
  await sql.query(s);
  console.log('OK:', s.split('\n')[0].slice(0, 70));
}
console.log(`Selesai: ${statements.length} statement.`);
