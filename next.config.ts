import type { NextConfig } from 'next';

// Vercel: kode ini dijalankan sebagai fungsi Node (route handler), bukan edge.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@electric-sql/pglite'],
};

export default nextConfig;
