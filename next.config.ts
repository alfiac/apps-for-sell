import type { NextConfig } from 'next';

// Vercel: kode ini dijalankan sebagai fungsi Node (route handler), bukan edge.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@electric-sql/pglite'],
  // next dev: foto lokal disimpan dengan url /dev-foto/<nama> (sama dengan server lama)
  async rewrites() {
    return process.env.NODE_ENV === 'production' ? [] : [{ source: '/dev-foto/:nama', destination: '/api/dev-foto/:nama' }];
  },
};

export default nextConfig;
