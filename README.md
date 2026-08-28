# Strategen

> AI explains. The model calculates.

**Strategen** is an interactive decision intelligence platform that lets businesses simulate common strategic decisions, calibrate them against sourced industry benchmarks, and see the financial trade-offs — with full transparency into which numbers are measured, which are assumed, and which are AI-estimated.

## What it does

1. **Set up your company** — pick an industry (Food Delivery or SaaS) and enter your business fundamentals
2. **Calibrate against benchmarks** — every user-entered value is validated against sourced industry ranges, with citations
3. **Generate a baseline** — the deterministic engine produces your baseline P&L with every number provenance-tagged
4. **Simulate scenarios** — test 4 strategic levers (price change, delivery fee, marketing spend, fixed cost reduction) with three elasticity cases (Conservative / Base / Optimistic)
5. **Compare side-by-side** — scenarios ranked by a confidence-adjusted Recommendation Score across Financial Return, Growth, and Risk
6. **Ask the AI** — but the AI only explains numbers the deterministic engine produced. Every claim is auditable.

## The core principle

> Every financial number displayed was produced by the deterministic simulation engine. The AI layer can only consume structured engine outputs — it cannot generate a financial figure as free text.

This is enforced architecturally, not by convention. Swap the explainer for a real LLM API and the same property holds.

## Stack

- **Frontend:** React 18, TypeScript, Tailwind CSS, Recharts
- **State:** React Context + useReducer, with localStorage persistence
- **Build:** Vite 5
- **PDF export:** jsPDF + html2canvas (client-side, no server)
- **Architecture:** 100% in-browser — no backend needed for the core platform

## Project structure

```
src/
├── types/                 # TypeScript types (single source of truth)
├── data/                  # Sourced benchmark library + industry presets
├── engine/                # Deterministic financial engine (the source of all numbers)
│   ├── baseline.ts        # Baseline model + 4 scenario types + benchmark validation
│   ├── sensitivity.ts     # Tornado analysis via re-simulation
│   ├── scoring.ts         # Confidence-adjusted 3-dimension scoring
│   ├── risks.ts           # Auto-generated risk list
│   └── aiExplainer.ts     # AI layer — only consumes engine outputs
├── state/                 # React Context store with localStorage persistence
├── components/
│   ├── Layout.tsx         # Sidebar nav + header
│   ├── KPI.tsx            # Reusable KPI tiles
│   ├── ProvenanceBadge.tsx# 4-tier provenance + confidence indicator
│   ├── charts/            # Recharts components (revenue/cost, waterfall, comparison, tornado)
│   └── pages/             # 8 main views (Setup, Inputs, Baseline, Scenarios, Compare, Sensitivity, AI, Report)
├── utils/                 # Currency / percent formatters
├── App.tsx                # View router
└── main.tsx               # Entry — wraps in StoreProvider
```

## Run locally

```bash
npm install
npm run dev      # → http://127.0.0.1:5173
npm run build    # production build to dist/
```

## Benchmark library

Every default assumption is sourced. The benchmark library covers:
- Food Delivery — 12 metrics (price elasticity, delivery fee elasticity, CAC payback, churn bands, gross margin, etc.)
- SaaS — 11 metrics (price elasticity, CAC payback, gross margin, fixed cost structure, etc.)

Each entry has: `low` / `mid` / `high` range, `unit`, `source` citation, and `last_updated` date. See `src/data/benchmarks.ts`.

## Scope (what's intentionally not built)

Documented in the PRD as post-launch extensions rather than half-built:
- Monte Carlo / probabilistic simulation
- M&A and market entry scenario types
- Live Excel export, PowerPoint export
- Multi-tier benchmark bootstrapping
- Role-based access control, audit trail
- Additional industry presets (Retail, Healthcare, Logistics)

## License

Personal portfolio project. All rights reserved.
