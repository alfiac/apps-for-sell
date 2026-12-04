// Migrasi skema otomatis: dijalankan sekali per instance server saat request pertama.
// Skema hanya dijalankan ulang bila isinya berubah (dibandingkan lewat hash di tabel app_meta).
// Semua statement di skema aman diulang (IF NOT EXISTS / ON CONFLICT).
import { createHash } from 'node:crypto';
import { SCHEMA_SQL } from './schema.js';

export const SCHEMA_HASH = createHash('sha256').update(SCHEMA_SQL).digest('hex').slice(0, 16);

// Buang komentar "-- ..." (skema tidak memakai "--" atau ";" di dalam string), lalu pisah per ";".
export function splitSql(sql) {
  return sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function migrate(q) {
  await q('CREATE TABLE IF NOT EXISTS app_meta (key text PRIMARY KEY, value text NOT NULL)');
  const rows = await q("SELECT value FROM app_meta WHERE key = 'schema_hash'");
  if (rows[0]?.value === SCHEMA_HASH) return { migrated: false, hash: SCHEMA_HASH };
  for (const statement of splitSql(SCHEMA_SQL)) await q(statement);
  await q(
    "INSERT INTO app_meta (key, value) VALUES ('schema_hash', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [SCHEMA_HASH],
  );
  return { migrated: true, hash: SCHEMA_HASH };
}

// Satu janji migrasi per instance; bila gagal, dicoba lagi pada request berikutnya.
export function makeEnsureSchema(getQuery) {
  let pending = null;
  return () => {
    pending ??= migrate(getQuery()).catch((err) => {
      pending = null;
      throw err;
    });
    return pending;
  };
}
