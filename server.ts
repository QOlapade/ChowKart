import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { chowieHealth, handleChowieChat } from './server/chowie.ts';

// Same files Vite reads, so the server sees VITE_SUPABASE_* too.
dotenv.config({ path: ['.env.local', '.env'], quiet: true });

// Local server for `npm run dev` / `npm start`. On Vercel the same Chowie
// logic runs as functions in api/ and the site is served as static files.

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json(chowieHealth());
  });

  app.post('/api/chowie/chat', async (req: Request, res: Response) => {
    const result = await handleChowieChat({
      authorization: req.headers.authorization,
      ip: req.ip || req.socket.remoteAddress || 'unknown',
      body: req.body,
    });
    res.status(result.status).json(result.json);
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
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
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
