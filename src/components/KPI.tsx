import { ReactNode } from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface KPIProps {
  label: string;
  value: string;
  delta?: string;
  deltaDirection?: 'up' | 'down' | 'flat';
  subtitle?: string;
  badge?: ReactNode;
}

export default function KPI({ label, value, delta, deltaDirection, subtitle, badge }: KPIProps) {
  const directionIcon = deltaDirection === 'up' ? <TrendingUp size={12} /> :
                        deltaDirection === 'down' ? <TrendingDown size={12} /> :
                        <Minus size={12} />;
  const directionClass = deltaDirection === 'up' ? 'text-emerald-600' :
                         deltaDirection === 'down' ? 'text-red-600' :
                         'text-surface-500';

  return (
    <div className="card p-4 flex flex-col">
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs text-surface-500 font-medium uppercase tracking-wider">{label}</div>
        {badge}
      </div>
      <div className="text-2xl font-semibold text-surface-900 leading-tight">{value}</div>
      <div className="flex items-center gap-2 mt-1 min-h-[16px]">
        {delta && (
          <div className={`text-xs font-medium flex items-center gap-0.5 ${directionClass}`}>
            {directionIcon}
            <span>{delta}</span>
          </div>
        )}
        {subtitle && <div className="text-xs text-surface-500">{subtitle}</div>}
      </div>
    </div>
  );
}
