/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack(config, { isServer }) {
    // `node:sqlite` adalah modul bawaan Node yang baru; pastikan webpack
    // tidak mencoba mem-bundle-nya, cukup di-require saat runtime.
    if (isServer) {
      config.externals = [...(config.externals ?? []), { 'node:sqlite': 'commonjs node:sqlite' }];
    }
    return config;
  },
};

export default nextConfig;
