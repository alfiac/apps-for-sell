// Salin db/schema.sql ke server/schema.js supaya ikut ter-bundle di fungsi Vercel
// (dipakai migrasi otomatis). Jalankan setiap kali db/schema.sql diubah: npm run gen-schema
import { readFile, writeFile } from 'node:fs/promises';

const sql = (await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
await writeFile(
  new URL('../src/legacy/server/schema.js', import.meta.url),
  `// File ini dibuat otomatis dari db/schema.sql oleh scripts/gen-schema.js. Jangan diedit langsung.\nexport const SCHEMA_SQL = ${JSON.stringify(sql)};\n`,
);
console.log('server/schema.js diperbarui');
