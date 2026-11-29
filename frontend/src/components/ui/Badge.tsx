import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, EyeOff, HelpCircle } from 'lucide-react';
import { getStatusSpec } from '@/lib/statusColors';

interface BadgeProps {
  severity: 'correct' | 'warning' | 'critical' | 'missing' | 'uncertain' | string;
  short?: boolean;
  className?: string;
}

const STATUS_ICONS = {
  correct: CheckCircle2,
  warning: AlertTriangle,
  critical: XCircle,
  missing: EyeOff,
  uncertain: HelpCircle,
} as const;

export const Badge: React.FC<BadgeProps> = ({ severity, short = false, className = '' }) => {
  const spec = getStatusSpec(severity);
  const Icon = STATUS_ICONS[spec.key];

  return (
    <span
      title={spec.meaning}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${spec.badgeClass} ${className}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{short ? spec.shortLabel : spec.label}</span>
    </span>
  );
};

export default Badge;
