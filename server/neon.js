import { neon } from '@neondatabase/serverless';

let sql;

// Mengembalikan q(text, params) -> rows, memakai driver HTTP Neon.
export function getQuery() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum di-set di environment.');
  sql ??= neon(process.env.DATABASE_URL);
  return (text, params = []) => sql.query(text, params);
}
