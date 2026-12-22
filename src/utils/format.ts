import { Currency, CURRENCY_SYMBOLS, Industry } from '../types';

export function resolveCurrency(industry: Industry, currency?: Currency): Currency {
  if (currency) return currency;
  return industry === 'saas' ? 'USD' : 'INR';
}

export function formatMoney(
  value: number,
  industry: Industry,
  abbreviated = true,
  currency?: Currency
): string {
  const cur = resolveCurrency(industry, currency);
  const symbol = CURRENCY_SYMBOLS[cur];
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : '';

  if (cur === 'INR') {
    if (abbreviated) {
      if (abs >= 10_000_000) {
        return `${sign}${symbol}${(abs / 10_000_000).toFixed(2)}Cr`;
      }
      if (abs >= 100_000) {
        return `${sign}${symbol}${(abs / 100_000).toFixed(2)}L`;
      }
    }
    return `${sign}${symbol}${abs.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  }

  // USD, EUR, GBP use standard international K / M / B scaling
  if (abbreviated) {
    if (abs >= 1_000_000_000) {
      return `${sign}${symbol}${(abs / 1_000_000_000).toFixed(2)}B`;
    }
    if (abs >= 1_000_000) {
      return `${sign}${symbol}${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 10_000) {
      return `${sign}${symbol}${(abs / 1_000).toFixed(1)}K`;
    }
  }
  return `${sign}${symbol}${abs.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export function formatMoneySigned(
  value: number,
  industry: Industry,
  currency?: Currency
): string {
  const sign = value >= 0 ? '+' : '−';
  return `${sign}${formatMoney(Math.abs(value), industry, true, currency)}`;
}

export function formatPercent(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

export function formatNumber(value: number, currency?: Currency): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : '';
  if (currency === 'INR') {
    if (abs >= 10_000_000) return `${sign}${(abs / 10_000_000).toFixed(2)}Cr`;
    if (abs >= 100_000) return `${sign}${(abs / 100_000).toFixed(2)}L`;
    if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
    return `${sign}${abs.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  }
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${abs.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export function getVerdictClasses(verdict: string): string {
  switch (verdict) {
    case 'Strong Buy': return 'tag-verdict-strong-buy';
    case 'Buy': return 'tag-verdict-buy';
    case 'Hold': return 'tag-verdict-hold';
    case 'Cautious': return 'tag-verdict-cautious';
    case 'Avoid': return 'tag-verdict-avoid';
    default: return 'bg-surface-100 text-surface-700';
  }
}
