import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell, ReferenceLine,
} from 'recharts';
import { SimulationResult, Industry } from '../../types';
import { formatMoney } from '../../utils/format';

interface Props {
  result: SimulationResult;
  industry: Industry;
}

// Waterfall: Revenue → minus delivery, variable, marketing, fixed → Operating Profit

export default function ProfitWaterfall({ result, industry }: Props) {
  const items = [
    { name: 'Revenue', value: result.revenue, type: 'total' },
    { name: 'Delivery', value: -result.deliveryCost, type: 'neg' },
    { name: 'Variable', value: -result.variableCost, type: 'neg' },
    { name: 'Contribution', value: result.contribution, type: 'total' },
    { name: 'Marketing', value: -result.marketingCost, type: 'neg' },
    { name: 'Fixed', value: -result.fixedCost, type: 'neg' },
    { name: 'Op. Profit', value: result.operatingProfit, type: 'total' },
  ];

  // For waterfall: bar starts at the running sum
  const data = items.reduce((acc: any[], item, i) => {
    const prev = acc[i - 1];
    let runningStart = 0;
    if (i === 0) {
      runningStart = 0;
    } else if (item.type === 'total') {
      runningStart = 0;
    } else {
      runningStart = prev.end;
    }
    const start = item.type === 'neg' ? runningStart + item.value : 0;
    const height = Math.abs(item.value);
    acc.push({
      name: item.name,
      value: item.value,
      start: start,
      end: runningStart + (item.type === 'neg' ? 0 : item.value),
      type: item.type,
      display: item.value,
    });
    return acc;
  }, []);

  return (
    <div className="w-full h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="2 4" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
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
            formatter={(value: number) => [formatMoney(value, industry), 'Amount']}
          />
          <ReferenceLine y={0} stroke="#94a3b8" />
          <Bar dataKey="start" stackId="a" fill="transparent" />
          <Bar dataKey="value" radius={[4, 4, 0, 0]}>
            {data.map((entry, idx) => (
              <Cell
                key={idx}
                fill={
                  entry.type === 'total' ? '#2563eb' :
                  entry.value < 0 ? '#ef4444' : '#10b981'
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
