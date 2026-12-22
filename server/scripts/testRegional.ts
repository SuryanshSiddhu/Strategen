import assert from 'node:assert/strict';

import {
  SUPPORTED_COUNTRIES,
  formatPrimaryMarket,
  getCountryByCode,
  isUnitedStatesCountry,
  resolveCountryFromMarketInput,
  validatePrimaryMarketInput,
} from '../../src/data/markets.js';
import {
  BENCHMARKS,
  getBenchmarkResolutionContext,
  resolveBenchmarkForMarket,
} from '../../src/data/benchmarks.js';
import { INDUSTRY_PRESETS } from '../../src/data/industries.js';
import {
  runBaselineModel,
  runScenarioSimulation,
  validateInputsAgainstBenchmarks,
} from '../../src/engine/baseline.js';
import { runSensitivityAnalysis } from '../../src/engine/sensitivity.js';
import { computeRecommendationScore } from '../../src/engine/scoring.js';
import { generateRisks } from '../../src/engine/risks.js';
import { generateAIResponse } from '../../src/engine/aiExplainer.js';
import { formatMoney, formatMoneySigned } from '../../src/utils/format.js';
import { buildGeminiPayload } from '../../src/services/api.js';
import {
  computeBackoffDelayMs,
  fetchJsonWithRetry,
  parseRetryAfterMs,
} from '../src/http.js';
import { compareCountries, getCountryMacroProfile } from '../src/services/worldBankService.js';
import { getAllFredIndicators } from '../src/services/fredService.js';
import { sharedCache } from '../src/cache.js';
import { config } from '../src/config.js';
import type { BenchmarkEntry, Company, Scenario } from '../../src/types/index.js';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

async function main() {
  console.log('=== Strategen Regional Market & Intelligence Test Suite ===\n');

  // 1. Primary Market form validation
  await test('1. Primary Market form validation rejects empty name/country and accepts valid inputs', () => {
    const bad = validatePrimaryMarketInput({ companyName: '   ', countryCode: '', city: '' });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.companyName);
    assert.ok(bad.errors.countryCode);

    const unsupported = validatePrimaryMarketInput({ companyName: 'Acme', countryCode: 'ZZZ' });
    assert.equal(unsupported.valid, false);
    assert.ok(unsupported.errors.countryCode);

    const good = validatePrimaryMarketInput({ companyName: 'QuickBite', countryCode: 'IND', city: 'Mumbai' });
    assert.equal(good.valid, true);
    assert.equal(formatPrimaryMarket('Mumbai', 'India'), 'Mumbai, India');
    assert.equal(formatPrimaryMarket('Singapore', 'Singapore'), 'Singapore');
  });

  // 2. Country identification (exact, alias, ambiguous, unknown)
  await test('2. Country identification resolves exact/city strings and flags ambiguity without guessing', () => {
    const ind = resolveCountryFromMarketInput('Mumbai, India');
    assert.equal(ind.status, 'exact');
    assert.equal(ind.country?.code, 'IND');
    assert.equal(ind.city, 'Mumbai');

    const sgp = resolveCountryFromMarketInput('Singapore');
    assert.equal(sgp.status, 'exact');
    assert.equal(sgp.country?.code, 'SGP');

    const nyc = resolveCountryFromMarketInput('New York');
    assert.equal(nyc.status, 'exact');
    assert.equal(nyc.country?.code, 'USA');

    // Ambiguous single city without country MUST NOT silently choose one
    const ambig = resolveCountryFromMarketInput('London');
    assert.equal(ambig.status, 'ambiguous');
    assert.ok(ambig.candidates.length >= 2);
    assert.equal(ambig.country, undefined);

    // Explicit country disambiguates
    const lonUk = resolveCountryFromMarketInput('London, United Kingdom');
    assert.equal(lonUk.status, 'exact');
    assert.equal(lonUk.country?.code, 'GBR');

    const unknown = resolveCountryFromMarketInput('Atlantis');
    assert.equal(unknown.status, 'unknown');
  });

  // 3. Country-to-World-Bank ISO-3 mapping
  await test('3. Country-to-World-Bank ISO-3 mapping covers all supported countries', () => {
    assert.ok(SUPPORTED_COUNTRIES.length >= 10);
    assert.equal(getCountryByCode('IND')?.name, 'India');
    assert.equal(getCountryByCode('US')?.code, 'USA');
    assert.equal(getCountryByCode('GBR')?.region, 'Europe');
    assert.equal(isUnitedStatesCountry('USA'), true);
    assert.equal(isUnitedStatesCountry('IND'), false);
    assert.equal(isUnitedStatesCountry('GBR'), false);
  });

  // 4. Regional benchmark selection hierarchy (Country -> Region -> Industry)
  await test('4. Regional benchmark resolver follows Country -> Region -> Industry strictly (with injected test fixtures)', () => {
    const testRegistry: BenchmarkEntry[] = [
      ...BENCHMARKS,
      {
        id: 'test-eu-churn',
        industry: 'saas',
        metric: 'monthly_churn_rate',
        displayName: 'Monthly Churn Rate (Europe Test)',
        description: 'Documented test fixture for European SaaS region',
        low: 0.025,
        mid: 0.04,
        high: 0.055,
        unit: '',
        source: 'Test Fixture EU SaaS Study',
        lastUpdated: '2025-01',
        scope: 'region',
        region: 'Europe',
        observationPeriod: '2024',
        currency: null,
        provenance: 'BenchmarkDerived',
        confidence: 'Medium',
      },
      {
        id: 'test-ind-churn',
        industry: 'food_delivery',
        metric: 'monthly_churn_rate',
        displayName: 'Monthly Churn Rate (India Test)',
        description: 'Documented test fixture for India food delivery',
        low: 0.06,
        mid: 0.08,
        high: 0.11,
        unit: '',
        source: 'Test Fixture India Food Delivery Report',
        lastUpdated: '2025-01',
        scope: 'country',
        countryCode: 'IND',
        country: 'India',
        region: 'South Asia',
        observationPeriod: '2024',
        currency: null,
        provenance: 'BenchmarkDerived',
        confidence: 'High',
      },
    ];

    // Country match (IND)
    const indMatch = resolveBenchmarkForMarket({
      industry: 'food_delivery',
      metric: 'monthly_churn_rate',
      countryCode: 'IND',
      registry: testRegistry,
    });
    assert.equal(indMatch?.matchedScope, 'country');
    assert.equal(indMatch?.fallbackUsed, false);
    assert.equal(indMatch?.benchmark.mid, 0.08);

    // Region match (GBR -> Europe)
    const euMatch = resolveBenchmarkForMarket({
      industry: 'saas',
      metric: 'monthly_churn_rate',
      countryCode: 'GBR',
      registry: testRegistry,
    });
    assert.equal(euMatch?.matchedScope, 'region');
    assert.equal(euMatch?.fallbackUsed, true);
    assert.equal(euMatch?.benchmark.id, 'test-eu-churn');

    // Industry fallback (USA has no override in testRegistry for monthly_churn_rate)
    const usFallback = resolveBenchmarkForMarket({
      industry: 'saas',
      metric: 'monthly_churn_rate',
      countryCode: 'USA',
      registry: testRegistry,
    });
    assert.equal(usFallback?.matchedScope, 'industry');
    assert.equal(usFallback?.fallbackUsed, true);
    assert.ok(usFallback?.fallbackReason?.includes('United States'));
  });

  // 5. Production benchmark library never fabricates India/UK-specific records
  await test('5. Production benchmark library keeps honest industry fallback status and preserves original records', () => {
    const indCtx = getBenchmarkResolutionContext({
      industry: 'food_delivery',
      countryCode: 'IND',
      companyCurrency: 'INR',
    });
    assert.equal(indCtx.countrySpecificCount, 0);
    assert.ok(indCtx.industryFallbackCount >= 10);
    assert.equal(indCtx.anyFallbackUsed, true);
    assert.ok(indCtx.summaryNote.includes('India'));
  });

  // 6. Currency consistency
  await test('6. Currency formatting respects company currency without mixing symbols or scales', () => {
    assert.ok(formatMoney(15_000_000, 'food_delivery', true, 'INR').startsWith('₹'));
    assert.ok(formatMoney(15_000_000, 'food_delivery', true, 'INR').endsWith('Cr'));
    assert.ok(formatMoney(2_500_000, 'saas', true, 'USD').startsWith('$'));
    assert.ok(formatMoney(2_500_000, 'saas', true, 'USD').endsWith('M'));
    assert.ok(formatMoney(2_500_000, 'saas', true, 'GBP').startsWith('£'));
    assert.ok(formatMoney(2_500_000, 'saas', true, 'EUR').startsWith('€'));
    assert.ok(formatMoneySigned(-150_000, 'saas', 'GBP').startsWith('−£'));
  });

  // 7–9. End-to-end deterministic workflow for all 3 required company profiles
  const profiles: Array<{ company: Company; label: string }> = [
    {
      label: 'QuickBite (Mumbai, India, INR)',
      company: {
        id: 'c-ind',
        name: 'QuickBite',
        industry: 'food_delivery',
        market: 'Mumbai, India',
        country: 'India',
        countryCode: 'IND',
        region: 'South Asia',
        city: 'Mumbai',
        currency: 'INR',
        period: 'December 2026',
        marketResolutionStatus: 'exact',
      },
    },
    {
      label: 'NorthStar Cloud (New York, United States, USD)',
      company: {
        id: 'c-usa',
        name: 'NorthStar Cloud',
        industry: 'saas',
        market: 'New York, United States',
        country: 'United States',
        countryCode: 'USA',
        region: 'North America',
        city: 'New York',
        currency: 'USD',
        period: 'December 2026',
        marketResolutionStatus: 'exact',
      },
    },
    {
      label: 'ThamesFlow SaaS (London, United Kingdom, GBP)',
      company: {
        id: 'c-gbr',
        name: 'ThamesFlow SaaS',
        industry: 'saas',
        market: 'London, United Kingdom',
        country: 'United Kingdom',
        countryCode: 'GBR',
        region: 'Europe',
        city: 'London',
        currency: 'GBP',
        period: 'December 2026',
        marketResolutionStatus: 'exact',
      },
    },
  ];

  for (const { company, label } of profiles) {
    await test(`7. Full deterministic workflow + Gemini payload for ${label}`, () => {
      const inputs = INDUSTRY_PRESETS[company.industry].inputs;
      const marketContext = {
        countryCode: company.countryCode,
        country: company.country,
        region: company.region,
        currency: company.currency,
      };
      const b1 = runBaselineModel(inputs, company.industry, 'Base', marketContext);
      const b2 = runBaselineModel(inputs, company.industry, 'Base', marketContext);

      // Determinism
      assert.equal(b1.operatingProfit, b2.operatingProfit);
      assert.equal(b1.revenue, b2.revenue);
      assert.equal(b1.currency, company.currency);
      assert.equal(b1.benchmarkContext?.countryCode, company.countryCode);
      assert.ok((b1.benchmarkContext?.usedBenchmarks.length ?? 0) > 0);

      // Validation tags fallback
      const validations = validateInputsAgainstBenchmarks(inputs, company.industry, marketContext);
      assert.ok(validations.length >= 3);
      assert.equal(validations[0].fallbackUsed, true);

      // Scenario: price_change +10%
      const scenario: Scenario = {
        id: `sc-${company.id}`,
        name: 'Change Price +10%',
        description: 'Increase price by 10%',
        type: 'price_change',
        caseType: 'Base',
        createdAt: '2026-12-22T00:00:00Z',
        variableChanges: [
          {
            variable: 'price',
            displayName: 'Price',
            baselineValue: inputs.price,
            newValue: inputs.price * 1.1,
            percentChange: 0.1,
            provenance: { type: 'UserAssumption', confidence: 'Medium' },
          },
        ],
      };
      const r = runScenarioSimulation({
        baseline: inputs,
        industry: company.industry,
        scenarioType: scenario.type,
        caseType: scenario.caseType,
        variableChanges: scenario.variableChanges,
        scenarioId: scenario.id,
        marketContext,
      });
      assert.ok(Math.abs(r.deltas.profit) > 0);
      assert.ok(Math.abs(r.deltas.orders) > 0);

      const sens = runSensitivityAnalysis({
        scenarioInputs: inputs,
        scenarioType: scenario.type,
        industry: company.industry,
        scenarioId: scenario.id,
        caseType: scenario.caseType,
        variableChanges: scenario.variableChanges,
        marketContext,
      });
      const score = computeRecommendationScore(scenario, r, b1, { [scenario.id]: r });
      const risks = generateRisks(scenario.id, r, sens, score, {
        currency: company.currency,
        industry: company.industry,
      });
      // Ensure risk descriptions use the company's actual currency symbol (not hardcoded ₹ for GBP/USD!)
      if (company.currency === 'GBP') {
        assert.ok(risks.every((rk) => !rk.description.includes('₹')));
      }
      if (company.currency === 'USD') {
        assert.ok(risks.every((rk) => !rk.description.includes('₹')));
      }

      const ai = generateAIResponse(
        {
          scenario,
          baselineInputs: inputs,
          industry: company.industry,
          currency: company.currency,
          marketContext,
          baseline: b1,
          scenarioResult: r,
          sensitivity: sens,
          score,
          risks,
          caseType: 'Base',
        },
        'what_drives_result'
      );
      if (company.currency === 'GBP') {
        assert.ok(ai.observation.includes('£'), `Expected £ in GBP observation, got: ${ai.observation}`);
      }

      const benchCtx = getBenchmarkResolutionContext({
        industry: company.industry,
        countryCode: company.countryCode,
        country: company.country,
        region: company.region,
        companyCurrency: company.currency,
      });
      const payload = buildGeminiPayload({
        company,
        baseline: b1,
        scenario,
        scenarioResult: r,
        score,
        sensitivity: sens,
        risks,
        benchmarkContext: benchCtx,
        macroIndicators: [
          {
            label: 'GDP Growth (Annual %)',
            value: 6.5,
            unit: '%',
            date: '2024',
            source: 'World Bank Open Data API v2',
            geography: `${company.country} (National Macro)`,
          },
        ],
      }) as Record<string, any>;
      assert.equal(payload.company.countryCode, company.countryCode);
      assert.equal(payload.company.currency, company.currency);
      assert.equal(payload.benchmarks.anyFallbackUsed, true);
      assert.equal(payload.macroContext.primaryCountry, company.country);
      assert.equal(payload.macroContext.indicators[0].geography, `${company.country} (National Macro)`);
    });
  }

  // 8. Mocked API tests: Retry-After, backoff, World Bank, and FRED geography gating
  const origFetch = globalThis.fetch;
  const origFredKey = config.fredApiKey;

  try {
    await test('8. HTTP retry helper parses Retry-After, applies backoff, and recovers from transient 503', async () => {
      assert.equal(parseRetryAfterMs('2'), 2000);
      assert.ok(computeBackoffDelayMs(0, 100, 1000) >= 50);

      let calls = 0;
      globalThis.fetch = (async () => {
        calls++;
        if (calls === 1) {
          return new Response('Service Unavailable', {
            status: 503,
            headers: { 'retry-after': '0' },
          });
        }
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }) as typeof fetch;

      const res = await fetchJsonWithRetry<{ ok: boolean }>('https://example.test/data', {
        provider: 'MockProvider',
        maxRetries: 2,
        baseDelayMs: 20,
      });
      assert.equal(res.data.ok, true);
      assert.equal(res.attempts, 2);
      assert.equal(calls, 2);
    });

    await test('9. World Bank compareCountries & getCountryMacroProfile work with mocked v2 responses and preserve provenance', async () => {
      sharedCache.clear();
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes('/country/IND/indicator/NY.GDP.MKTP.KD.ZG')) {
          return new Response(
            JSON.stringify([
              { page: 1 },
              [
                {
                  indicator: { id: 'NY.GDP.MKTP.KD.ZG', value: 'GDP growth' },
                  country: { id: 'IN', value: 'India' },
                  countryiso3code: 'IND',
                  date: '2024',
                  value: 6.8,
                },
                {
                  indicator: { id: 'NY.GDP.MKTP.KD.ZG', value: 'GDP growth' },
                  country: { id: 'IN', value: 'India' },
                  countryiso3code: 'IND',
                  date: '2023',
                  value: 7.2,
                },
              ],
            ]),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify([{ page: 1 }, []]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }) as typeof fetch;

      const comp = await compareCountries({ codes: 'IND', indicator: 'NY.GDP.MKTP.KD.ZG', startYear: 2020, endYear: 2025 });
      assert.equal(comp.dataScope, 'macroeconomic_country_level');
      assert.ok(comp.retrievedAt);
      assert.equal(comp.countries[0].latest?.year, '2024');
      assert.equal(comp.countries[0].latest?.value, 6.8);

      const profile = await getCountryMacroProfile({ country: 'IND', startYear: 2020, endYear: 2025 });
      assert.equal(profile.countryCode, 'IND');
      assert.equal(profile.country, 'India');
      assert.ok(profile.indicators.length === 5);
      // Missing indicators stay null — never invented
      const gdpCap = profile.indicators.find((i: any) => i.meta.code === 'NY.GDP.PCAP.CD');
      assert.equal(gdpCap?.latest, null);
    });

    await test('10. FRED geography selection explicitly distinguishes USA vs non-USA markets', async () => {
      sharedCache.clear();
      config.fredApiKey = 'mock-test-key-redacted';
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            observations: [
              { date: '2025-11-01', value: '4.5' },
              { date: '2025-10-01', value: '4.7' },
              { date: '2025-09-01', value: '.' },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )) as typeof fetch;

      const forIndia = await getAllFredIndicators({ marketCountry: 'IND' });
      assert.equal(forIndia.geography, 'United States');
      assert.equal(forIndia.appliesDirectlyToMarket, false);
      assert.ok(forIndia.guidanceNote.includes('IND'));
      assert.equal(forIndia.indicators[0].geography, 'United States');
      assert.equal(forIndia.indicators[0].latest?.value, 4.5);

      const forUsa = await getAllFredIndicators({ marketCountry: 'USA' });
      assert.equal(forUsa.appliesDirectlyToMarket, true);
    });
  } finally {
    globalThis.fetch = origFetch;
    config.fredApiKey = origFredKey;
  }

  console.log(`\nAll ${passed} regional market & intelligence tests PASSED.`);
}

main().catch((err) => {
  console.error('REGIONAL TEST FAILED:', err);
  process.exit(1);
});
