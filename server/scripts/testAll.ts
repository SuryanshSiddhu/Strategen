import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Import deterministic frontend engine directly to prove math is untouched
import { runBaselineModel, runScenarioSimulation, validateInputsAgainstBenchmarks } from '../../src/engine/baseline.js';
import { runSensitivityAnalysis } from '../../src/engine/sensitivity.js';
import { computeRecommendationScore } from '../../src/engine/scoring.js';
import { generateRisks } from '../../src/engine/risks.js';
import type { BusinessInputs, Scenario } from '../../src/types/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_INPUTS: BusinessInputs = {
  customers: 50000,
  newCustomers: 6000,
  growthRate: 0.04,
  churnRate: 0.07,
  retentionRate: 0.93,
  ordersPerCustomerPerMonth: 2.5,
  revenue: 0,
  averageOrderValue: 450,
  orders: 0,
  price: 450,
  deliveryFee: 40,
  discount: 0,
  competitorPrice: 440,
  marketingSpend: 1200000,
  cac: 200,
  conversionRate: 0.08,
  costPerDelivery: 65,
  variableCostPerOrder: 280,
  fixedOperatingCost: 2000000,
  employeeCost: 1500000,
  infrastructureCost: 500000,
  priceElasticity: -0.9,
  deliveryVolumeThreshold: 20000,
  deliveryDiscountRate: 0.1,
};

const TEST_SCENARIO: Scenario = {
  id: 'scen-test-1',
  name: 'Delivery Fee +15%',
  description: 'Increase delivery fee by 15% under Base elasticity',
  type: 'delivery_fee',
  caseType: 'Base',
  createdAt: '2026-12-18T00:00:00Z',
  variableChanges: [
    {
      variable: 'deliveryFee',
      displayName: 'Delivery Fee',
      baselineValue: 40,
      newValue: 46,
      percentChange: 15,
      provenance: { type: 'UserAssumption', confidence: 'Medium' },
    },
  ],
};

function testDeterministicEngine() {
  console.log('1) Testing deterministic financial engine repeatability...');
  const b1 = runBaselineModel(BASE_INPUTS, 'food_delivery', 'Base');
  const b2 = runBaselineModel(BASE_INPUTS, 'food_delivery', 'Base');
  assert.equal(b1.revenue, b2.revenue);
  assert.equal(b1.operatingProfit, b2.operatingProfit);
  assert.equal(b1.grossMargin, b2.grossMargin);
  assert.equal(b1.operatingMargin, b2.operatingMargin);
  assert.equal(b1.orders, b2.orders);

  const s1 = runScenarioSimulation({
    baseline: BASE_INPUTS,
    industry: 'food_delivery',
    scenarioType: TEST_SCENARIO.type,
    caseType: TEST_SCENARIO.caseType,
    variableChanges: TEST_SCENARIO.variableChanges,
    scenarioId: TEST_SCENARIO.id,
  });
  const s2 = runScenarioSimulation({
    baseline: BASE_INPUTS,
    industry: 'food_delivery',
    scenarioType: TEST_SCENARIO.type,
    caseType: TEST_SCENARIO.caseType,
    variableChanges: TEST_SCENARIO.variableChanges,
    scenarioId: TEST_SCENARIO.id,
  });
  assert.equal(s1.operatingProfit, s2.operatingProfit);
  assert.equal(s1.deltas.profit, s2.deltas.profit);

  const sens1 = runSensitivityAnalysis({
    scenarioInputs: BASE_INPUTS,
    scenarioType: TEST_SCENARIO.type,
    industry: 'food_delivery',
    scenarioId: TEST_SCENARIO.id,
    caseType: TEST_SCENARIO.caseType,
    variableChanges: TEST_SCENARIO.variableChanges,
  });
  const sens2 = runSensitivityAnalysis({
    scenarioInputs: BASE_INPUTS,
    scenarioType: TEST_SCENARIO.type,
    industry: 'food_delivery',
    scenarioId: TEST_SCENARIO.id,
    caseType: TEST_SCENARIO.caseType,
    variableChanges: TEST_SCENARIO.variableChanges,
  });
  assert.equal(sens1.mostImpactful.name, sens2.mostImpactful.name);
  assert.equal(sens1.mostImpactful.impact, sens2.mostImpactful.impact);

  const score1 = computeRecommendationScore(TEST_SCENARIO, s1, b1, { [TEST_SCENARIO.id]: s1 });
  const score2 = computeRecommendationScore(TEST_SCENARIO, s2, b2, { [TEST_SCENARIO.id]: s2 });
  assert.equal(score1.confidenceAdjustedTotal, score2.confidenceAdjustedTotal);
  assert.equal(score1.verdict, score2.verdict);

  const risks = generateRisks(TEST_SCENARIO.id, s1, sens1, score1);
  assert.ok(risks.length >= 1 && risks.length <= 4);

  const validations = validateInputsAgainstBenchmarks(BASE_INPUTS, 'food_delivery');
  assert.ok(validations.length >= 3);

  // Verify price_change scenario applies price + elasticity and produces non-zero deltas
  const priceScenario: Scenario = {
    id: 'scen-price-test',
    name: 'Change Price +10%',
    description: 'Increase price by 10% under Base elasticity',
    type: 'price_change',
    caseType: 'Base',
    createdAt: '2026-12-22T00:00:00Z',
    variableChanges: [
      {
        variable: 'price',
        displayName: 'Price',
        baselineValue: BASE_INPUTS.price,
        newValue: BASE_INPUTS.price * 1.1,
        percentChange: 0.1,
        provenance: { type: 'UserAssumption', confidence: 'Medium' },
      },
    ],
  };
  const priceResult = runScenarioSimulation({
    baseline: BASE_INPUTS,
    industry: 'food_delivery',
    scenarioType: priceScenario.type,
    caseType: priceScenario.caseType,
    variableChanges: priceScenario.variableChanges,
    scenarioId: priceScenario.id,
  });
  assert.ok(Math.abs(priceResult.deltas.orders) > 0, 'price_change should adjust orders via elasticity');
  assert.ok(Math.abs(priceResult.deltas.profit) > 0, 'price_change should produce non-zero profit delta');
  assert.ok(
    Math.abs(priceResult.orders - b1.orders * (1 + BASE_INPUTS.priceElasticity * 0.1)) < 1e-6,
    'price_change orders should match elasticity formula'
  );
  const priceCons = runScenarioSimulation({
    baseline: BASE_INPUTS,
    industry: 'food_delivery',
    scenarioType: priceScenario.type,
    caseType: 'Conservative',
    variableChanges: priceScenario.variableChanges,
    scenarioId: priceScenario.id + '_cons',
  });
  assert.ok(priceCons.orders < priceResult.orders, 'Conservative elasticity should reduce orders more than Base');

  console.log(
    `   PASS — Baseline profit: ${b1.operatingProfit.toFixed(2)}, Scenario Δ profit: ${s1.deltas.profit.toFixed(2)}, Price +10% Δ profit: ${priceResult.deltas.profit.toFixed(2)}, Verdict: ${score1.verdict} (${score1.confidenceAdjustedTotal.toFixed(1)}/100)`
  );
  return { baseline: b1, scenarioResult: s1, sensitivity: sens1, score: score1, risks };
}

async function waitForHealth(baseUrl: string, retries = 25) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server failed to start in time');
}

async function testBackendEndpoints(engineOut: ReturnType<typeof testDeterministicEngine>) {
  console.log('2) Starting compiled backend server for live endpoint tests...');
  const serverDir = path.resolve(__dirname, '..');
  const child = spawn(process.execPath, ['dist/index.js'], {
    cwd: serverDir,
    env: { ...process.env, PORT: '3099' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const baseUrl = 'http://127.0.0.1:3099';

  try {
    const health = (await waitForHealth(baseUrl)) as Record<string, any>;
    assert.equal(health.status, 'ok');
    assert.equal(health.providers.gemini.configured, true);
    assert.equal(health.providers.alphaVantage.configured, true);
    assert.equal(health.providers.fred.configured, true);
    assert.equal(health.providers.worldBank.configured, true);
    // Ensure no secret value appears anywhere in health response
    const healthText = JSON.stringify(health);
    for (const k of ['GEMINI_API_KEY', 'ALPHA_VANTAGE_API_KEY', 'FRED_API_KEY']) {
      const val = process.env[k];
      if (val) assert.ok(!healthText.includes(val), `Secret ${k} leaked in /api/health!`);
    }
    console.log('   PASS — /api/health OK (no secrets exposed)');

    // Alpha Vantage + cache check
    const av1 = await fetch(`${baseUrl}/api/market/daily?symbol=IBM`);
    assert.equal(av1.status, 200);
    const avData1 = (await av1.json()) as any;
    assert.ok(avData1.series.length > 50);
    assert.equal(avData1.meta.cached, false);

    const av2 = await fetch(`${baseUrl}/api/market/daily?symbol=IBM`);
    const avData2 = (await av2.json()) as any;
    assert.equal(avData2.meta.cached, true);
    console.log(
      `   PASS — /api/market/daily?symbol=IBM (${avData1.series.length} pts, return ${avData1.analytics.periodReturnPct}%, 2nd call cached=true)`
    );

    // FRED
    const fredRes = await fetch(`${baseUrl}/api/macro/fred/indicators`);
    assert.equal(fredRes.status, 200);
    const fredData = (await fredRes.json()) as any;
    const loadedCount = fredData.indicators.filter((i: any) => i.latest !== null).length;
    assert.ok(loadedCount >= 6, `Expected >=6 FRED indicators, got ${loadedCount}`);
    console.log(`   PASS — /api/macro/fred/indicators (${loadedCount}/${fredData.indicators.length} loaded)`);

    // World Bank
    const wbRes = await fetch(`${baseUrl}/api/macro/worldbank/countries?codes=IND,USA&indicator=NY.GDP.MKTP.KD.ZG&startYear=2018`);
    assert.equal(wbRes.status, 200);
    const wbData = (await wbRes.json()) as any;
    assert.equal(wbData.dataScope, 'macroeconomic_country_level');
    assert.ok(wbData.countries.length === 2);
    console.log(`   PASS — /api/macro/worldbank/countries (${wbData.countries.map((c: any) => `${c.code}:${c.latest?.value}%`).join(', ')})`);

    // Invalid AI payload validation check
    const badAi = await fetch(`${baseUrl}/api/ai/scenario-interpretation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(badAi.status, 400);
    console.log('   PASS — /api/ai/* rejects invalid payload with 400');

    // Gemini scenario interpretation
    const aiPayload = {
      company: {
        name: 'QuickBite Demo',
        industry: 'food_delivery',
        market: 'Mumbai, India',
        currency: 'INR',
        period: 'December 2026',
      },
      baseline: {
        revenue: Number(engineOut.baseline.revenue.toFixed(2)),
        orders: Number(engineOut.baseline.orders.toFixed(2)),
        customers: Number(engineOut.baseline.customers.toFixed(2)),
        marketingCost: Number(engineOut.baseline.marketingCost.toFixed(2)),
        deliveryCost: Number(engineOut.baseline.deliveryCost.toFixed(2)),
        variableCost: Number(engineOut.baseline.variableCost.toFixed(2)),
        contribution: Number(engineOut.baseline.contribution.toFixed(2)),
        fixedCost: Number(engineOut.baseline.fixedCost.toFixed(2)),
        operatingProfit: Number(engineOut.baseline.operatingProfit.toFixed(2)),
        grossMargin: Number((engineOut.baseline.grossMargin * 100).toFixed(2)),
        operatingMargin: Number((engineOut.baseline.operatingMargin * 100).toFixed(2)),
      },
      scenario: {
        id: TEST_SCENARIO.id,
        name: TEST_SCENARIO.name,
        description: TEST_SCENARIO.description,
        type: TEST_SCENARIO.type,
        caseType: TEST_SCENARIO.caseType,
        variableChanges: TEST_SCENARIO.variableChanges.map((v) => ({
          displayName: v.displayName,
          baselineValue: v.baselineValue,
          newValue: v.newValue,
          percentChange: v.percentChange,
        })),
        result: {
          revenue: Number(engineOut.scenarioResult.revenue.toFixed(2)),
          orders: Number(engineOut.scenarioResult.orders.toFixed(2)),
          customers: Number(engineOut.scenarioResult.customers.toFixed(2)),
          operatingProfit: Number(engineOut.scenarioResult.operatingProfit.toFixed(2)),
          grossMargin: Number((engineOut.scenarioResult.grossMargin * 100).toFixed(2)),
          operatingMargin: Number((engineOut.scenarioResult.operatingMargin * 100).toFixed(2)),
          breakEvenPeriod: engineOut.scenarioResult.breakEvenPeriod,
          deltas: {
            revenue: Number(engineOut.scenarioResult.deltas.revenue.toFixed(2)),
            orders: Number(engineOut.scenarioResult.deltas.orders.toFixed(2)),
            customers: Number(engineOut.scenarioResult.deltas.customers.toFixed(2)),
            profit: Number(engineOut.scenarioResult.deltas.profit.toFixed(2)),
            margin: Number((engineOut.scenarioResult.deltas.margin * 100).toFixed(2)),
          },
        },
        score: {
          verdict: engineOut.score.verdict,
          total: Number(engineOut.score.total.toFixed(1)),
          confidenceAdjustedTotal: Number(engineOut.score.confidenceAdjustedTotal.toFixed(1)),
          confidencePenalty: Number(engineOut.score.confidencePenalty.toFixed(1)),
          financialReturn: Number(engineOut.score.financialReturn.percentage.toFixed(1)),
          growthPotential: Number(engineOut.score.growthPotential.percentage.toFixed(1)),
          riskScore: Number(engineOut.score.riskScore.percentage.toFixed(1)),
        },
      },
    };

    const aiRes = await fetch(`${baseUrl}/api/ai/scenario-interpretation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(aiPayload),
    });
    assert.equal(aiRes.status, 200);
    const aiData = (await aiRes.json()) as any;
    assert.equal(aiData.audit.provider, 'Google Gemini');
    assert.equal(aiData.audit.groundedInEngineOutputs, true);
    assert.ok(aiData.headline.length > 5);
    assert.ok(aiData.recommendations.length >= 1);
    console.log(`   PASS — /api/ai/scenario-interpretation (${aiData.audit.model}): "${aiData.headline}"`);

    const reportRes = await fetch(`${baseUrl}/api/ai/business-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(aiPayload),
    });
    const reportData = (await reportRes.json()) as any;
    if (reportRes.status !== 200) {
      throw new Error(`business-report returned ${reportRes.status}: ${JSON.stringify(reportData)}`);
    }
    assert.ok(Array.isArray(reportData.reportSections) && reportData.reportSections.length >= 1);
    console.log(`   PASS — /api/ai/business-report (${reportData.reportSections.length} sections)`);
  } finally {
    child.kill('SIGTERM');
  }
}

async function main() {
  const engineOut = testDeterministicEngine();
  await testBackendEndpoints(engineOut);
  console.log('\nAll deterministic & live integration tests PASSED.');
}

main().catch((err) => {
  console.error('TEST FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
