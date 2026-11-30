import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

import type { Plugin } from 'vite';

function vercelApiDevPlugin(mode: string): Plugin {
  return {
    name: 'vercel-api-dev-middleware',
    configureServer(server) {
      const loadedEnv = loadEnv(mode, process.cwd(), '');
      for (const [key, value] of Object.entries(loadedEnv)) {
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || '';
        const parsedUrl = new URL(rawUrl, 'http://localhost');
        const pathname = parsedUrl.pathname;

        if (!pathname.startsWith('/api/')) {
          return next();
        }

        const query: Record<string, string> = {};
        parsedUrl.searchParams.forEach((val, key) => {
          query[key] = val;
        });
        (req as any).query = query;

        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method || '')) {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
          }
          const rawBody = Buffer.concat(chunks).toString('utf8');
          if (rawBody.trim()) {
            try {
              (req as any).body = JSON.parse(rawBody);
            } catch {
              (req as any).body = rawBody;
            }
          } else {
            (req as any).body = {};
          }
        } else {
          (req as any).body = {};
        }

        (res as any).status = function (code: number) {
          this.statusCode = code;
          return this;
        };
        (res as any).json = function (body: unknown) {
          this.setHeader('Content-Type', 'application/json; charset=utf-8');
          this.end(JSON.stringify(body));
        };
        (res as any).send = function (body: unknown) {
          if (typeof body === 'object' && body !== null) {
            this.setHeader('Content-Type', 'application/json; charset=utf-8');
            this.end(JSON.stringify(body));
          } else {
            this.end(String(body ?? ''));
          }
        };

        const apiRel = pathname.replace(/^\/api/, '');
        const handlerPath = path.resolve(process.cwd(), `api${apiRel}.ts`);

        try {
          const mod = await server.ssrLoadModule(handlerPath);
          const fn = mod.default || mod;
          if (typeof fn === 'function') {
            await fn(req, res);
            return;
          } else {
            (res as any).status(404).json({ error: `API handler not a function for ${pathname}` });
            return;
          }
        } catch (err: any) {
          console.error(`Error executing API route ${pathname}:`, err);
          if (!res.headersSent) {
            (res as any).status(500).json({ error: err?.message || 'Internal Server Error in API Dev' });
          }
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      vercelApiDevPlugin(mode),
      VitePWA({
        registerType: 'prompt',
        manifest: false,
        injectRegister: false,
        devOptions: {
          enabled: false,
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,svg,png,woff2,woff}'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/auth\//],
          runtimeCaching: [
            {
              urlPattern: /^\/api\/.*/,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/auth\/.*/,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/[^/]*supabase\.co\/(?:auth|rest|realtime|storage)\/.*/i,
              handler: 'NetworkOnly',
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || '.', '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes('node_modules/react-router-dom/') ||
              id.includes('node_modules/react-router/')
            ) {
              return 'vendor-router';
            }
            if (
              id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/')
            ) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/motion/')) {
              return 'vendor-motion';
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
