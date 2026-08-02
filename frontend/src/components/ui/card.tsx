import { type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('glass rounded-2xl p-5', className)} {...props} />;
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mb-4 flex items-start justify-between gap-2', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('text-sm font-semibold tracking-tight text-foreground', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-xs text-muted-ink', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('', className)} {...props} />;
}

/** KPI stat tile — hero value with label, optional delta + icon. */
export function StatCard({
  label,
  value,
  delta,
  deltaGood,
  icon,
  sub,
  className,
}: {
  label: string;
  value: ReactNode;
  delta?: string;
  deltaGood?: boolean;
  icon?: ReactNode;
  sub?: string;
  className?: string;
}) {
  return (
    <Card className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-secondary-ink">{label}</span>
        {icon && <span className="text-muted-ink">{icon}</span>}
      </div>
      <span className="text-2xl font-semibold tracking-tight">{value}</span>
      <div className="flex items-center gap-2 text-xs">
        {delta && (
          <span className={cn('font-medium', deltaGood ? 'text-[var(--delta-up)]' : 'text-status-critical')}>
            {delta}
          </span>
        )}
        {sub && <span className="text-muted-ink">{sub}</span>}
      </div>
    </Card>
  );
}
