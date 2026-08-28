import { Provenance, Confidence } from '../types';
import { CheckCircle2, User, BookOpen, Sparkles } from 'lucide-react';

const PROVENANCE_META: Record<Provenance, { label: string; class: string; icon: React.ComponentType<{ size?: number | string }> }> = {
  Measured: { label: 'Measured', class: 'badge-measured', icon: CheckCircle2 },
  UserAssumption: { label: 'User Assumption', class: 'badge-user', icon: User },
  BenchmarkDerived: { label: 'Benchmark', class: 'badge-benchmark', icon: BookOpen },
  AIEstimated: { label: 'AI Estimated', class: 'badge-ai', icon: Sparkles },
};

const CONFIDENCE_DOTS: Record<Confidence, { color: string; label: string }> = {
  High: { color: 'bg-emerald-500', label: 'High confidence' },
  Medium: { color: 'bg-amber-500', label: 'Medium confidence' },
  Low: { color: 'bg-red-500', label: 'Low confidence' },
};

interface ProvenanceBadgeProps {
  provenance: Provenance;
  confidence: Confidence;
  showConfidence?: boolean;
  size?: 'sm' | 'md';
  showSource?: boolean;
  source?: string;
}

export default function ProvenanceBadge({ provenance, confidence, showConfidence = true, size = 'sm', showSource = false, source }: ProvenanceBadgeProps) {
  const meta = PROVENANCE_META[provenance];
  const Icon = meta.icon;
  const conf = CONFIDENCE_DOTS[confidence];
  const sizeClass = size === 'sm' ? 'text-[10px] px-1.5 py-0.5' : 'text-xs px-2 py-0.5';

  return (
    <span className={`badge ${meta.class} ${sizeClass}`} title={showSource && source ? source : undefined}>
      <Icon size={size === 'sm' ? 10 : 12} />
      <span>{meta.label}</span>
      {showConfidence && <span className={`w-1.5 h-1.5 rounded-full ${conf.color}`} title={conf.label} />}
    </span>
  );
}
