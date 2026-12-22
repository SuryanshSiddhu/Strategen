# Strategen — Primary Market & Regional Intelligence Integration

## Overview

Strategen connects a company's **Primary Market** end-to-end without compromising its core architectural principle:

> **AI explains. The model calculates.**

Data flow:

```
Company Setup (Country, City/Region, Currency)
  → Canonical Country Identification (ISO-3, Region, Ambiguity Check)
  → Macroeconomic Data (World Bank for Selected Country; FRED strictly labeled U.S.)
  → Regional Benchmark Resolver (Country → Region → Industry Fallback)
  → Deterministic Financial Simulation Engine (records benchmark provenance & currency)
  → Gemini Strategic Analysis (grounded in engine outputs, benchmarks & macro geography)
  → Market & Macro Dashboard + Executive PDF Report
```

## Key Modules

| File | Responsibility |
| --- | --- |
| `src/data/markets.ts` | Canonical country catalog (ISO-3, ISO-2, region, default currency, FRED eligibility), deterministic `resolveCountryFromMarketInput()` with explicit `'exact' \| 'ambiguous' \| 'unknown'` results, and form validation. |
| `src/engine/benchmarkResolver.ts` | Hierarchical resolver enforcing **Country → Region → Industry fallback**, tracking `matchedScope`, `fallbackUsed`, and `fallbackReason`. |
| `src/data/benchmarks.ts` | Preserves all sourced industry benchmarks with honest `scope`, `geographicCoverage`, `observationPeriod`, `currency`, `provenance`, and `confidence` metadata. Exposes `REGIONAL_BENCHMARKS` for future verified country/region overrides. |
| `src/engine/baseline.ts` | Accepts `MarketContextInput`, resolves benchmarks deterministically, records `currency` and `benchmarkContext` on every `SimulationResult`, and keeps currency conversion separate from simulation math. |
| `src/utils/format.ts` | Currency-aware formatting (`INR` Cr/L, `USD`/`EUR`/`GBP` M/K) respecting `company.currency` across KPIs, scenarios, sensitivity, risks, reports, and offline AI explanations. |
| `src/state/Store.tsx` | Automatically migrates legacy saved `Company` profiles (e.g. `"Mumbai, India"` → `country: "India"`, `countryCode: "IND"`, `region: "South Asia"`) and flags ambiguous strings (e.g. `"London"`) for user confirmation without deleting saved inputs. |
| `server/src/http.ts` | Shared timeout wrapper, `parseRetryAfterMs()`, `computeBackoffDelayMs()`, and `fetchJsonWithRetry()` (exponential backoff + jitter, JSON response validation). |
| `server/src/services/worldBankService.ts` | Keyless World Bank v2 country comparison and `/api/macro/worldbank/country-profile` endpoint with `retrievedAt`, geography labels, caching, retries, and null handling (never invents missing values). |
| `server/src/services/fredService.ts` | Explicitly tags all FRED series as `geography: 'United States'`, adds `appliesDirectlyToMarket` & `guidanceNote` based on `?marketCountry=XXX`, retry/backoff, and stale-cache fallback. |
| `server/src/services/geminiService.ts` | Accepts full market, country, region, benchmark scope/fallback, and macro geography context; produces `marketConsiderations`, `shortTermPlan`, and `longTermPlan`; retries transient 503/429 with exponential backoff, jitter, and `Retry-After` handling. |

## Benchmark Selection Hierarchy

1. **Country-specific (`scope: 'country'`)** — matching `industry` + `metric` + `countryCode`.
2. **Documented region (`scope: 'region'`)** — matching `industry` + `metric` + `region`.
3. **Industry fallback (`scope: 'industry'`)** — existing sourced industry benchmark library.

Important integrity rules:
- **Zero fabricated regional benchmarks:** `REGIONAL_BENCHMARKS` ships empty until verified published country- or region-specific studies are added.
- **Honest labeling:** Industry fallback records are never relabeled as India/UK/Singapore-specific. Underlying study geography is documented in `geographicCoverage`.
- **No silent FX conversion:** Entering figures in `INR`, `USD`, `EUR`, or `GBP` preserves those exact numbers in the engine without arbitrary conversion multipliers.

## API Endpoints

| Route | Purpose |
| --- | --- |
| `GET /api/macro/worldbank/catalog` | Supported indicators & 15 countries (ISO-3 codes). |
| `GET /api/macro/worldbank/countries?codes=IND,USA&indicator=...` | Multi-country comparison + historical timeline. |
| `GET /api/macro/worldbank/country-profile?country=IND` | All 5 national macro indicators for a company's selected country. |
| `GET /api/macro/fred/indicators?marketCountry=IND` | U.S. FRED indicators with explicit `appliesDirectlyToMarket` flag and geographic warning note. |
| `POST /api/ai/*` | Gemini analysis proxy accepting company market, benchmark provenance, and separated local vs. global-comparison macro context. |

## Environment Variables

Configure strictly in `server/.env` (local) or Vercel Project Settings (production):

- `GEMINI_API_KEY` — Google Gemini API key (server-side only)
- `ALPHA_VANTAGE_API_KEY` — Alpha Vantage API key (server-side only)
- `FRED_API_KEY` — St. Louis Fed FRED API key (server-side only)
- `GEMINI_MODEL` — Optional (defaults to `gemini-3.5-flash-lite`)
- World Bank API requires **no** API key.

## Testing

```bash
# Run mocked regional intelligence, country mapping, benchmark fallback,
# currency, determinism, retry/backoff, and Gemini payload tests (no paid API calls)
npm run test:regional

# Run full frontend + backend TypeScript and Vite production builds
npm run build:all

# Run live upstream connectivity verification (uses configured keys in server/.env)
npm run verify:apis
```

## Known Limitations

- Country-specific food delivery and SaaS benchmark overrides are intentionally empty until verified regional datasets are added to `REGIONAL_BENCHMARKS`.
- World Bank data is annual and typically lags by 1–2 years; missing years are returned as `null` rather than interpolated.
- FRED data represents United States macroeconomic indicators only and is never treated as local data for non-U.S. companies.
- Supported countries can be expanded by adding ISO-3 entries to `SUPPORTED_COUNTRIES` in `src/data/markets.ts` and `WORLD_BANK_COUNTRIES` in `server/src/services/worldBankService.ts`.
