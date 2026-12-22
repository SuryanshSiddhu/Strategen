// ─── Deterministic Financial Engine ────────────────────────────────────────────
// The single source of truth for every number the UI displays. The AI layer
// can only call these functions and read structured outputs — it can never
// generate a financial figure as free text. This is the architectural
// enforcement of the platform's "AI explains, model calculates" principle.

import {
  BusinessInputs,
  Industry,
  CaseType,
  Currency,
  BenchmarkEntry,
  BenchmarkResolutionContext,
  BenchmarkValidation,
  SimulationResult,
  TaggedValue,
  Provenance,
  Confidence,
  VariableChange,
  ScenarioType,
} from '../types';
import {
  getBenchmarkResolutionContext,
  getBenchmarkValue,
  getCaseElasticity,
  getCaseDeliveryElasticity,
  getCaseChurn,
  getCaseDiminishingReturns,
  getCaseDeliveryDiscountRate,
  getCaseDeliveryThreshold,
} from '../data/benchmarks';
import { getResolvedBenchmarkValue } from './benchmarkResolver';

export interface MarketContextInput {
  countryCode?: string | null;
  country?: string | null;
  region?: string | null;
  currency?: Currency;
  registry?: BenchmarkEntry[];
}

function buildEngineBenchmarkSummary(
  ctx: BenchmarkResolutionContext,
  metricsUsed: string[]
): NonNullable<SimulationResult['benchmarkContext']> {
  const usedBenchmarks = metricsUsed
    .map((m) => ctx.records[m])
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({
      metric: r.metric,
      benchmarkId: r.benchmark.id,
      matchedScope: r.matchedScope,
      fallbackUsed: r.fallbackUsed,
      source: r.benchmark.source,
      observationPeriod: r.benchmark.observationPeriod || r.benchmark.lastUpdated,
      geographicCoverage: r.benchmark.geographicCoverage,
    }));

  return {
    countryCode: ctx.countryCode,
    country: ctx.country,
    region: ctx.region,
    countrySpecificCount: ctx.countrySpecificCount,
    regionSpecificCount: ctx.regionSpecificCount,
    industryFallbackCount: ctx.industryFallbackCount,
    anyFallbackUsed: ctx.anyFallbackUsed,
    usedBenchmarks,
  };
}

function scopeLabel(record: { matchedScope: string; fallbackUsed: boolean; fallbackReason: string | null }): string {
  if (record.matchedScope === 'country') return 'Country-specific';
  if (record.matchedScope === 'region') return 'Regional fallback';
  return record.fallbackUsed ? 'Industry fallback' : 'Industry benchmark';
}

// ─── Provenance Builder ───────────────────────────────────────────────────────

export function measured(value: number, note?: string): TaggedValue {
  return {
    value,
    provenance: { type: 'Measured' as Provenance, confidence: 'High' as Confidence, note },
  };
}

export function userAssumption(value: number, note?: string, confidence: Confidence = 'Medium'): TaggedValue {
  return {
    value,
    provenance: { type: 'UserAssumption' as Provenance, confidence, note },
  };
}

export function benchmarkDerived(
  value: number,
  source: string,
  confidence: Confidence = 'Medium',
  note?: string
): TaggedValue {
  return {
    value,
    provenance: { type: 'BenchmarkDerived' as Provenance, confidence, source, note },
  };
}

export function aiEstimated(value: number, note: string, confidence: Confidence = 'Low'): TaggedValue {
  return {
    value,
    provenance: { type: 'AIEstimated' as Provenance, confidence, note },
  };
}

// ─── Baseline Model ──────────────────────────────────────────────────────────
// Section 9 of the PRD. Pure deterministic functions.

export function runBaselineModel(
  inputs: BusinessInputs,
  industry: Industry,
  caseType: CaseType = 'Base',
  marketContext?: MarketContextInput
): SimulationResult {
  const tagged: Record<string, TaggedValue> = {};
  const benchCtx = getBenchmarkResolutionContext({
    industry,
    countryCode: marketContext?.countryCode,
    country: marketContext?.country,
    region: marketContext?.region,
    companyCurrency: marketContext?.currency,
    registry: marketContext?.registry,
  });
  const metricsUsed = new Set<string>();
  const resolvedCurrency: Currency = marketContext?.currency ?? (industry === 'saas' ? 'USD' : 'INR');

  // Step 1: Churn (case-adjusted from benchmark if user-entered value is consistent)
  const benchmarkChurn = getCaseChurn(industry, caseType);
  // Use user-entered churn unless we have a reason not to (placeholder: always respect user)
  const churnRate = inputs.churnRate;
  tagged['churnRate'] = userAssumption(churnRate, 'From user-provided business inputs', 'High');

  // Step 2: Customers
  const newCustomers = Math.max(0, inputs.newCustomers);
  const customers = inputs.customers;
  const retainedCustomers = customers * (1 - churnRate);
  tagged['customers'] = userAssumption(customers, 'Total active customers from user input', 'High');
  tagged['newCustomers'] = userAssumption(newCustomers, 'New customers acquired this period', 'High');
  tagged['retainedCustomers'] = measured(retainedCustomers, 'Computed: customers × (1 − churn)');

  // Step 3: Orders
  const ordersPerCustomer = inputs.ordersPerCustomerPerMonth;
  const orders = retainedCustomers * ordersPerCustomer + newCustomers * (ordersPerCustomer * 0.5);
  tagged['ordersPerCustomer'] = userAssumption(
    ordersPerCustomer,
    'User-provided order frequency',
    'High'
  );
  tagged['orders'] = measured(orders, 'Computed: retained × orders/customer + new × (orders/customer × 0.5)');

  // Step 4: Price Elasticity (case-adjusted reference from regional benchmark resolver)
  const priceElasticityRecord = benchCtx.records['price_elasticity'];
  if (priceElasticityRecord) metricsUsed.add('price_elasticity');
  const priceElasticity = inputs.priceElasticity;
  const peLow = priceElasticityRecord
    ? getResolvedBenchmarkValue(priceElasticityRecord, 'Conservative')
    : getBenchmarkValue(industry, 'price_elasticity', 'Conservative');
  const peHigh = priceElasticityRecord
    ? getResolvedBenchmarkValue(priceElasticityRecord, 'Optimistic')
    : getBenchmarkValue(industry, 'price_elasticity', 'Optimistic');
  tagged['priceElasticity'] = userAssumption(
    priceElasticity,
    `User-provided; ${priceElasticityRecord ? scopeLabel(priceElasticityRecord) : 'benchmark'} for ${industry} is ${peLow} to ${peHigh}`,
    'Medium'
  );

  // Step 5: Revenue
  const aov = inputs.averageOrderValue;
  const deliveryFee = inputs.deliveryFee;
  const revenue = orders * aov + orders * deliveryFee;
  tagged['averageOrderValue'] = userAssumption(aov, 'User-provided AOV', 'High');
  tagged['deliveryFee'] = userAssumption(deliveryFee, 'User-provided delivery fee', 'High');
  tagged['revenue'] = measured(
    revenue,
    'Computed: orders × AOV + orders × delivery fee'
  );

  // Step 6: Marketing Cost (with diminishing returns)
  const dimRecord = benchCtx.records['cac_diminishing_return_rate'];
  if (dimRecord) metricsUsed.add('cac_diminishing_return_rate');
  const diminishingRate = dimRecord
    ? getResolvedBenchmarkValue(dimRecord, 'Base')
    : getCaseDiminishingReturns(industry);
  const baseNewCustomers = inputs.newCustomers;
  const baseMarketing = inputs.marketingSpend;
  const baseCAC = baseMarketing / Math.max(1, baseNewCustomers);

  // For baseline, marketing cost is just the spend (no change)
  const marketingCost = baseMarketing;
  tagged['marketingSpend'] = userAssumption(baseMarketing, 'User-provided marketing spend', 'High');
  tagged['cac'] = measured(baseCAC, 'Computed: marketing spend ÷ new customers');
  tagged['diminishingReturnsRate'] = benchmarkDerived(
    diminishingRate,
    dimRecord ? `${dimRecord.benchmark.source} [${scopeLabel(dimRecord)}]` : `Industry benchmark for ${industry}`,
    dimRecord?.benchmark.confidence ?? 'Medium',
    dimRecord?.fallbackReason || 'Per-unit new-customer response falls at this rate as spend scales'
  );

  // Step 7: Delivery Cost (with step-discount)
  const threshRecord = benchCtx.records['delivery_volume_threshold'];
  const discRecord = benchCtx.records['delivery_discount_rate'];
  if (threshRecord) metricsUsed.add('delivery_volume_threshold');
  if (discRecord) metricsUsed.add('delivery_discount_rate');
  const deliveryThreshold = threshRecord
    ? getResolvedBenchmarkValue(threshRecord, 'Base')
    : getCaseDeliveryThreshold(industry);
  const deliveryDiscountRate = discRecord
    ? getResolvedBenchmarkValue(discRecord, 'Base')
    : getCaseDeliveryDiscountRate(industry);
  const baseCostPerDelivery = inputs.costPerDelivery;
  const costPerDelivery = orders > deliveryThreshold && deliveryThreshold > 0
    ? baseCostPerDelivery * (1 - deliveryDiscountRate)
    : baseCostPerDelivery;
  const deliveryCost = orders * costPerDelivery;
  tagged['costPerDelivery'] = userAssumption(baseCostPerDelivery, 'User-provided cost per delivery', 'High');
  tagged['deliveryCost'] = measured(
    deliveryCost,
    orders > deliveryThreshold
      ? `Computed: orders × cost × (1 − ${(deliveryDiscountRate * 100).toFixed(0)}% volume discount)`
      : 'Computed: orders × cost per delivery'
  );
  tagged['deliveryVolumeThreshold'] = benchmarkDerived(
    deliveryThreshold,
    threshRecord ? `${threshRecord.benchmark.source} [${scopeLabel(threshRecord)}]` : `Industry benchmark for ${industry}`,
    threshRecord?.benchmark.confidence ?? 'Medium',
    threshRecord?.fallbackReason || 'Volume at which economies-of-scale discount activates'
  );

  // Step 8: Variable Cost
  const variableCost = orders * inputs.variableCostPerOrder;
  tagged['variableCostPerOrder'] = userAssumption(
    inputs.variableCostPerOrder,
    'User-provided variable cost per order',
    'High'
  );
  tagged['variableCost'] = measured(variableCost, 'Computed: orders × variable cost per order');

  // Step 9: Fixed Cost
  const fixedCost = inputs.fixedOperatingCost + inputs.employeeCost + inputs.infrastructureCost;
  tagged['fixedOperatingCost'] = userAssumption(inputs.fixedOperatingCost, 'User-provided fixed operating cost', 'High');
  tagged['employeeCost'] = userAssumption(inputs.employeeCost, 'User-provided employee cost', 'High');
  tagged['infrastructureCost'] = userAssumption(inputs.infrastructureCost, 'User-provided infrastructure cost', 'High');
  tagged['fixedCost'] = measured(fixedCost, 'Computed: fixed operating + employee + infrastructure');

  // Step 10: Contribution & Operating Profit
  const totalCost = deliveryCost + variableCost;
  const contribution = revenue - totalCost;
  const operatingProfit = contribution - marketingCost - fixedCost;
  const grossMargin = revenue > 0 ? (contribution / revenue) : 0;
  const operatingMargin = revenue > 0 ? (operatingProfit / revenue) : 0;

  tagged['contribution'] = measured(contribution, 'Computed: revenue − delivery − variable costs');
  tagged['operatingProfit'] = measured(operatingProfit, 'Computed: contribution − marketing − fixed costs');
  tagged['grossMargin'] = measured(grossMargin, 'Computed: contribution ÷ revenue');
  tagged['operatingMargin'] = measured(operatingMargin, 'Computed: operating profit ÷ revenue');

  // Step 11: Break-even (months to recover scenario delta)
  const breakEvenPeriod = 0; // baseline has no delta to recover

  return {
    scenarioId: 'baseline',
    caseType,
    revenue,
    orders,
    customers: retainedCustomers + newCustomers,
    newCustomers,
    marketingCost,
    deliveryCost,
    variableCost,
    contribution,
    fixedCost,
    operatingProfit,
    grossMargin,
    operatingMargin,
    taggedValues: tagged,
    deltas: { revenue: 0, orders: 0, customers: 0, profit: 0, margin: 0 },
    breakEvenPeriod,
    currency: resolvedCurrency,
    benchmarkContext: buildEngineBenchmarkSummary(benchCtx, Array.from(metricsUsed)),
  };
}

// ─── Scenario Simulation ─────────────────────────────────────────────────────
// Section 10. Deterministic propagation of variable changes.

export interface SimulationInputs {
  baseline: BusinessInputs;
  industry: Industry;
  scenarioType: ScenarioType;
  caseType: CaseType;
  variableChanges: VariableChange[];
  scenarioId: string;
  marketContext?: MarketContextInput;
}

export function runScenarioSimulation({
  baseline,
  industry,
  scenarioType,
  caseType,
  variableChanges,
  scenarioId,
  marketContext,
}: SimulationInputs): SimulationResult {
  const benchCtx = getBenchmarkResolutionContext({
    industry,
    countryCode: marketContext?.countryCode,
    country: marketContext?.country,
    region: marketContext?.region,
    companyCurrency: marketContext?.currency,
    registry: marketContext?.registry,
  });
  const extraMetricsUsed = new Set<string>();

  // Start with baseline values, then apply changes
  let workingInputs: BusinessInputs = JSON.parse(JSON.stringify(baseline));
  const provenanceOverrides: Record<string, TaggedValue> = {};

  for (const change of variableChanges) {
    if (change.variable in workingInputs) {
      (workingInputs as any)[change.variable] = change.newValue;
      provenanceOverrides[change.variable] = {
        value: change.newValue,
        provenance: {
          type: change.provenance.type,
          confidence: change.provenance.confidence,
          source: change.provenance.source,
          note: `Scenario change: ${change.displayName} from ${change.baselineValue} to ${change.newValue}`,
        },
      };
    }
  }

  // Run baseline model
  const result = runBaselineModel(workingInputs, industry, caseType, marketContext);
  result.scenarioId = scenarioId;

  // ─── Apply scenario-specific transformations ────────────────────────────
  switch (scenarioType) {
    case 'price_change': {
      const oldPrice = baseline.price;
      const newPrice = workingInputs.price;
      if (oldPrice > 0 && newPrice !== oldPrice) {
        const peRecord = benchCtx.records['price_elasticity'];
        if (peRecord) extraMetricsUsed.add('price_elasticity');
        const threshRecord = benchCtx.records['delivery_volume_threshold'];
        const discRecord = benchCtx.records['delivery_discount_rate'];
        if (threshRecord) extraMetricsUsed.add('delivery_volume_threshold');
        if (discRecord) extraMetricsUsed.add('delivery_discount_rate');

        const elasticity =
          caseType === 'Base'
            ? workingInputs.priceElasticity
            : peRecord
            ? getResolvedBenchmarkValue(peRecord, caseType)
            : getCaseElasticity(industry, caseType);
        const percentChange = (newPrice - oldPrice) / oldPrice;
        const ordersMultiplier = Math.max(0, 1 + elasticity * percentChange);
        const newAov = workingInputs.averageOrderValue * (newPrice / oldPrice);
        const deliveryThreshold = threshRecord
          ? getResolvedBenchmarkValue(threshRecord, 'Base')
          : getCaseDeliveryThreshold(industry);
        const deliveryDiscountRate = discRecord
          ? getResolvedBenchmarkValue(discRecord, 'Base')
          : getCaseDeliveryDiscountRate(industry);

        result.orders *= ordersMultiplier;
        result.revenue = result.orders * newAov + result.orders * workingInputs.deliveryFee;
        const effectiveCostPerDelivery =
          result.orders > deliveryThreshold && deliveryThreshold > 0
            ? workingInputs.costPerDelivery * (1 - deliveryDiscountRate)
            : workingInputs.costPerDelivery;
        result.deliveryCost = result.orders * effectiveCostPerDelivery;
        result.variableCost = result.orders * workingInputs.variableCostPerOrder;
        result.contribution = result.revenue - result.deliveryCost - result.variableCost;
        result.operatingProfit = result.contribution - result.marketingCost - result.fixedCost;
        result.grossMargin = result.revenue > 0 ? result.contribution / result.revenue : 0;
        result.operatingMargin = result.revenue > 0 ? result.operatingProfit / result.revenue : 0;

        result.taggedValues['orders'] = measured(
          result.orders,
          `Adjusted by price elasticity (${elasticity.toFixed(2)}): orders × (1 + ${elasticity.toFixed(2)} × ${(percentChange * 100).toFixed(1)}%)`
        );
        result.taggedValues['averageOrderValue'] = measured(
          newAov,
          `Scaled by price change (${(percentChange * 100).toFixed(1)}%): AOV × (${newPrice} ÷ ${oldPrice})`
        );
        result.taggedValues['priceElasticity'] =
          caseType === 'Base'
            ? userAssumption(
                elasticity,
                `User-provided; ${peRecord ? scopeLabel(peRecord) : 'benchmark'} for ${industry} is ${getBenchmarkValue(industry, 'price_elasticity', 'Conservative')} to ${getBenchmarkValue(industry, 'price_elasticity', 'Optimistic')}`,
                'Medium'
              )
            : benchmarkDerived(
                elasticity,
                peRecord ? `${peRecord.benchmark.source} [${scopeLabel(peRecord)}]` : `Industry benchmark for ${industry} (${caseType} case)`,
                peRecord?.benchmark.confidence ?? 'Medium',
                peRecord?.fallbackReason || 'Per-1% price change → % change in orders'
              );
        result.taggedValues['deliveryCost'] = measured(
          result.deliveryCost,
          result.orders > deliveryThreshold && deliveryThreshold > 0
            ? `Computed: orders × cost × (1 − ${(deliveryDiscountRate * 100).toFixed(0)}% volume discount)`
            : 'Computed: orders × cost per delivery'
        );
      }
      break;
    }
    case 'delivery_fee': {
      // Delivery fee elasticity response
      const dfRecord = benchCtx.records['delivery_fee_elasticity'];
      if (dfRecord) extraMetricsUsed.add('delivery_fee_elasticity');
      const elasticity = dfRecord
        ? getResolvedBenchmarkValue(dfRecord, caseType)
        : getCaseDeliveryElasticity(industry, caseType);
      const oldFee = baseline.deliveryFee;
      const newFee = workingInputs.deliveryFee;
      if (oldFee > 0) {
        const percentChange = (newFee - oldFee) / oldFee;
        const ordersMultiplier = 1 + elasticity * percentChange;
        result.orders *= ordersMultiplier;
        result.revenue = result.orders * workingInputs.averageOrderValue + result.orders * newFee;
        result.deliveryCost = result.orders * workingInputs.costPerDelivery;
        result.variableCost = result.orders * workingInputs.variableCostPerOrder;
        result.contribution = result.revenue - result.deliveryCost - result.variableCost;
        result.operatingProfit = result.contribution - result.marketingCost - result.fixedCost;
        result.grossMargin = result.revenue > 0 ? result.contribution / result.revenue : 0;
        result.operatingMargin = result.revenue > 0 ? result.operatingProfit / result.revenue : 0;
        result.taggedValues['orders'] = measured(
          result.orders,
          `Adjusted by delivery fee elasticity (${elasticity.toFixed(2)}): orders × (1 + ${elasticity.toFixed(2)} × ${(percentChange * 100).toFixed(1)}%)`
        );
        result.taggedValues['deliveryFeeElasticity'] = benchmarkDerived(
          elasticity,
          dfRecord ? `${dfRecord.benchmark.source} [${scopeLabel(dfRecord)}]` : `Industry benchmark for ${industry}`,
          dfRecord?.benchmark.confidence ?? 'Medium',
          dfRecord?.fallbackReason || 'Per-1% delivery-fee change → % change in orders'
        );
      }
      break;
    }
    case 'marketing_spend': {
      // Diminishing returns: new customers scale with diminishing rate
      const dimRecord = benchCtx.records['cac_diminishing_return_rate'];
      if (dimRecord) extraMetricsUsed.add('cac_diminishing_return_rate');
      const diminishingRate = dimRecord
        ? getResolvedBenchmarkValue(dimRecord, 'Base')
        : getCaseDiminishingReturns(industry);
      const newMarketingSpend = workingInputs.marketingSpend;
      const oldMarketingSpend = baseline.marketingSpend;
      if (oldMarketingSpend > 0) {
        const spendRatio = newMarketingSpend / oldMarketingSpend;
        const newCustomers = baseline.newCustomers * (1 + (spendRatio - 1) * diminishingRate);
        result.newCustomers = newCustomers;
        result.customers = baseline.customers * (1 - baseline.churnRate) + newCustomers;
        result.orders = (baseline.customers * (1 - baseline.churnRate) + newCustomers) * baseline.ordersPerCustomerPerMonth;
        result.revenue = result.orders * workingInputs.averageOrderValue + result.orders * workingInputs.deliveryFee;
        result.marketingCost = newMarketingSpend;
        result.deliveryCost = result.orders * workingInputs.costPerDelivery;
        result.variableCost = result.orders * workingInputs.variableCostPerOrder;
        result.contribution = result.revenue - result.deliveryCost - result.variableCost;
        result.operatingProfit = result.contribution - result.marketingCost - result.fixedCost;
        result.grossMargin = result.revenue > 0 ? result.contribution / result.revenue : 0;
        result.operatingMargin = result.revenue > 0 ? result.operatingProfit / result.revenue : 0;
        result.taggedValues['newCustomers'] = measured(
          newCustomers,
          `Adjusted by diminishing returns (${(diminishingRate * 100).toFixed(0)}%): base × (1 + (spend ratio − 1) × ${diminishingRate.toFixed(2)})`
        );
        result.taggedValues['diminishingReturnsRate'] = benchmarkDerived(
          diminishingRate,
          dimRecord ? `${dimRecord.benchmark.source} [${scopeLabel(dimRecord)}]` : `Industry benchmark for ${industry}`,
          dimRecord?.benchmark.confidence ?? 'Medium',
          dimRecord?.fallbackReason || 'Per-1% marketing spend change → % change in new customers (after diminishing returns)'
        );
      }
      break;
    }
    case 'fixed_cost': {
      // Apply % cut to fixed costs
      result.fixedCost = workingInputs.fixedOperatingCost + workingInputs.employeeCost + workingInputs.infrastructureCost;
      result.operatingProfit = result.contribution - result.marketingCost - result.fixedCost;
      result.operatingMargin = result.revenue > 0 ? result.operatingProfit / result.revenue : 0;
      result.taggedValues['fixedCost'] = measured(
        result.fixedCost,
        'Reduced from baseline by user-specified %'
      );
      break;
    }
  }

  // Merge benchmark usage metadata
  const existingMetrics = (result.benchmarkContext?.usedBenchmarks || []).map((b) => b.metric);
  result.benchmarkContext = buildEngineBenchmarkSummary(
    benchCtx,
    Array.from(new Set([...existingMetrics, ...extraMetricsUsed]))
  );

  // ─── Compute deltas vs true baseline ─────────────────────────────────────
  const trueBaseline = runBaselineModel(baseline, industry, caseType, marketContext);
  result.deltas = {
    revenue: result.revenue - trueBaseline.revenue,
    orders: result.orders - trueBaseline.orders,
    customers: result.customers - trueBaseline.customers,
    profit: result.operatingProfit - trueBaseline.operatingProfit,
    margin: result.operatingMargin - trueBaseline.operatingMargin,
  };

  // Break-even period: months to recover negative profit delta via fixed cost savings
  if (scenarioType === 'fixed_cost' && result.deltas.profit > 0) {
    result.breakEvenPeriod = 0; // immediate
  } else if (result.deltas.profit < 0 && result.operatingProfit > 0) {
    // Months of cumulative profit to recover the lost profit
    result.breakEvenPeriod = Math.ceil(Math.abs(result.deltas.profit) / Math.max(1, result.operatingProfit));
  } else if (result.operatingProfit < 0) {
    result.breakEvenPeriod = -1; // never
  } else {
    result.breakEvenPeriod = 1; // 1 month for small changes
  }

  return result;
}

// ─── Validation: user inputs against benchmark ranges ─────────────────────────

export function validateInputsAgainstBenchmarks(
  inputs: BusinessInputs,
  industry: Industry,
  marketContext?: MarketContextInput
): BenchmarkValidation[] {
  const validations: BenchmarkValidation[] = [];
  const benchCtx = getBenchmarkResolutionContext({
    industry,
    countryCode: marketContext?.countryCode,
    country: marketContext?.country,
    region: marketContext?.region,
    companyCurrency: marketContext?.currency,
    registry: marketContext?.registry,
  });
  const checks: { key: keyof BusinessInputs; metric: string }[] = [
    { key: 'churnRate', metric: 'monthly_churn_rate' },
    { key: 'growthRate', metric: 'monthly_growth_rate' },
    { key: 'priceElasticity', metric: 'price_elasticity' },
    { key: 'cac', metric: 'cac_payback_months' },
  ];

  for (const { key, metric } of checks) {
    const resolved = benchCtx.records[metric];
    if (!resolved) continue;
    const benchmark = resolved.benchmark;
    const value = inputs[key] as number;
    const inRange = value >= benchmark.low && value <= benchmark.high;
    const deviation = benchmark.mid !== 0 ? ((value - benchmark.mid) / Math.abs(benchmark.mid)) * 100 : 0;
    let severity: 'ok' | 'warning' | 'critical' = 'ok';
    if (!inRange) {
      const absDev = Math.abs(deviation);
      severity = absDev > 50 ? 'critical' : 'warning';
    }
    validations.push({
      metric,
      value,
      benchmark,
      isInRange: inRange,
      deviation,
      severity,
      matchedScope: resolved.matchedScope,
      fallbackUsed: resolved.fallbackUsed,
      fallbackReason: resolved.fallbackReason,
    });
  }

  return validations;
}
