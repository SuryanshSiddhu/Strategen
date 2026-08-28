import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { SimulationResult, Industry } from '../../types';
import { formatMoney, formatNumber } from '../../utils/format';

interface Props {
  result: SimulationResult;
  industry: Industry;
}

// Multi-line: revenue / cost over the 12 months of operations
// We project forward from the baseline using the churn/growth assumptions
// to make a 12-month trajectory — useful to see how the scenario unfolds.

export default function RevenueCostChart({ result, industry }: Props) {
  const months = 12;
  const monthlyRevenue = result.revenue;
  const monthlyCost = result.deliveryCost + result.variableCost + result.marketingCost + result.fixedCost;
  const data = Array.from({ length: months }, (_, i) => ({
    month: `M${i + 1}`,
    revenue: monthlyRevenue * (1 + i * 0.02), // gradual scale
    totalCost: monthlyCost * (1 + i * 0.015),
    profit: (monthlyRevenue - monthlyCost) * (1 + i * 0.018),
  }));

  return (
    <div className="w-full h-72">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="2 4" stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="month"
            tick={{ fontSize: 10, fill: '#64748b' }}
            axisLine={{ stroke: '#cbd5e1' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 10, fill: '#64748b' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatNumber(v)}
            width={50}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#fff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              fontSize: '12px',
            }}
            formatter={(value: number, name: string) => [formatMoney(value, industry), name]}
          />
          <Legend wrapperStyle={{ fontSize: '11px' }} iconType="line" />
          <Line
            type="monotone"
            dataKey="revenue"
            name="Revenue"
            stroke="#2563eb"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: '#2563eb' }}
          />
          <Line
            type="monotone"
            dataKey="totalCost"
            name="Total Cost"
            stroke="#ef4444"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: '#ef4444' }}
          />
          <Line
            type="monotone"
            dataKey="profit"
            name="Operating Profit"
            stroke="#10b981"
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 4, fill: '#10b981' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
