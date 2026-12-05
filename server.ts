import './server/loadEnv.js';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chowieHealth, handleChowieChat } from './server/chowie.js';
import { handleChowiePlan, MAX_CHOWIE_PLAN_BODY_BYTES } from './server/chowiePlan.js';
import { handleDeleteAccount } from './server/account.js';
import { extractClientIp, MAX_CHOWIE_BODY_BYTES } from './server/chowieSecurity.js';
import { corsHeadersFor } from './server/cors.js';
import { handleSupportNotify, MAX_SUPPORT_NOTIFY_BODY_BYTES } from './server/supportNotify.js';

// Local server for `npm run dev` / `npm start`. On Vercel the same Chowie
// logic runs as functions in api/ and the site is served as static files.

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const isProduction = process.env.NODE_ENV === 'production';
  const app = express();
  app.disable('x-powered-by');

  const cspHeader = isProduction
    ? PRODUCTION_CSP
    : PRODUCTION_CSP.replace(
        "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
        "connect-src 'self' https://*.supabase.co wss://*.supabase.co ws://localhost:* ws://127.0.0.1:*"
      );

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    res.setHeader('Content-Security-Policy', cspHeader);
    next();
  });

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const cors = corsHeadersFor(req.headers.origin, 'GET, POST, OPTIONS');
    for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
    if (req.method === 'OPTIONS') {
      res.setHeader('Cache-Control', 'no-store');
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(chowieHealth());
  });

  app.post('/api/account/delete', async (req: Request, res: Response) => {
    const result = await handleDeleteAccount({
      authorization: req.headers.authorization,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.status).json(result.json);
  });

  app.post(
    '/api/chowie/chat',
    (req: Request, res: Response, next: NextFunction) => {
      const ct = (req.headers['content-type'] || '').toLowerCase();
      if (!ct.includes('application/json')) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(415).json({ error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json.' });
        return;
      }
      next();
    },
    express.json({ limit: MAX_CHOWIE_BODY_BYTES }),
    async (req: Request, res: Response) => {
      const ip = extractClientIp(
        (name) => req.headers[name.toLowerCase()],
        req.socket.remoteAddress || req.ip || 'unknown'
      );
      const result = await handleChowieChat({
        authorization: req.headers.authorization,
        ip,
        body: req.body,
      });
      res.setHeader('Cache-Control', 'no-store');
      if (result.headers) {
        for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
      }
      res.status(result.status).json(result.json);
    }
  );

  app.post(
    '/api/chowie/plan',
    (req: Request, res: Response, next: NextFunction) => {
      const ct = (req.headers['content-type'] || '').toLowerCase();
      if (!ct.includes('application/json')) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(415).json({ error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json.' });
        return;
      }
      next();
    },
    express.json({ limit: MAX_CHOWIE_PLAN_BODY_BYTES }),
    async (req: Request, res: Response) => {
      const ip = extractClientIp(
        (name) => req.headers[name.toLowerCase()],
        req.socket.remoteAddress || req.ip || 'unknown'
      );
      const result = await handleChowiePlan({ authorization: req.headers.authorization, ip, body: req.body });
      res.setHeader('Cache-Control', 'no-store');
      if (result.headers) {
        for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
      }
      res.status(result.status).json(result.json);
    }
  );

  app.post(
    '/api/support/notify',
    (req: Request, res: Response, next: NextFunction) => {
      const ct = (req.headers['content-type'] || '').toLowerCase();
      if (!ct.includes('application/json')) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(415).json({ error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json.', notified: false });
        return;
      }
      next();
    },
    express.json({ limit: MAX_SUPPORT_NOTIFY_BODY_BYTES }),
    async (req: Request, res: Response) => {
      const ip = extractClientIp(
        (name) => req.headers[name.toLowerCase()],
        req.socket.remoteAddress || req.ip || 'unknown'
      );
      const result = await handleSupportNotify({ ip, body: req.body });
      res.setHeader('Cache-Control', 'no-store');
      res.status(result.status).json(result.json);
    }
  );

  // Return JSON errors for malformed or oversized API payloads instead of HTML stack traces.

  app.use('/api', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!err || typeof err !== 'object') {
      next(err);
      return;
    }
    const e = err as { type?: string; status?: number };
    res.setHeader('Cache-Control', 'no-store');
    if (e.type === 'entity.too.large' || e.status === 413) {
      res.status(413).json({ error: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.' });
      return;
    }
    if (e.type === 'entity.parse.failed' || e.status === 400) {
      res.status(400).json({ error: 'INVALID_JSON', message: 'Request body must be valid JSON.' });
      return;
    }
    console.error('API middleware error:', err);
    res.status(500).json({ error: 'SERVER_ERROR', message: 'Unexpected server error.' });
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'NOT_FOUND', message: 'API route not found.' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexPath)) {
      console.warn(`Warning: ${indexPath} not found. Run "npm run build" before starting in production mode.`);
    }
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (!fs.existsSync(indexPath)) {
        res.status(503).send('Application bundle not built yet. Run "npm run build".');
        return;
      }
      res.sendFile(indexPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ChowKart server running on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ChowKart server:', err);
  process.exit(1);
});
