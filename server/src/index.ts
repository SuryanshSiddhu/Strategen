import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { config, redactSecrets } from './config.js';
import { ApiError } from './http.js';
import { sharedCache } from './cache.js';
import aiRoutes from './routes/ai.js';
import marketRoutes from './routes/market.js';
import macroRoutes from './routes/macro.js';

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || config.allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
  })
);
app.use(express.json({ limit: '512kb' }));

// Health check — exposes boolean configuration status only, never credentials
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptimeSec: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    cacheEntries: sharedCache.size(),
    providers: {
      gemini: {
        configured: Boolean(config.geminiApiKey),
        model: config.geminiModel,
      },
      alphaVantage: {
        configured: Boolean(config.alphaVantageApiKey),
      },
      fred: {
        configured: Boolean(config.fredApiKey),
      },
      worldBank: {
        configured: true,
        authRequired: false,
      },
    },
  });
});

app.use('/api/ai', aiRoutes);
app.use('/api/market', marketRoutes);
app.use('/api/macro', macroRoutes);

app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API route not found.', code: 'NOT_FOUND' });
});

// Centralized error handler — guarantees secrets are never leaked
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({
      error: redactSecrets(err.message),
      code: err.code,
      provider: err.provider,
      retryable: err.retryable,
    });
    return;
  }
  const message = err instanceof Error ? redactSecrets(err.message) : 'Unexpected server error';
  console.error('[server error]', message);
  res.status(500).json({
    error: 'Internal server error.',
    code: 'INTERNAL_ERROR',
  });
});

app.listen(config.port, '127.0.0.1', () => {
  console.log(`Strategen API server listening on http://127.0.0.1:${config.port}`);
  console.log(
    `Providers configured — Gemini: ${Boolean(config.geminiApiKey)} (${config.geminiModel}), Alpha Vantage: ${Boolean(config.alphaVantageApiKey)}, FRED: ${Boolean(config.fredApiKey)}, World Bank: true (keyless)`
  );
});
