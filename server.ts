import fs from 'fs';
import path from 'path';
import express from 'express';
import dotenv from 'dotenv';
import { createApp } from './server/app.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = createApp();

  const distPath = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const shouldServeBuilt =
    process.env.NODE_ENV === 'production' && fs.existsSync(distIndexPath);

  if (!shouldServeBuilt) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(distIndexPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Academic Progress Tracker server running on http://localhost:${PORT}`);
  });
}

startServer();
