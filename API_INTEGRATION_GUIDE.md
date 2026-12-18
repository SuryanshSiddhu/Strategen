# Strategen API Integration Guide

This guide documents the backend proxy architecture, credential setup, endpoints, live verification, caching, rate limits, and limitations for Strategen's external integrations.

## Architecture Overview

```
Browser (React / Vite :5173)
   │  only calls relative /api/* (zero API keys in frontend)
   ▼
Vite Dev Proxy (/api → http://127.0.0.1:3001)
   │
   ▼
Express Backend (server/src/index.ts :3001)
   ├── /api/health             → Provider configuration status (booleans only)
   ├── /api/ai/*               → Google Gemini (@google/genai) — sole AI provider
   ├── /api/market/*           → Alpha Vantage (equities, trends, search)
   ├── /api/macro/fred/*       → St. Louis Fed FRED (U.S. macro indicators)
   └── /api/macro/worldbank/*  → World Bank Open Data v2 (keyless global macro)
```

### Core Architectural Guarantee
> **AI explains. The model calculates.**
- All P&L, scenario, sensitivity, scoring, and risk figures are computed solely by the deterministic TypeScript engine in `src/engine/`.
- Gemini receives structured JSON outputs from that engine under strict system instructions and a JSON response schema — it never replaces or invents deterministic calculations.
- External macroeconomic data (FRED / World Bank) and equity data (Alpha Vantage) are strictly labeled as external context and kept separate from company-level industry benchmarks (`src/data/benchmarks.ts`).
- If the backend or any external provider fails, Strategen's core workflow and offline deterministic explainer (`src/engine/aiExplainer.ts`) continue functioning without interruption.

---

## Configuration

1. Copy `server/.env.example` to `server/.env` (if not already created).
2. Populate your credentials in `server/.env`:

```env
GEMINI_API_KEY=<your-gemini-api-key>
ALPHA_VANTAGE_API_KEY=<your-alpha-vantage-api-key>
FRED_API_KEY=<your-fred-api-key>
PORT=3001
GEMINI_MODEL=gemini-3.5-flash-lite
REQUEST_TIMEOUT_MS=15000
ALLOWED_ORIGINS=http://127.0.0.1:5173,http://localhost:5173
```

### Security Rules
- `server/.env` is listed in `.gitignore` and verified via `git check-ignore -v server/.env`.
- **Never** prefix secrets with `VITE_` or reference them inside `src/`.
- **Never** commit `server/.env` to version control.
- All backend errors and logs pass through `redactSecrets()` in `server/src/config.ts`.
- `/api/health` returns boolean `configured` flags only — never key values.

---

## Providers & Endpoints

### 1. Health Check
- `GET /api/health`
  - Returns server status, uptime, cache entry count, and provider configuration flags.

### 2. Google Gemini (`/api/ai/*`)
- SDK: `@google/genai` (only AI provider; no Groq, OpenAI, or Claude).
- Verified model: `gemini-3.5-flash-lite`. *(Note: `gemini-2.5-flash` returned HTTP 404 as unavailable for new users during live verification.)*
- Endpoints (all `POST`, validated via Zod):
  - `/api/ai/scenario-interpretation` — interprets selected scenario deltas, score, and sensitivity drivers.
  - `/api/ai/strategy-analysis` — evaluates unit economics, margin/growth trade-offs, and optional FRED macro context.
  - `/api/ai/recommendations` — generates prioritized strategic recommendations with pilot next steps.
  - `/api/ai/risk-opportunity` — balanced risk & opportunity analysis grounded in engine risks and assumptions.
  - `/api/ai/business-report` — structured executive narrative sections for the Report view & PDF export.
- Every response includes an `audit` block with `provider`, `model`, `provenance: "AIEstimated"`, `groundedInEngineOutputs: true`, `generatedAt`, `cached`, and `referencedFigures`.

### 3. Alpha Vantage (`/api/market/*`)
- Endpoints (`GET`):
  - `/api/market/presets` — curated tickers (`SPY`, `QQQ`, `DASH`, `UBER`, `MSFT`, `CRM`, `IBM`) and current rate-limit budget.
  - `/api/market/daily?symbol=IBM` — historical daily OHLCV series (compact, ~100 trading days) plus computed analytics: SMA-20, SMA-50, period return %, annualized volatility %, max drawdown %, average daily volume, and trend direction.
  - `/api/market/quote?symbol=IBM` — latest trading quote snapshot.
  - `/api/market/search?keywords=microsoft` — ticker symbol search.
- Rate limits & protection:
  - Alpha Vantage does not send standard HTTP rate-limit headers; limits are returned in JSON `Note`/`Information` fields.
  - Server enforces a sliding-window limiter (`5 req/min`, `25 req/day` to match typical free-tier quotas).
  - If rate-limited or upstream fails and a stale cache entry exists, the server serves stale data with `meta.stale: true` and a warning message.

### 4. FRED (`/api/macro/fred/*`)
- Endpoints (`GET`):
  - `/api/macro/fred/catalog` — metadata for all curated indicators.
  - `/api/macro/fred/indicators` — latest value, previous value, delta, unit, frequency, source attribution, and observation date for all curated series:
    - Inflation: `CPIAUCSL`, `CPILFESL`
    - Interest Rates: `FEDFUNDS`, `GS10`, `DGS2`
    - GDP & Growth: `A191RL1Q225SBEA`, `GDPC1`
    - Labor: `UNRATE`
  - `/api/macro/fred/series/:id?start=YYYY-MM-DD&end=YYYY-MM-DD&limit=60` — chronological historical series.
- Partial failure isolation: `/indicators` uses `Promise.allSettled`, so one unavailable series does not break the remaining cards.

### 5. World Bank Open Data v2 (`/api/macro/worldbank/*`)
- Public API — **no API key required**.
- Endpoints (`GET`):
  - `/api/macro/worldbank/catalog` — curated indicators and ISO-3 country list (`IND`, `USA`, `GBR`, `DEU`, `JPN`, `SGP`, `CHN`, `BRA`).
  - `/api/macro/worldbank/countries?codes=IND,USA,GBR,DEU&indicator=NY.GDP.MKTP.KD.ZG&startYear=2016` — cross-country comparison + unified timeline for charts.
  - `/api/macro/worldbank/history?country=IND&indicator=NY.GDP.MKTP.KD.ZG&startYear=2010` — single-country historical macroeconomic series.
- Curated indicators:
  - `NY.GDP.MKTP.KD.ZG` — GDP growth (annual %)
  - `NY.GDP.PCAP.CD` — GDP per capita (current US$)
  - `FP.CPI.TOTL.ZG` — Inflation, consumer prices (annual %)
  - `SL.UEM.TOTL.ZS` — Unemployment (% of total labor force)
  - `FR.INR.RINR` — Real interest rate (%)
- Every response includes `dataScope: "macroeconomic_country_level"` and a `distinctionNote` clarifying it is separate from Strategen's company-level industry benchmarks.

---

## Caching TTLs

All caching is in-memory on the backend (`server/src/cache.ts`, capped at 300 entries):

| Provider / Endpoint | TTL |
|---|---|
| Gemini (`/api/ai/*`, keyed by payload hash) | 10 minutes |
| Alpha Vantage daily series | 6 hours |
| Alpha Vantage quote | 15 minutes |
| Alpha Vantage symbol search | 24 hours |
| FRED series | 12 hours |
| World Bank country data | 24 hours |

---

## Live Verification & Testing

### 1. Direct provider verification (keys redacted)
```bash
npm run verify:apis
```
Verifies live authentication and response payloads for Gemini, Alpha Vantage, FRED, and World Bank.

### 2. Full regression + live endpoint smoke tests
```bash
npm run build:all
./server/node_modules/.bin/tsx.cmd server/scripts/testAll.ts
```
Validates:
- Deterministic repeatability of `runBaselineModel`, `runScenarioSimulation`, `runSensitivityAnalysis`, `computeRecommendationScore`, `generateRisks`, and `validateInputsAgainstBenchmarks`.
- `/api/health` returns configured booleans with zero secret leaks.
- Alpha Vantage live fetch + second-call cache hit.
- FRED live indicators load.
- World Bank live country comparison with `dataScope` tagging.
- Gemini schema validation (`400` on invalid payload), `/api/ai/scenario-interpretation`, and `/api/ai/business-report`.

### 3. Production bundle secret check
Confirm zero credentials or secret env var names appear inside `src/` or `dist/`.

---

## Rate Limits & Known Limitations

- **Alpha Vantage free tier** is strictly limited (typically 25 requests/day, 5 requests/minute). Use cached preset tickers and avoid rapid repeated searches.
- **In-memory cache** resets when the backend restarts. For multi-instance production hosting, replace `server/src/cache.ts` with Redis or a persistent store.
- **Gemini model availability**: Google deprecates older models for new keys (e.g., `gemini-2.5-flash` returned 404). Update `GEMINI_MODEL` in `server/.env` if needed without changing code.
- **World Bank reporting lag**: Country-level annual data may lag 1–2 years depending on the country and indicator.
- **Macro vs. company scope**: FRED (U.S.) and World Bank (country-level) indicators are for strategic context and are **not** auto-injected into the deterministic P&L equations.
- **Local-only CORS**: Default `ALLOWED_ORIGINS` allows `http://127.0.0.1:5173` and `http://localhost:5173`. Update for any deployed frontend origin.
