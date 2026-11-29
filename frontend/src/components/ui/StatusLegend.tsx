import React from 'react';
import { ORDERED_STATUS_SPECS } from '@/lib/statusColors';

interface StatusLegendProps {
  compact?: boolean;
  title?: string;
  className?: string;
}

export const StatusLegend: React.FC<StatusLegendProps> = ({
  compact = false,
  title = 'Inspection Status Color Key',
  className = '',
}) => {
  if (compact) {
    return (
      <div className={`flex flex-wrap items-center gap-3 text-[11px] ${className}`}>
        {ORDERED_STATUS_SPECS.map((spec) => (
          <div key={spec.key} title={spec.meaning} className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: spec.hex }}
            />
            <span className="font-medium text-text-secondary">{spec.label}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={`space-y-2 text-xs ${className}`}>
      {title && <p className="font-semibold text-slate-900 dark:text-white mb-1.5">{title}</p>}
      {ORDERED_STATUS_SPECS.map((spec) => (
        <div key={spec.key} title={spec.meaning} className="flex items-start gap-2">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
            style={{ backgroundColor: spec.hex }}
          />
          <div>
            <span className="font-semibold" style={{ color: spec.hex }}>
              {spec.label}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};

export default StatusLegend;
