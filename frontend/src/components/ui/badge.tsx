import { type HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium',
  {
    variants: {
      variant: {
        default: 'bg-foreground/8 text-secondary-ink',
        primary: 'bg-primary/15 text-primary',
        good: 'bg-status-good/15 text-[var(--delta-up)]',
        warning: 'bg-status-warning/20 text-foreground',
        serious: 'bg-status-serious/20 text-foreground',
        critical: 'bg-status-critical/15 text-status-critical',
        outline: 'border border-border text-secondary-ink',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
