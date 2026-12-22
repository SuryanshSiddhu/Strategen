// ─── Core Domain Types ─────────────────────────────────────────────────────────

export type Industry = 'food_delivery' | 'saas';
export type Provenance = 'Measured' | 'UserAssumption' | 'BenchmarkDerived' | 'AIEstimated';
export type Confidence = 'High' | 'Medium' | 'Low';
export type CaseType = 'Conservative' | 'Base' | 'Optimistic';
export type ScenarioType = 'price_change' | 'delivery_fee' | 'marketing_spend' | 'fixed_cost';
export type Currency = 'USD' | 'EUR' | 'GBP' | 'INR';
export type CurrencySymbol = '$' | '€' | '£' | '₹';

export const CURRENCY_SYMBOLS: Record<Currency, CurrencySymbol> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
};

export const CURRENCY_SCALE: Record<Currency, number> = {
  USD: 1,
  EUR: 1,
  GBP: 1,
  INR: 0.012, // 1 INR ≈ 0.012 USD
};

// ─── Company & Inputs ────────────────────────────────────────────────────────

export interface Company {
  id: string;
  name: string;
  industry: Industry;
  market: string;          // Formatted display label e.g. "Mumbai, India"
  country?: string;        // Canonical country name e.g. "India"
  countryCode?: string;    // ISO-3 World Bank code e.g. "IND"
  region?: string;         // Documented macro region e.g. "South Asia"
  city?: string;           // City or sub-region e.g. "Mumbai"
  currency: Currency;
  period: string;
  marketResolutionStatus?: 'exact' | 'ambiguous' | 'unknown';
}

export interface BusinessInputs {
  // Customers
  customers: number;
  newCustomers: number;
  growthRate: number;
  churnRate: number;
  retentionRate: number;
  ordersPerCustomerPerMonth: number;
  // Revenue
  revenue: number;
  averageOrderValue: number;
  orders: number;
  // Pricing
  price: number;
  deliveryFee: number;
  discount: number;
  competitorPrice: number;
  // Marketing
  marketingSpend: number;
  cac: number;
  conversionRate: number;
  // Operations
  costPerDelivery: number;
  variableCostPerOrder: number;
  fixedOperatingCost: number;
  employeeCost: number;
  infrastructureCost: number;
  // Derived / advanced
  priceElasticity: number;
  deliveryVolumeThreshold: number;
  deliveryDiscountRate: number;
}

// ─── Provenance Tagging ───────────────────────────────────────────────────────

export interface ProvenanceTag {
  type: Provenance;
  confidence: Confidence;
  source?: string;
  note?: string;
}

export interface TaggedValue<T = number> {
  value: T;
  provenance: ProvenanceTag;
}

// ─── Benchmark Library ────────────────────────────────────────────────────────

export type BenchmarkScope = 'country' | 'region' | 'industry';

export interface BenchmarkEntry {
  id: string;
  industry: Industry;
  metric: string;
  displayName: string;
  description: string;
  low: number;
  mid: number;
  high: number;
  unit: string;
  source: string;
  lastUpdated: string;
  // Regional & provenance metadata
  scope?: BenchmarkScope;           // Defaults to 'industry' for legacy records
  countryCode?: string | null;      // ISO-3 code when scope === 'country'
  country?: string | null;          // Country name when scope === 'country'
  region?: string | null;           // Documented macro region when scope === 'region'
  observationPeriod?: string;       // e.g. '2021-2023' or '2023'
  currency?: Currency | null;       // Reference currency if monetary, null if dimensionless/ratio
  provenance?: Provenance;          // Defaults to 'BenchmarkDerived'
  confidence?: Confidence;          // Reliability rating based on source coverage
  geographicCoverage?: string;      // Honest note describing where underlying studies come from
}

export interface ResolvedBenchmarkRecord {
  metric: string;
  benchmark: BenchmarkEntry;
  requestedCountryCode: string | null;
  requestedCountry: string | null;
  requestedRegion: string | null;
  matchedScope: BenchmarkScope;
  fallbackUsed: boolean;
  fallbackReason: string | null;
}

export interface BenchmarkResolutionContext {
  industry: Industry;
  countryCode: string | null;
  country: string | null;
  region: string | null;
  companyCurrency: Currency;
  records: Record<string, ResolvedBenchmarkRecord>;
  countrySpecificCount: number;
  regionSpecificCount: number;
  industryFallbackCount: number;
  anyFallbackUsed: boolean;
  summaryNote: string;
}

export interface BenchmarkValidation {
  metric: string;
  value: number;
  benchmark: BenchmarkEntry;
  isInRange: boolean;
  deviation: number; // % deviation from mid
  severity: 'ok' | 'warning' | 'critical';
  matchedScope?: BenchmarkScope;
  fallbackUsed?: boolean;
  fallbackReason?: string | null;
}

// ─── Scenario Engine ─────────────────────────────────────────────────────────

export interface VariableChange {
  variable: string;
  displayName: string;
  baselineValue: number;
  newValue: number;
  percentChange: number;
  provenance: ProvenanceTag;
}

export interface Scenario {
  id: string;
  name: string;
  description: string;
  type: ScenarioType;
  variableChanges: VariableChange[];
  caseType: CaseType;
  createdAt: string;
}

export interface SimulationResult {
  scenarioId: string;
  caseType: CaseType;
  // Core financials
  revenue: number;
  orders: number;
  customers: number;
  newCustomers: number;
  marketingCost: number;
  deliveryCost: number;
  variableCost: number;
  contribution: number;
  fixedCost: number;
  operatingProfit: number;
  grossMargin: number;
  operatingMargin: number;
  // Delivered values with provenance
  taggedValues: Record<string, TaggedValue>;
  // Deltas vs baseline
  deltas: {
    revenue: number;
    orders: number;
    customers: number;
    profit: number;
    margin: number;
  };
  // Break-even
  breakEvenPeriod: number;
  // Benchmark & currency provenance recorded at calculation time
  currency?: Currency;
  benchmarkContext?: {
    countryCode: string | null;
    country: string | null;
    region: string | null;
    countrySpecificCount: number;
    regionSpecificCount: number;
    industryFallbackCount: number;
    anyFallbackUsed: boolean;
    usedBenchmarks: Array<{
      metric: string;
      benchmarkId: string;
      matchedScope: BenchmarkScope;
      fallbackUsed: boolean;
      source: string;
      observationPeriod: string;
      geographicCoverage?: string;
    }>;
  };
}

// ─── Sensitivity Analysis ─────────────────────────────────────────────────────

export interface SensitivityVariable {
  name: string;
  displayName: string;
  low: number;
  mid: number;
  high: number;
  currentValue: number;
  impact: number; // profit delta at high vs low
  impactPercent: number;
}

export interface SensitivityResult {
  scenarioId: string;
  variables: SensitivityVariable[];
  mostImpactful: SensitivityVariable;
}

// ─── Scoring ─────────────────────────────────────────────────────────────────

export interface DimensionScore {
  value: number;
  maxValue: number;
  percentage: number;
  label: string;
}

export interface RecommendationScore {
  scenarioId: string;
  financialReturn: DimensionScore;
  growthPotential: DimensionScore;
  riskScore: DimensionScore;
  total: number;
  confidencePenalty: number;
  confidenceAdjustedTotal: number;
  confidenceAdjusted: boolean;
  verdict: 'Strong Buy' | 'Buy' | 'Hold' | 'Cautious' | 'Avoid';
}

// ─── AI Layer ─────────────────────────────────────────────────────────────────

export type AIQuestionType =
  | 'why_profit_fell'
  | 'why_profit_rose'
  | 'what_if_cac_change'
  | 'what_if_elasticity_change'
  | 'what_drives_result'
  | 'what_are_risks'
  | 'what_recommendation'
  | 'sensitivity_summary';

export interface AIResponse {
  observation: string;
  driver: string;
  impact: string;
  risk: string;
  recommendation: string;
  functionCalls: AIFunctionCall[]; // audit trail of simulation calls made
}

export interface AIFunctionCall {
  functionName: string;
  inputs: Record<string, number | string>;
  output: SimulationResult | SensitivityResult | null;
}

// ─── Risk ─────────────────────────────────────────────────────────────────────

export interface Risk {
  id: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
  trigger: string;
  relatedAssumption: string;
  confidence: Confidence;
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

export interface DashboardKPI {
  label: string;
  value: string;
  delta?: string;
  deltaPositive?: boolean;
  provenance: Provenance;
}

// ─── App State ────────────────────────────────────────────────────────────────

export type AppView = 'setup' | 'inputs' | 'baseline' | 'scenarios' | 'compare' | 'sensitivity' | 'ai' | 'market' | 'report';

export interface AppState {
  view: AppView;
  company: Company | null;
  inputs: BusinessInputs | null;
  baseline: SimulationResult | null;
  scenarios: Scenario[];
  results: Record<string, SimulationResult>;
  sensitivityResults: Record<string, SensitivityResult>;
  scores: Record<string, RecommendationScore>;
  risks: Record<string, Risk[]>;
  selectedScenarioId: string | null;
  compareScenarioIds: string[];
  // Benchmark validation warnings
  validationWarnings: BenchmarkValidation[];
}

export type AppAction =
  | { type: 'SET_VIEW'; payload: AppView }
  | { type: 'SET_COMPANY'; payload: Company }
  | { type: 'SET_INPUTS'; payload: BusinessInputs }
  | { type: 'SET_BASELINE'; payload: SimulationResult }
  | { type: 'ADD_SCENARIO'; payload: Scenario }
  | { type: 'UPDATE_SCENARIO'; payload: Scenario }
  | { type: 'DELETE_SCENARIO'; payload: string }
  | { type: 'SET_RESULT'; payload: { scenarioId: string; result: SimulationResult } }
  | { type: 'SET_SENSITIVITY'; payload: { scenarioId: string; result: SensitivityResult } }
  | { type: 'SET_SCORE'; payload: { scenarioId: string; score: RecommendationScore } }
  | { type: 'SET_RISKS'; payload: { scenarioId: string; risks: Risk[] } }
  | { type: 'SELECT_SCENARIO'; payload: string | null }
  | { type: 'SET_COMPARE_SCENARIOS'; payload: string[] }
  | { type: 'SET_VALIDATION_WARNINGS'; payload: BenchmarkValidation[] }
  | { type: 'LOAD_STATE'; payload: Partial<AppState> }
  | { type: 'RESET' };
