'use client';

import { cn } from '@/lib/utils';

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('glass inline-flex items-center gap-1 rounded-xl p-1', className)}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          onClick={() => onChange(tab.value)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
            value === tab.value
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-secondary-ink hover:bg-foreground/5',
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
