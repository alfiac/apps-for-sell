import { neon } from '@neondatabase/serverless';

// Satu klien per variabel lingkungan: DATABASE_URL (data asli) dan DATABASE_URL_SIMULASI (mode simulasi).
const clients = new Map();

function client(envName) {
  const url = process.env[envName];
  if (!url) throw new Error(`${envName} belum di-set di environment.`);
  if (!clients.has(envName)) clients.set(envName, neon(url));
  return clients.get(envName);
}

// Mengembalikan q(text, params) -> rows, memakai driver HTTP Neon.
export function getQuery(envName = 'DATABASE_URL') {
  const s = client(envName);
  return (text, params = []) => s.query(text, params);
}

// Beberapa statement dalam satu transaksi: tx([[text, params], ...])
export function getTx(envName = 'DATABASE_URL') {
  const s = client(envName);
  return (statements) => s.transaction(statements.map(([text, params]) => s.query(text, params ?? [])));
}
