import { Industry, SimulationResult } from '../types';

const SAAS_FACTOR = 83.33; // 1 Lakh USD ≈ 83.33 Lakh INR (approx; converts SaaS USD to ₹Cr scale)

export function formatMoney(value: number, industry: Industry, abbreviated = true): string {
  if (industry === 'saas') {
    if (Math.abs(value) > 1000000) {
      return `$${(value / 1000000).toFixed(2)}M`;
    }
    return `$${value.toLocaleString()}`;
  }
  // food_delivery uses INR
  if (abbreviated) {
    if (Math.abs(value) > 10000000) {
      return `₹${(value / 10000000).toFixed(2)}Cr`;
    }
    if (Math.abs(value) > 100000) {
      return `₹${(value / 100000).toFixed(2)}L`;
    }
    return `₹${value.toLocaleString()}`;
  }
  return `₹${value.toLocaleString()}`;
}

export function formatMoneySigned(value: number, industry: Industry): string {
  const sign = value >= 0 ? '+' : '−';
  return `${sign}${formatMoney(Math.abs(value), industry)}`;
}

export function formatPercent(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

export function formatNumber(value: number): string {
  if (Math.abs(value) > 10000000) return `${(value / 10000000).toFixed(2)}Cr`;
  if (Math.abs(value) > 100000) return `${(value / 100000).toFixed(2)}L`;
  if (Math.abs(value) > 1000) return `${(value / 1000).toFixed(1)}K`;
  return value.toLocaleString();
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
