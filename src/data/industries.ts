import { Industry, BusinessInputs } from '../types';

export interface IndustryPreset {
  id: Industry;
  name: string;
  description: string;
  defaultCurrency: 'USD' | 'EUR' | 'GBP' | 'INR';
  exampleCompany: string;
  inputs: BusinessInputs;
}

// ─── Industry Presets ────────────────────────────────────────────────────────
// Defaults sourced from the benchmark library. Users override as User Assumptions.

export const INDUSTRY_PRESETS: Record<Industry, IndustryPreset> = {
  food_delivery: {
    id: 'food_delivery',
    name: 'Food Delivery',
    description: 'Restaurant meal ordering & delivery — 2-sided marketplace dynamics, price-sensitive demand, delivery-cost-heavy operations.',
    defaultCurrency: 'INR',
    exampleCompany: 'QuickBite',
    inputs: {
      customers: 1000000,
      newCustomers: 50000,
      growthRate: 0.03,
      churnRate: 0.07,
      retentionRate: 0.93,
      ordersPerCustomerPerMonth: 2.5,
      revenue: 1250000000, // ₹125 Cr
      averageOrderValue: 400,
      orders: 2500000,
      price: 400,
      deliveryFee: 50,
      discount: 0.05,
      competitorPrice: 420,
      marketingSpend: 50000000, // ₹5 Cr
      cac: 250,
      conversionRate: 0.15,
      costPerDelivery: 65,
      variableCostPerOrder: 60,
      fixedOperatingCost: 150000000, // ₹15 Cr
      employeeCost: 80000000, // ₹8 Cr
      infrastructureCost: 30000000, // ₹3 Cr
      priceElasticity: -0.9,
      deliveryVolumeThreshold: 20000,
      deliveryDiscountRate: 0.10,
    },
  },
  saas: {
    id: 'saas',
    name: 'SaaS',
    description: 'Subscription software — recurring revenue, lower delivery costs, higher CAC payback, but stickier customers due to switching costs.',
    defaultCurrency: 'USD',
    exampleCompany: 'Acme Cloud',
    inputs: {
      customers: 5000,
      newCustomers: 250,
      growthRate: 0.07,
      churnRate: 0.035,
      retentionRate: 0.965,
      ordersPerCustomerPerMonth: 1,
      revenue: 24000000, // $24M ARR
      averageOrderValue: 400, // $400/mo ARPU
      orders: 5000,
      price: 400,
      deliveryFee: 0,
      discount: 0.10,
      competitorPrice: 450,
      marketingSpend: 9600000, // 40% of revenue
      cac: 1200,
      conversionRate: 0.10,
      costPerDelivery: 0,
      variableCostPerOrder: 88, // 22% of revenue
      fixedOperatingCost: 6000000, // R&D
      employeeCost: 3600000,
      infrastructureCost: 1200000,
      priceElasticity: -0.55,
      deliveryVolumeThreshold: 0,
      deliveryDiscountRate: 0,
    },
  },
};

export const INDUSTRY_LIST = Object.values(INDUSTRY_PRESETS);
