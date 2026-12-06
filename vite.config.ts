import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const root = fileURLToPath(new URL('.', import.meta.url));

// npm run dev: /api/* dilayani router yang sama dengan produksi, memakai PGlite lokal di .data/
function apiLokal(): Plugin {
  return {
    name: 'kulak-api-lokal',
    apply: 'serve',
    async configureServer(server) {
      const { buatHandlersLokal } = await import('./src/server/dev-db.js');
      const { buatRouterMode } = await import('./src/server/router.js');
      const lokal = buatHandlersLokal(root);
      const route = buatRouterMode(lokal);
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const url = req.url ?? '';
        try {
          if (url.startsWith('/dev-foto/')) {
            const f = await lokal.bacaFoto(url.slice('/dev-foto/'.length).split('?')[0]);
            if (!f) { res.statusCode = 404; return res.end(); }
            res.setHeader('content-type', f.type);
            return res.end(f.data);
          }
          if (!url.startsWith('/api/') && url !== '/api') return next();
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const method = req.method ?? 'GET';
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const r = await route(new Request(`http://localhost${url}`, { method, headers, body: ['GET', 'HEAD'].includes(method) ? undefined : Buffer.concat(chunks) }));
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await r.arrayBuffer()));
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(err) }));
        }
      });
    },
  };
}

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    apiLokal(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false, // pakai public/manifest.webmanifest (sama dengan versi lama)
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/dev-foto/],
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        runtimeCaching: [
          { urlPattern: ({ url }) => url.pathname.startsWith('/samples/'), handler: 'CacheFirst', options: { cacheName: 'contoh-nota' } },
          // mesin OCR (tesseract) diunduh sekali dari CDN, lalu dipakai offline
          { urlPattern: ({ url }) => /jsdelivr|unpkg|tessdata/.test(url.hostname + url.pathname), handler: 'CacheFirst', options: { cacheName: 'ocr', expiration: { maxEntries: 20 } } },
        ],
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Library dipisah dari kode aplikasi: saat aplikasi di-update, HP cukup mengunduh ulang
        // kode aplikasi, library (jarang berubah) tetap dari cache. tesseract.js tidak disentuh (dimuat saat memotret).
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/.test(id)) return 'vendor-react';
          if (/[\\/]node_modules[\\/](radix-ui|@radix-ui)[\\/]/.test(id)) return 'vendor-radix';
          if (/[\\/]node_modules[\\/](@tanstack|zustand|sonner)[\\/]/.test(id)) return 'vendor-data';
          return undefined;
        },
      },
    },
  },
});
