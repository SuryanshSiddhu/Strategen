import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function redact(text: string): string {
  let out = text;
  for (const name of ['GEMINI_API_KEY', 'ALPHA_VANTAGE_API_KEY', 'FRED_API_KEY']) {
    const val = process.env[name];
    if (val && val.length > 4) {
      out = out.split(val).join(`[REDACTED:${name}]`);
    }
  }
  return out;
}

async function fetchWithTimeout(url: string, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function testGemini() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { provider: 'Gemini', ok: false, error: 'GEMINI_API_KEY is missing' };

  const candidates = ['gemini-3.5-flash-lite', 'gemini-3.7-flash'];
  const ai = new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 15000 } });

  for (const model of candidates) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: 'Reply with exactly: OK_STRATEGEN_VERIFIED',
      });
      return {
        provider: 'Gemini',
        ok: true,
        model,
        responsePreview: (response.text || '').trim().slice(0, 120),
      };
    } catch (err: unknown) {
      const msg = redact(err instanceof Error ? err.message : String(err));
      console.log(`[Gemini] model ${model} failed: ${msg.slice(0, 220)}`);
      if (model === candidates[candidates.length - 1]) {
        return {
          provider: 'Gemini',
          ok: false,
          triedModels: candidates,
          error: msg.slice(0, 400),
        };
      }
    }
  }
  return { provider: 'Gemini', ok: false, error: 'No model succeeded' };
}

async function testAlphaVantage() {
  const key = process.env.ALPHA_VANTAGE_API_KEY;
  if (!key) return { provider: 'Alpha Vantage', ok: false, error: 'ALPHA_VANTAGE_API_KEY is missing' };

  try {
    const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=IBM&outputsize=compact&apikey=${encodeURIComponent(key)}`;
    const res = await fetchWithTimeout(url);
    const data = (await res.json()) as Record<string, unknown>;

    if (!res.ok) {
      return { provider: 'Alpha Vantage', ok: false, status: res.status, error: 'HTTP error' };
    }
    if (data['Error Message']) {
      return { provider: 'Alpha Vantage', ok: false, error: redact(String(data['Error Message'])) };
    }
    if (data['Note'] || data['Information']) {
      return {
        provider: 'Alpha Vantage',
        ok: false,
        rateLimited: true,
        message: redact(String(data['Note'] || data['Information'])).slice(0, 300),
      };
    }
    const series = data['Time Series (Daily)'] as Record<string, Record<string, string>> | undefined;
    const dates = series ? Object.keys(series).sort().reverse() : [];
    const latestDate = dates[0];
    return {
      provider: 'Alpha Vantage',
      ok: dates.length > 0,
      symbol: 'IBM',
      points: dates.length,
      latestDate,
      latestClose: latestDate ? series?.[latestDate]?.['4. close'] : undefined,
      rateLimitHeaders: {
        remaining: res.headers.get('x-ratelimit-remaining'),
        limit: res.headers.get('x-ratelimit-limit'),
      },
    };
  } catch (err: unknown) {
    return {
      provider: 'Alpha Vantage',
      ok: false,
      error: redact(err instanceof Error ? err.message : String(err)).slice(0, 300),
    };
  }
}

async function testFred() {
  const key = process.env.FRED_API_KEY;
  if (!key) return { provider: 'FRED', ok: false, error: 'FRED_API_KEY is missing' };

  try {
    const url = `https://api.stlouisfed.org/fred/series/observations?series_id=CPIAUCSL&api_key=${encodeURIComponent(key)}&file_type=json&sort_order=desc&limit=5`;
    const res = await fetchWithTimeout(url);
    const data = (await res.json()) as {
      error_code?: number;
      error_message?: string;
      observations?: Array<{ date: string; value: string }>;
    };
    if (!res.ok || data.error_code) {
      return {
        provider: 'FRED',
        ok: false,
        status: res.status,
        error: redact(data.error_message || `HTTP ${res.status}`),
      };
    }
    const obs = data.observations || [];
    return {
      provider: 'FRED',
      ok: obs.length > 0,
      seriesId: 'CPIAUCSL',
      latestObservation: obs[0],
      returnedCount: obs.length,
    };
  } catch (err: unknown) {
    return {
      provider: 'FRED',
      ok: false,
      error: redact(err instanceof Error ? err.message : String(err)).slice(0, 300),
    };
  }
}

async function testWorldBank() {
  try {
    const url = 'https://api.worldbank.org/v2/country/IND;USA/indicator/NY.GDP.MKTP.KD.ZG?format=json&per_page=10&date=2020:2025';
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      return { provider: 'World Bank', ok: false, status: res.status, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as unknown[];
    const rows = Array.isArray(data[1]) ? (data[1] as Array<{ country: { value: string }; date: string; value: number | null }>) : [];
    const sample = rows.find((r) => r.value !== null) || rows[0];
    return {
      provider: 'World Bank',
      ok: rows.length > 0,
      indicator: 'NY.GDP.MKTP.KD.ZG',
      returnedCount: rows.length,
      sample: sample
        ? { country: sample.country.value, date: sample.date, value: sample.value }
        : null,
    };
  } catch (err: unknown) {
    return {
      provider: 'World Bank',
      ok: false,
      error: redact(err instanceof Error ? err.message : String(err)).slice(0, 300),
    };
  }
}

async function runOne(label: string, fn: () => Promise<unknown>) {
  const start = Date.now();
  const res = await fn();
  console.log(`[${label}] (${Date.now() - start}ms)`);
  console.log(JSON.stringify(res, null, 2));
  console.log('---');
}

async function main() {
  console.log('Running live API verification (keys redacted)...\n');
  await Promise.all([
    runOne('Gemini', testGemini),
    runOne('Alpha Vantage', testAlphaVantage),
    runOne('FRED', testFred),
    runOne('World Bank', testWorldBank),
  ]);
}

main().catch((err) => {
  console.error('Verification failed:', redact(String(err)));
  process.exit(1);
});
