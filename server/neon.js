import { neon } from '@neondatabase/serverless';

let sql;

function client() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum di-set di environment.');
  sql ??= neon(process.env.DATABASE_URL);
  return sql;
}

// Mengembalikan q(text, params) -> rows, memakai driver HTTP Neon.
export function getQuery() {
  const s = client();
  return (text, params = []) => s.query(text, params);
}

// Beberapa statement dalam satu transaksi: tx([[text, params], ...])
export function getTx() {
  const s = client();
  return (statements) => s.transaction(statements.map(([text, params]) => s.query(text, params ?? [])));
}
