import { register } from 'tsx/esm/api';

register();

import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { VercelRequest, VercelResponse } from '@vercel/node';

function loadDotEnvFiles(): void {
  const candidates = ['.env.local', '.env'];
  for (const filename of candidates) {
    const filePath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          val.length >= 2 &&
          ((val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'")))
        ) {
          val = val.slice(1, -1);
        }
        if (key && process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    } catch {
      // Ignore unreadable env file
    }
  }
}

loadDotEnvFiles();

const apiRoot = path.resolve(process.cwd(), 'api');
const isProd = process.env.NODE_ENV === 'production';

interface ResolvedApiRoute {
  handler: (req: VercelRequest, res: VercelResponse) => Promise<void> | void;
  routeParams: Record<string, string>;
}

async function resolveApiHandler(pathname: string): Promise<ResolvedApiRoute | null> {
  const cleanRel = pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
  if (!cleanRel || cleanRel.includes('..')) {
    return null;
  }
  const segments = cleanRel.split('/').filter(Boolean);
  if (segments.some((seg) => seg.startsWith('_'))) {
    return null;
  }

  let resolved: string | null = null;
  const routeParams: Record<string, string> = {};

  const tsCandidate = path.resolve(apiRoot, `${cleanRel}.ts`);
  const indexCandidate = path.resolve(apiRoot, cleanRel, 'index.ts');
  if (fs.existsSync(tsCandidate)) {
    resolved = tsCandidate;
  } else if (fs.existsSync(indexCandidate)) {
    resolved = indexCandidate;
  } else if (segments.length === 2 && segments[0] === 'ai') {
    const aiDispatcher = path.resolve(apiRoot, 'ai', '[action].ts');
    if (fs.existsSync(aiDispatcher)) {
      resolved = aiDispatcher;
      routeParams.action = segments[1];
    }
  }

  if (!resolved || !resolved.startsWith(apiRoot + path.sep)) {
    return null;
  }

  const modUrl = isProd
    ? pathToFileURL(resolved).href
    : `${pathToFileURL(resolved).href}?t=${Math.floor(fs.statSync(resolved).mtimeMs)}`;
  const mod = (await import(modUrl)) as {
    default?: (req: VercelRequest, res: VercelResponse) => Promise<void> | void;
  };
  return typeof mod.default === 'function'
    ? { handler: mod.default, routeParams }
    : null;
}

function adaptQuery(query: Request['query']): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [key, val] of Object.entries(query)) {
    if (typeof val === 'string') {
      out[key] = val;
    } else if (Array.isArray(val)) {
      out[key] = val.map((item) => String(item));
    }
  }
  return out;
}

async function handleApiRoute(req: Request, res: Response): Promise<void> {
  try {
    const resolved = await resolveApiHandler(req.path);
    if (!resolved) {
      res.status(404).json({
        code: 'not_found',
        error: `Endpoint API ${req.path} tidak ditemukan.`,
        message: `Endpoint API ${req.path} tidak ditemukan.`,
      });
      return;
    }

    const queryObj = { ...adaptQuery(req.query), ...resolved.routeParams };
    const adaptedReq = new Proxy(req, {
      get(target, prop) {
        if (prop === 'query') return queryObj;
        const val = Reflect.get(target, prop, target);
        return typeof val === 'function' ? val.bind(target) : val;
      },
    }) as unknown as VercelRequest;

    await resolved.handler(adaptedReq, res as unknown as VercelResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan pada server API.';
    console.error(`Error executing API route ${req.path}:`, err);
    if (!res.headersSent) {
      res.status(500).json({
        code: 'model_error',
        error: message,
        message,
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.all('/api/{*splat}', (req, res) => {
    void handleApiRoute(req, res);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('{*splat}', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ code: 'not_found', error: 'API route not found' });
        return;
      }
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output tidak ditemukan. Jalankan npm run build terlebih dahulu.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Hanly Academy server running on http://0.0.0.0:${port} (${isProd ? 'prod' : 'dev'})`);
  });
}

void startServer();
