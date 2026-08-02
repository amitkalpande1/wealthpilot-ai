const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export type Currency = 'INR' | 'AED' | 'USD';

export const CURRENCIES: Currency[] = ['INR', 'AED', 'USD'];

export const CURRENCY_SYMBOLS: Record<Currency, string> = { INR: '₹', AED: 'د.إ', USD: '$' };

const formatters: Record<Currency, Intl.NumberFormat> = {
  INR: inr,
  AED: new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED', maximumFractionDigits: 0 }),
  USD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }),
};

/** Format an amount in its own currency (INR/AED/USD). */
export function formatMoney(value: number | null | undefined, currency: Currency = 'INR'): string {
  return (formatters[currency] ?? inr).format(Number(value ?? 0));
}

/** ₹12,34,567 */
export function formatINR(value: number | null | undefined): string {
  return inr.format(Number(value ?? 0));
}

/** ₹1.2 Cr / ₹45.3 L / ₹82K — compact Indian notation for dashboards */
export function formatINRCompact(value: number | null | undefined): string {
  const v = Number(value ?? 0);
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(1)} L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(0)}K`;
  return `${sign}₹${abs.toFixed(0)}`;
}

export function formatPct(value: number | null | undefined, digits = 1): string {
  const v = Number(value ?? 0);
  return `${v >= 0 ? '' : ''}${v.toFixed(digits)}%`;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatMonth(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

export const SERIES_COLORS = [
  'var(--series-1)',
  'var(--series-2)',
  'var(--series-3)',
  'var(--series-4)',
  'var(--series-5)',
  'var(--series-6)',
  'var(--series-7)',
  'var(--series-8)',
];
