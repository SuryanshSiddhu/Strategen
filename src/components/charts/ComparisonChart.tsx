import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { SimulationResult, Industry, Scenario } from '../../types';
import { formatMoney } from '../../utils/format';

interface Props {
  baseline: SimulationResult;
  scenarios: Scenario[];
  results: Record<string, SimulationResult>;
  industry: Industry;
}

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'];

export default function ComparisonChart({ baseline, scenarios, results, industry }: Props) {
  const data = [
    { name: 'Revenue', baseline: baseline.revenue, ...Object.fromEntries(scenarios.map(s => [s.name, results[s.id]?.revenue || 0])) },
    { name: 'Total Cost', baseline: baseline.deliveryCost + baseline.variableCost + baseline.marketingCost + baseline.fixedCost, ...Object.fromEntries(scenarios.map(s => {
      const r = results[s.id];
      return [s.name, r ? r.deliveryCost + r.variableCost + r.marketingCost + r.fixedCost : 0];
    })) },
    { name: 'Profit', baseline: baseline.operatingProfit, ...Object.fromEntries(scenarios.map(s => [s.name, results[s.id]?.operatingProfit || 0])) },
  ];

  return (
    <div className="w-full h-80">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="2 4" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
          <YAxis
            tick={{ fontSize: 10, fill: '#64748b' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatMoney(v, industry)}
            width={60}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#fff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              fontSize: '12px',
            }}
            formatter={(value: number) => formatMoney(value, industry)}
          />
          <Legend wrapperStyle={{ fontSize: '11px' }} />
          <Bar dataKey="baseline" name="Baseline" fill="#94a3b8" radius={[3, 3, 0, 0]} />
          {scenarios.map((s, i) => (
            <Bar key={s.id} dataKey={s.name} fill={COLORS[i % COLORS.length]} radius={[3, 3, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
