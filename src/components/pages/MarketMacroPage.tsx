import { useEffect, useState } from 'react';
import { useStore } from '../../state/Store';
import { getBenchmarkResolutionContext } from '../../data/benchmarks';
import { isUnitedStatesCountry } from '../../data/markets';
import {
  api,
  DailySeriesResponse,
  FredIndicatorsResponse,
  FredSeriesResponse,
  MarketPreset,
  WorldBankCompareResponse,
  WorldBankCountryMeta,
  WorldBankCountryProfileResponse,
  WorldBankIndicatorMeta,
} from '../../services/api';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Globe,
  Landmark,
  Search,
  RefreshCw,
  AlertCircle,
  Loader2,
  Info,
  Database,
} from 'lucide-react';

type Tab = 'market' | 'fred' | 'worldbank';

const LINE_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#ec4899', '#64748b'];

export default function MarketMacroPage() {
  const { state } = useStore();
  const company = state.company;
  const companyCountryCode = company?.countryCode || '';
  const isUsMarket = isUnitedStatesCountry(companyCountryCode);

  const [tab, setTab] = useState<Tab>(companyCountryCode && !isUsMarket ? 'worldbank' : 'market');

  const benchmarkContext = company
    ? getBenchmarkResolutionContext({
        industry: company.industry,
        countryCode: company.countryCode,
        country: company.country,
        region: company.region,
        companyCurrency: company.currency,
      })
    : null;

  // ── Alpha Vantage state ──
  const [presets, setPresets] = useState<MarketPreset[]>([]);
  const [symbol, setSymbol] = useState('SPY');
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ symbol: string; name: string; region: string }>>([]);
  const [marketData, setMarketData] = useState<DailySeriesResponse | null>(null);
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);

  // ── FRED state ──
  const [fredSummary, setFredSummary] = useState<FredIndicatorsResponse | null>(null);
  const [fredLoading, setFredLoading] = useState(false);
  const [fredError, setFredError] = useState<string | null>(null);
  const [selectedFredId, setSelectedFredId] = useState<string>('CPIAUCSL');
  const [fredSeries, setFredSeries] = useState<FredSeriesResponse | null>(null);
  const [fredSeriesLoading, setFredSeriesLoading] = useState(false);

  // ── World Bank state ──
  const [wbIndicators, setWbIndicators] = useState<WorldBankIndicatorMeta[]>([]);
  const [wbCountries, setWbCountries] = useState<WorldBankCountryMeta[]>([]);
  const [wbSelectedIndicator, setWbSelectedIndicator] = useState('NY.GDP.MKTP.KD.ZG');
  const [wbSelectedCodes, setWbSelectedCodes] = useState<string[]>(() => {
    const defaults = ['IND', 'USA', 'GBR', 'DEU'];
    if (companyCountryCode && !defaults.includes(companyCountryCode)) {
      return [companyCountryCode, ...defaults.slice(0, 3)];
    }
    return defaults;
  });
  const [wbData, setWbData] = useState<WorldBankCompareResponse | null>(null);
  const [wbProfile, setWbProfile] = useState<WorldBankCountryProfileResponse | null>(null);
  const [wbLoading, setWbLoading] = useState(false);
  const [wbError, setWbError] = useState<string | null>(null);

  // Load presets + initial SPY once on mount
  useEffect(() => {
    api.marketPresets()
      .then((res) => setPresets(res.presets))
      .catch(() => {
        setPresets([
          { symbol: 'SPY', name: 'S&P 500 ETF', category: 'Benchmark' },
          { symbol: 'DASH', name: 'DoorDash Inc.', category: 'Food Delivery' },
          { symbol: 'MSFT', name: 'Microsoft Corp.', category: 'SaaS' },
          { symbol: 'IBM', name: 'IBM Corp.', category: 'Tech' },
        ]);
      });
    loadMarket('SPY');
  }, []);

  // Lazy-load FRED & World Bank when switching tabs
  useEffect(() => {
    if (tab === 'fred' && !fredSummary && !fredLoading) {
      loadFred();
    }
    if (tab === 'worldbank' && wbIndicators.length === 0 && !wbLoading) {
      loadWorldBankInit();
    }
  }, [tab]);

  const loadMarket = async (sym: string) => {
    setSymbol(sym);
    setMarketLoading(true);
    setMarketError(null);
    try {
      const data = await api.marketDaily(sym);
      setMarketData(data);
    } catch (err) {
      setMarketError(err instanceof Error ? err.message : 'Failed to fetch market data.');
    } finally {
      setMarketLoading(false);
    }
  };

  const handleSymbolSearch = async () => {
    if (!searchText.trim()) return;
    setMarketError(null);
    try {
      const res = await api.marketSearch(searchText.trim());
      setSearchResults(res.matches.slice(0, 5));
    } catch (err) {
      setMarketError(err instanceof Error ? err.message : 'Symbol search failed.');
    }
  };

  const loadFred = async () => {
    setFredLoading(true);
    setFredError(null);
    try {
      const summary = await api.fredIndicators(companyCountryCode || undefined);
      setFredSummary(summary);
      await loadFredSeries(selectedFredId);
    } catch (err) {
      setFredError(err instanceof Error ? err.message : 'Failed to load FRED indicators.');
    } finally {
      setFredLoading(false);
    }
  };

  const loadFredSeries = async (id: string) => {
    setSelectedFredId(id);
    setFredSeriesLoading(true);
    try {
      const series = await api.fredSeries(id, 48);
      setFredSeries(series);
    } catch (err) {
      setFredError(err instanceof Error ? err.message : `Failed to load FRED series ${id}.`);
    } finally {
      setFredSeriesLoading(false);
    }
  };

  const loadWorldBankInit = async () => {
    setWbLoading(true);
    setWbError(null);
    try {
      const catalog = await api.worldBankCatalog();
      setWbIndicators(catalog.indicators);
      setWbCountries(catalog.countries);
      const data = await api.worldBankCompare(wbSelectedCodes, wbSelectedIndicator, 2016);
      setWbData(data);
      if (companyCountryCode) {
        try {
          const profile = await api.worldBankCountryProfile(companyCountryCode, 2018);
          setWbProfile(profile);
        } catch {
          // Keep comparison view usable even if profile fails
        }
      }
    } catch (err) {
      setWbError(err instanceof Error ? err.message : 'Failed to load World Bank data.');
    } finally {
      setWbLoading(false);
    }
  };

  const loadWorldBankCompare = async (codes: string[], indicator: string) => {
    if (codes.length === 0) return;
    setWbLoading(true);
    setWbError(null);
    try {
      const data = await api.worldBankCompare(codes, indicator, 2016);
      setWbData(data);
    } catch (err) {
      setWbError(err instanceof Error ? err.message : 'Failed to load World Bank comparison.');
    } finally {
      setWbLoading(false);
    }
  };

  const toggleCountry = (code: string) => {
    const exists = wbSelectedCodes.includes(code);
    const next = exists
      ? wbSelectedCodes.filter((c) => c !== code)
      : wbSelectedCodes.length < 6
      ? [...wbSelectedCodes, code]
      : wbSelectedCodes;
    if (next.length > 0) {
      setWbSelectedCodes(next);
      loadWorldBankCompare(next, wbSelectedIndicator);
    }
  };

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="card-header flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe size={16} className="text-blue-600" />
            <span>Market & Macroeconomic Context</span>
          </div>
          <span className="badge bg-surface-100 text-surface-600 border border-surface-200">
            External Context — Separate from Company Engine
          </span>
        </div>

        <div className="card-body space-y-4">
          {/* Distinction banner & 4-layer separation */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-900 space-y-2">
            <div className="flex items-start gap-2">
              <Info size={14} className="text-blue-600 mt-0.5 flex-shrink-0" />
              <div>
                <strong>Data Layer Separation:</strong> Strategen keeps four data sources strictly separated — never blending them into a single misleading metric.
              </div>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
              <div className="bg-white/80 rounded p-2 border border-blue-100"><strong>1. Company Financials:</strong> Deterministic engine outputs</div>
              <div className="bg-white/80 rounded p-2 border border-blue-100"><strong>2. Industry Benchmarks:</strong> Sourced company-level ranges</div>
              <div className="bg-white/80 rounded p-2 border border-blue-100"><strong>3. National Macro:</strong> World Bank / FRED (labeled by country)</div>
              <div className="bg-white/80 rounded p-2 border border-blue-100"><strong>4. AI Interpretation:</strong> Gemini narrative grounded in #1–#3</div>
            </div>
          </div>

          {/* Selected Company Market & Benchmark Availability */}
          {company && benchmarkContext && (
            <div className="rounded-lg border border-surface-200 bg-surface-50 p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-surface-900">Selected Company Market:</span>{' '}
                  <span className="text-surface-800">{company.market}</span>
                  {company.countryCode && (
                    <span className="ml-1.5 font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-surface-200">
                      {company.countryCode}
                    </span>
                  )}
                  {company.region && <span className="text-surface-500"> • {company.region}</span>}
                  <span className="text-surface-500"> • Currency: {company.currency}</span>
                </div>
                <span
                  className={`badge text-[10px] ${
                    benchmarkContext.anyFallbackUsed
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {benchmarkContext.countrySpecificCount > 0 && !benchmarkContext.anyFallbackUsed
                    ? 'Country-Specific Benchmarks'
                    : benchmarkContext.anyFallbackUsed
                    ? 'Industry Benchmark Fallback Active'
                    : 'Industry Benchmarks'}
                </span>
              </div>
              <div className="text-[11px] text-surface-600">
                {benchmarkContext.summaryNote}
              </div>
            </div>
          )}

          {/* Tab selector */}
          <div className="flex border-b border-surface-200 overflow-x-auto">
            {[
              { id: 'worldbank' as Tab, label: company?.country ? `${company.country} & Global Macro (World Bank)` : 'Global Macro (World Bank)', icon: Globe },
              { id: 'fred' as Tab, label: 'U.S. Macro (FRED)', icon: Landmark },
              { id: 'market' as Tab, label: 'Public Market Trends (Alpha Vantage)', icon: TrendingUp },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                    tab === t.id
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-surface-500 hover:text-surface-700'
                  }`}
                >
                  <Icon size={14} />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* ── Tab 1: Alpha Vantage ── */}
          {tab === 'market' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((p) => (
                    <button
                      key={p.symbol}
                      onClick={() => loadMarket(p.symbol)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        symbol === p.symbol
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-surface-700 border-surface-200 hover:bg-surface-50'
                      }`}
                      title={`${p.name} (${p.category})`}
                    >
                      {p.symbol}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    className="input-field w-40 py-1.5 text-xs"
                    placeholder="Search ticker..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSymbolSearch()}
                  />
                  <button onClick={handleSymbolSearch} className="btn-secondary py-1.5 px-3 text-xs">
                    <Search size={12} />
                    Search
                  </button>
                  <button onClick={() => loadMarket(symbol)} className="btn-ghost py-1.5 px-2 text-xs" title="Refresh">
                    <RefreshCw size={13} />
                  </button>
                </div>
              </div>

              {searchResults.length > 0 && (
                <div className="flex flex-wrap gap-2 p-2.5 bg-surface-50 rounded-lg border border-surface-200 text-xs">
                  <span className="text-surface-500 self-center">Matches:</span>
                  {searchResults.map((m) => (
                    <button
                      key={m.symbol}
                      onClick={() => {
                        setSearchResults([]);
                        loadMarket(m.symbol);
                      }}
                      className="px-2 py-1 bg-white border border-surface-200 rounded hover:border-blue-400"
                    >
                      <strong>{m.symbol}</strong> — {m.name}
                    </button>
                  ))}
                </div>
              )}

              {marketLoading && (
                <div className="py-10 text-center text-sm text-surface-500 flex items-center justify-center gap-2">
                  <Loader2 size={16} className="animate-spin text-blue-600" />
                  Loading {symbol} market data...
                </div>
              )}

              {marketError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                  <span>{marketError}</span>
                </div>
              )}

              {!marketLoading && marketData && (
                <div className="space-y-4">
                  {marketData.meta.warning && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                      {marketData.meta.warning}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="card p-3">
                      <div className="text-[11px] text-surface-500">Latest Close ({marketData.analytics.latestDate})</div>
                      <div className="text-xl font-bold text-surface-900">${marketData.analytics.latestClose.toFixed(2)}</div>
                    </div>
                    <div className="card p-3">
                      <div className="text-[11px] text-surface-500">100-Day Return</div>
                      <div className={`text-xl font-bold flex items-center gap-1 ${marketData.analytics.periodReturnPct >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {marketData.analytics.periodReturnPct >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                        {marketData.analytics.periodReturnPct > 0 ? '+' : ''}
                        {marketData.analytics.periodReturnPct}%
                      </div>
                    </div>
                    <div className="card p-3">
                      <div className="text-[11px] text-surface-500">Annualized Volatility</div>
                      <div className="text-xl font-bold text-surface-900">{marketData.analytics.annualizedVolatilityPct}%</div>
                    </div>
                    <div className="card p-3">
                      <div className="text-[11px] text-surface-500">Max Drawdown</div>
                      <div className="text-xl font-bold text-amber-600">−{marketData.analytics.maxDrawdownPct}%</div>
                    </div>
                  </div>

                  <div className="card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div className="text-sm font-semibold text-surface-800">
                        {marketData.symbol} Daily Close & Moving Averages (SMA-20 / SMA-50)
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-surface-500">
                        <span className={`badge ${marketData.meta.cached ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-blue-50 text-blue-700 border border-blue-200'}`}>
                          {marketData.meta.stale ? 'Stale Cache' : marketData.meta.cached ? 'Cached' : 'Live'}
                        </span>
                        <span>Quota left today: {marketData.meta.rateLimit.remainingToday}/{marketData.meta.rateLimit.maxPerDay}</span>
                      </div>
                    </div>
                    <div className="h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={marketData.series}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={24} />
                          <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Legend />
                          <Line type="monotone" dataKey="close" name="Close" stroke="#2563eb" strokeWidth={2} dot={false} />
                          <Line type="monotone" dataKey="sma20" name="SMA-20" stroke="#10b981" strokeWidth={1.5} dot={false} />
                          <Line type="monotone" dataKey="sma50" name="SMA-50" stroke="#f59e0b" strokeWidth={1.5} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="mt-2 text-[11px] text-surface-400 flex flex-wrap justify-between gap-2">
                      <span>Source: {marketData.source}</span>
                      <span>Trend: <strong className="capitalize">{marketData.analytics.trend}</strong> • Last refreshed: {marketData.lastRefreshed}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Tab 2: FRED ── */}
          {tab === 'fred' && (
            <div className="space-y-4">
              {company && !isUsMarket && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                  <AlertCircle size={14} className="mt-0.5 flex-shrink-0 text-amber-600" />
                  <div>
                    <strong>Geography Warning — United States Data Only:</strong> Your selected primary market is{' '}
                    <strong>{company.market}</strong>, not the United States. FRED indicators below represent{' '}
                    <strong>U.S. macroeconomic conditions only</strong> and are shown strictly for global comparison.
                    Use the World Bank tab for <strong>{company.country || 'local country'}</strong> macroeconomic indicators.
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between">
                <div className="text-xs text-surface-500">
                  Geography: <strong>United States</strong> • Click any indicator to inspect its historical trend.
                </div>
                <button onClick={loadFred} className="btn-secondary py-1.5 px-3 text-xs" disabled={fredLoading}>
                  <RefreshCw size={12} className={fredLoading ? 'animate-spin' : ''} />
                  Refresh
                </button>
              </div>

              {fredLoading && (
                <div className="py-10 text-center text-sm text-surface-500 flex items-center justify-center gap-2">
                  <Loader2 size={16} className="animate-spin text-blue-600" />
                  Loading FRED macroeconomic indicators...
                </div>
              )}

              {fredError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                  <span>{fredError}</span>
                </div>
              )}

              {!fredLoading && fredSummary && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {fredSummary.indicators.map((ind) => {
                      const active = selectedFredId === ind.meta.id;
                      return (
                        <button
                          key={ind.meta.id}
                          onClick={() => loadFredSeries(ind.meta.id)}
                          className={`text-left card p-3.5 transition-all ${
                            active ? 'ring-2 ring-blue-500 border-blue-400 bg-blue-50/40' : 'hover:border-surface-300'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-surface-500">
                              {ind.meta.category}
                            </span>
                            <span className="text-[10px] font-mono text-surface-400">{ind.meta.id}</span>
                          </div>
                          <div className="text-xs font-medium text-surface-800 leading-snug mb-1">{ind.meta.label}</div>
                          {ind.latest ? (
                            <>
                              <div className="text-xl font-bold text-surface-900">
                                {ind.latest.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                <span className="text-xs font-normal text-surface-500 ml-1">
                                  {ind.meta.unit.startsWith('%') ? '%' : ''}
                                </span>
                              </div>
                              <div className="text-[10px] text-surface-500 mt-1 flex items-center justify-between">
                                <span>Obs: {ind.latest.date}</span>
                                {ind.change !== null && (
                                  <span className={ind.change >= 0 ? 'text-emerald-600 font-medium' : 'text-red-600 font-medium'}>
                                    {ind.change >= 0 ? '+' : ''}{ind.change.toFixed(2)}
                                  </span>
                                )}
                              </div>
                            </>
                          ) : (
                            <div className="text-xs text-red-500">{ind.error || 'Unavailable'}</div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div>
                        <div className="text-sm font-semibold text-surface-800">
                          {fredSeries?.meta.label || selectedFredId}
                        </div>
                        <div className="text-xs text-surface-500">{fredSeries?.meta.description}</div>
                      </div>
                      {fredSeries && (
                        <span className="badge bg-surface-100 text-surface-600 border border-surface-200">
                          {fredSeries.meta.frequency} • {fredSeries.cached ? 'Cached' : 'Live'}
                        </span>
                      )}
                    </div>

                    {fredSeriesLoading ? (
                      <div className="h-64 flex items-center justify-center text-sm text-surface-400">
                        <Loader2 size={16} className="animate-spin mr-2" /> Loading series...
                      </div>
                    ) : fredSeries ? (
                      <>
                        <div className="h-64">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={fredSeries.observations}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                              <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={24} />
                              <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} />
                              <Tooltip />
                              <Line
                                type="monotone"
                                dataKey="value"
                                name={fredSeries.meta.unit}
                                stroke="#2563eb"
                                strokeWidth={2}
                                dot={false}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                        <div className="mt-2 text-[11px] text-surface-400 flex flex-wrap justify-between gap-2">
                          <span>Source: {fredSeries.meta.source}</span>
                          <span>Latest observation: {fredSeries.latest?.date}</span>
                        </div>
                      </>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── Tab 3: World Bank ── */}
          {tab === 'worldbank' && (
            <div className="space-y-4">
              {wbProfile && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-surface-800">
                      Primary Market Macroeconomic Snapshot — {wbProfile.country} ({wbProfile.countryCode})
                    </div>
                    <div className="text-[11px] text-surface-500">
                      National Macro • Updated {new Date(wbProfile.retrievedAt).toLocaleDateString()} • {wbProfile.cached ? 'Cached' : 'Live'}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                    {wbProfile.indicators.map((ind) => (
                      <div key={ind.meta.code} className="card p-3 bg-white">
                        <div className="text-[10px] uppercase tracking-wide text-surface-500 mb-1">
                          {ind.country} • {ind.meta.code}
                        </div>
                        <div className="text-xs font-medium text-surface-800 leading-snug mb-1">{ind.meta.label}</div>
                        {ind.latest ? (
                          <>
                            <div className="text-lg font-bold text-surface-900">
                              {ind.latest.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                              <span className="text-xs font-normal text-surface-500 ml-1">{ind.meta.unit}</span>
                            </div>
                            <div className="text-[10px] text-surface-500 mt-1">
                              Obs Year: {ind.latest.year}
                              {ind.change !== null && (
                                <span className={`ml-1.5 font-medium ${ind.change >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                  ({ind.change >= 0 ? '+' : ''}{ind.change.toFixed(2)})
                                </span>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="text-xs text-surface-400">{ind.error || 'Unavailable'}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="label">Macroeconomic Indicator (Country-Level)</label>
                  <select
                    className="input-field text-sm"
                    value={wbSelectedIndicator}
                    onChange={(e) => {
                      const next = e.target.value;
                      setWbSelectedIndicator(next);
                      loadWorldBankCompare(wbSelectedCodes, next);
                    }}
                  >
                    {wbIndicators.map((ind) => (
                      <option key={ind.code} value={ind.code}>
                        {ind.label} ({ind.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Compare Countries (select up to 6)</label>
                  <div className="flex flex-wrap gap-1.5">
                    {wbCountries.map((c) => {
                      const selected = wbSelectedCodes.includes(c.code);
                      return (
                        <button
                          key={c.code}
                          onClick={() => toggleCountry(c.code)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                            selected
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-surface-700 border-surface-200 hover:bg-surface-50'
                          }`}
                        >
                          {c.name} ({c.code})
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {wbLoading && (
                <div className="py-10 text-center text-sm text-surface-500 flex items-center justify-center gap-2">
                  <Loader2 size={16} className="animate-spin text-blue-600" />
                  Loading World Bank Open Data...
                </div>
              )}

              {wbError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                  <span>{wbError}</span>
                </div>
              )}

              {!wbLoading && wbData && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="card p-4">
                      <div className="text-sm font-semibold text-surface-800 mb-3">
                        Latest Available Comparison — {wbData.indicator.label}
                      </div>
                      <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={wbData.countries.map((c) => ({
                              country: c.name,
                              value: c.latest?.value ?? 0,
                              year: c.latest?.year ?? '',
                            }))}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="country" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Bar dataKey="value" name={wbData.indicator.unit} fill="#2563eb" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="card p-4">
                      <div className="text-sm font-semibold text-surface-800 mb-3">
                        Historical Trend ({wbData.range.startYear}–{wbData.range.endYear})
                      </div>
                      <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={wbData.timeline}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Legend />
                            {wbData.countries.map((c, idx) => (
                              <Line
                                key={c.code}
                                type="monotone"
                                dataKey={c.code}
                                name={c.name}
                                stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                                strokeWidth={2}
                                connectNulls
                                dot={{ r: 2 }}
                              />
                            ))}
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] text-surface-500 bg-surface-50 border border-surface-200 rounded-lg p-3 flex items-start gap-2">
                    <Database size={13} className="text-surface-400 mt-0.5 flex-shrink-0" />
                    <div>
                      <strong>{wbData.source}</strong> • {wbData.cached ? 'Cached' : 'Live'}
                      {wbData.retrievedAt && <> • Retrieved {new Date(wbData.retrievedAt).toLocaleString()}</>}
                      {' — '}{wbData.distinctionNote}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
