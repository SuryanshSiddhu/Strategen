import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (!process.env.VERCEL) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  dotenv.config({ path: path.resolve(__dirname, '../.env') });
}

function parseIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  port: parseIntEnv('PORT', 3001),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  alphaVantageApiKey: process.env.ALPHA_VANTAGE_API_KEY?.trim() || '',
  fredApiKey: process.env.FRED_API_KEY?.trim() || '',
  requestTimeoutMs: parseIntEnv('REQUEST_TIMEOUT_MS', 15000),
  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'http://127.0.0.1:5173,http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

export function redactSecrets(input: string): string {
  let out = input;
  const secrets = [
    { key: 'GEMINI_API_KEY', val: config.geminiApiKey },
    { key: 'ALPHA_VANTAGE_API_KEY', val: config.alphaVantageApiKey },
    { key: 'FRED_API_KEY', val: config.fredApiKey },
  ];
  for (const s of secrets) {
    if (s.val && s.val.length > 4) {
      out = out.split(s.val).join(`[REDACTED:${s.key}]`);
    }
  }
  // Also redact common query parameter leaks just in case
  out = out.replace(/(apikey|api_key)=([^&\s]+)/gi, '$1=[REDACTED]');
  return out;
}

export const TTL = {
  alphaVantageDailyMs: 6 * 60 * 60 * 1000,   // 6 hours
  alphaVantageQuoteMs: 15 * 60 * 1000,       // 15 minutes
  alphaVantageSearchMs: 24 * 60 * 60 * 1000, // 24 hours
  fredMs: 12 * 60 * 60 * 1000,               // 12 hours
  worldBankMs: 24 * 60 * 60 * 1000,          // 24 hours
  geminiMs: 10 * 60 * 1000,                  // 10 minutes
};
