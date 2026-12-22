# Strategen

> AI explains. The model calculates.

**Strategen** is an interactive decision intelligence platform that lets businesses simulate common strategic decisions, calibrate them against sourced industry benchmarks, contextualize decisions with live market & macroeconomic data, and generate executive-ready interpretations powered by **Google Gemini** — with full transparency into which numbers are measured, assumed, benchmark-derived, or AI-narrated.

## What it does

1. **Set up your company & primary market** — pick an industry (Food Delivery or SaaS), country, city/region, and currency (with validation and legacy profile migration)
2. **Calibrate against regional/industry benchmarks** — every user-entered value is validated using the Country → Region → Industry fallback resolver, with transparent scope, period, and source citations
3. **Generate a baseline** — the deterministic engine produces your baseline P&L with every number provenance-tagged and currency-consistent
4. **Simulate scenarios** — test 4 strategic levers (price change, delivery fee, marketing spend, fixed cost reduction) with three elasticity cases (Conservative / Base / Optimistic)
5. **Compare side-by-side** — scenarios ranked by a confidence-adjusted Recommendation Score across Financial Return, Growth, and Risk
6. **Inspect market & macro context** — view country-specific macro data via the **World Bank Open Data API**, U.S. macro indicators via **FRED** (strictly labeled U.S.-only and gated for non-U.S. markets), and historical equities via **Alpha Vantage**
7. **Ask Gemini AI** — generate market-aware scenario interpretations, strategy analysis, short-term & long-term action plans, risk/opportunity assessments, and executive PDF report narratives strictly grounded in the deterministic engine's outputs (with an offline deterministic fallback)

## The core principle

> Every financial number displayed was produced by the deterministic simulation engine. The AI layer can only consume structured engine outputs — it cannot invent or alter a financial figure as free text.

This is enforced architecturally on both client and server. Gemini receives structured JSON from the deterministic engine under strict system instructions and JSON schema validation. If the backend or any external API is unavailable, the core simulation workflow and deterministic explainer continue working uninterrupted.

## Stack

- **Frontend:** React 18, TypeScript, Tailwind CSS, Recharts, Lucide React
- **Backend Proxy:** Node.js, Express, TypeScript, Zod, `@google/genai` (Google Gemini only)
- **External Data:** Alpha Vantage (market data), FRED (U.S. macro), World Bank v2 (keyless country-level macro)
- **State:** React Context + `useReducer`, with `localStorage` persistence
- **Build:** Vite 5 + `tsc`
- **PDF export:** `jsPDF` + `html2canvas` (client-side, optional Gemini executive narrative)

## Project structure

```
CODE/
├── src/
│   ├── types/                  # TypeScript types (single source of truth)
│   ├── data/                   # Sourced company-level benchmark library + industry presets
│   ├── engine/                 # Deterministic financial engine (untouched source of all numbers)
│   │   ├── baseline.ts         # Baseline model + 4 scenario types + benchmark validation
│   │   ├── sensitivity.ts      # Tornado analysis via re-simulation
│   │   ├── scoring.ts          # Confidence-adjusted 3-dimension scoring
│   │   ├── risks.ts            # Auto-generated risk list
│   │   └── aiExplainer.ts      # Offline deterministic explainer fallback
│   ├── services/
│   │   └── api.ts              # Typed frontend client calling /api/* only (zero keys)
│   ├── state/                  # React Context store with localStorage persistence
│   ├── components/
│   │   ├── Layout.tsx          # Sidebar nav + header
│   │   ├── KPI.tsx             # Reusable KPI tiles
│   │   ├── ProvenanceBadge.tsx # 4-tier provenance + confidence indicator
│   │   ├── charts/             # Recharts components
│   │   └── pages/              # 9 views (Setup, Inputs, Baseline, Scenarios, Compare, Sensitivity, AI, Market & Macro, Report)
│   └── utils/                  # Currency / percent formatters
├── server/
│   ├── .env                    # Local credentials (gitignored, NEVER commit)
│   ├── .env.example            # Blank credential template
│   ├── scripts/
│   │   ├── verifyApis.ts       # Live connectivity verification (keys redacted)
│   │   └── testAll.ts          # Deterministic regression + live endpoint tests
│   └── src/
│       ├── config.ts           # Validated env config, secret redaction, cache TTLs
│       ├── cache.ts            # In-memory TTL cache
│       ├── http.ts             # Timeout fetch wrapper + sliding-window rate limiter
│       ├── services/           # geminiService, alphaVantageService, fredService, worldBankService
│       ├── routes/             # /api/ai, /api/market, /api/macro
│       └── index.ts            # Express server + /api/health
├── scripts/dev.mjs             # Runs frontend + backend together
├── API_INTEGRATION_GUIDE.md    # Setup, testing, endpoints, caching, rate limits, limitations
└── vite.config.ts              # Dev proxy /api → http://127.0.0.1:3001
```

## Run locally

```bash
# Install frontend & backend dependencies
npm install
npm --prefix server install

# Configure server/.env (copy from server/.env.example and add keys)

# Run both frontend (http://127.0.0.1:5173) and backend (http://127.0.0.1:3001)
npm run dev

# Or run separately
npm run dev:client
npm run dev:server

# Production builds
npm run build:all

# Verify mocked regional market, benchmark fallback, currency & retry tests (no paid API calls)
npm run test:regional

# Verify live API connections (keys redacted)
npm run verify:apis
```

See [REGIONAL_MARKET_INTEGRATION.md](./REGIONAL_MARKET_INTEGRATION.md) for the Primary Market architecture, Country → Region → Industry benchmark hierarchy, and geographic data-layer separation, and [API_INTEGRATION_GUIDE.md](./API_INTEGRATION_GUIDE.md) for full configuration, endpoint documentation, rate limits, and troubleshooting.

## Benchmark library

Every default assumption is sourced. The benchmark library covers:
- Food Delivery — 12 metrics (price elasticity, delivery fee elasticity, CAC payback, churn bands, gross margin, etc.)
- SaaS — 11 metrics (price elasticity, CAC payback, gross margin, fixed cost structure, etc.)

Each entry has: `low` / `mid` / `high` range, `unit`, `source` citation, and `last_updated` date. See `src/data/benchmarks.ts`.

> Macroeconomic data from FRED and World Bank is strictly kept separate from company-level benchmarks and never overwrites them.

## Security

- All API credentials live exclusively in `server/.env` (covered by `.gitignore`).
- No credentials exist in `src/`, `VITE_*` variables, `dist/`, logs, or API responses.
- All third-party calls are proxied through the backend with timeouts, validation, caching, and secret redaction.

## License

Personal portfolio project. All rights reserved.
