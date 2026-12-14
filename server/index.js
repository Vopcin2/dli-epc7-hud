import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { LocalStore } from './store.js';
import { createAuth } from './auth.js';
import { DliAdapter } from './dli/adapter.js';
import { createApiRouter, SequenceRunner } from './routes/api.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export function createApp(options = {}) {
  const env = options.env || process.env;
  const dataDir = options.dataDir || path.join(ROOT_DIR, 'data');
  const distDir = options.distDir || path.join(ROOT_DIR, 'dist');

  const store = options.store || new LocalStore(dataDir);
  const adapter =
    options.adapter ||
    new DliAdapter({
      host: env.DLI_HOST || '192.168.0.100',
      username: env.DLI_USERNAME || 'admin',
      password: env.DLI_PASSWORD || '1234',
      apiMode: env.DLI_API_MODE || 'auto',
      mockMode: String(env.DLI_MOCK_MODE ?? 'true').toLowerCase() !== 'false',
      cycleDurationMs: options.cycleDurationMs ?? 3000
    });

  const sequenceRunner =
    options.sequenceRunner ||
    new SequenceRunner({
      adapter,
      store,
      stepDelayScaleMs: options.stepDelayScaleMs ?? 1000
    });

  const auth = createAuth({
    pin: env.DASHBOARD_PIN || '0451',
    secret: env.SESSION_SECRET || 'change-this-random-secret',
    store
  });

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use(express.json());
  app.use(cookieParser());

  app.use('/api/auth', auth.router);
  app.use('/api', auth.requireAuth, createApiRouter({ adapter, store, sequenceRunner }));

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return { app, store, adapter, sequenceRunner, auth };
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  const port = Number(process.env.PORT || 3080);
  const { app, adapter } = createApp();
  app.listen(port, () => {
    const diag = adapter.getDiagnostics();
    console.log(
      `[EPC7-HUD] Server listening on http://localhost:${port} (mode=${diag.mockMode ? 'mock' : diag.configuredApiMode}, host=${diag.host})`
    );
  });
}
