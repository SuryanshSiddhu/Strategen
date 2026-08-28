import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, ReferenceLine,
} from 'recharts';
import { SensitivityVariable, Industry } from '../../types';
import { formatMoney } from '../../utils/format';

interface Props {
  variables: SensitivityVariable[];
  industry: Industry;
  maxImpact: number;
}

// Tornado: horizontal bars showing how much each variable's range moves profit.
// Format: variable name on Y, impact magnitude on X.

export default function TornadoChart({ variables, industry, maxImpact }: Props) {
  // For a true tornado we'd show low→high swing around baseline profit.
  // Simplified: bar shows max impact range.
  const data = variables.map(v => ({
    name: v.displayName,
    impact: v.impact,
    fill: v.name === variables[0]?.name ? '#2563eb' : '#94a3b8',
  }));

  return (
    <div className="w-full h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
        >
          <XAxis
            type="number"
            tick={{ fontSize: 10, fill: '#64748b' }}
            axisLine={{ stroke: '#cbd5e1' }}
            tickLine={false}
            tickFormatter={(v) => formatMoney(v, industry)}
          />
          <YAxis
            type="category"
            dataKey="name"
            tick={{ fontSize: 11, fill: '#475569' }}
            axisLine={false}
            tickLine={false}
            width={100}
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
          <ReferenceLine x={0} stroke="#94a3b8" />
          <Bar dataKey="impact" radius={[0, 4, 4, 0]}>
            {data.map((entry, idx) => (
              <Cell key={idx} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
