import path from 'path';
import express from 'express';
import dotenv from 'dotenv';
import { createApp } from './server/app.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = createApp();

  // Vite dev middleware or production static serving
  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Academic Progress Tracker server running on http://localhost:${PORT}`);
  });
}

startServer();
