'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarClock, IndianRupee, Link2, Pencil, Percent, Plus, Repeat, Target, Trash2, TrendingUp } from 'lucide-react';
import { api } from '@/lib/api';
import { useApiQuery, useInvalidatingMutation, useScopedQuery } from '@/lib/hooks';
import { CURRENCIES, formatDate, formatINR, formatINRCompact, formatMoney, formatPct, SERIES_COLORS, type Currency } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageHeader, AnimatedList, listItem } from '@/components/layout/page-header';
import { Card, CardHeader, CardTitle, StatCard } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Tabs } from '@/components/ui/tabs';
import { Field, Input, Select } from '@/components/ui/input';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

// ─── Types (per docs/API-CONTRACT.md → /investments, /sips) ───

type InvestmentType =
  | 'MUTUAL_FUND'
  | 'STOCK'
  | 'ETF'
  | 'GOLD'
  | 'BOND'
  | 'LIQUID_FUND'
  | 'DEBT_FUND'
  | 'PPF'
  | 'EPF'
  | 'NPS'
  | 'FIXED_DEPOSIT'
  | 'RECURRING_DEPOSIT'
  | 'REAL_ESTATE';

type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH';

interface Investment {
  id: string;
  type: InvestmentType;
  name: string;
  fundHouse?: string | null;
  category?: string | null;
  units: number;
  avgBuyPrice: number;
  currentNav: number;
  investedAmount: number;
  currentValue: number;
  currency: Currency;
  investedAmountInr: number;
  currentValueInr: number;
  risk: RiskLevel;
  expenseRatio?: number | null;
  interestRate?: number | null;
  areaSqft?: number | null;
  rentalYieldPct?: number | null;
  startDate?: string | null;
  maturityDate?: string | null;
  targetAllocationPct?: number | null;
  goalId?: string | null;
  goal?: { id: string; name: string } | null;
  absoluteReturn: number;
  absoluteReturnPct: number;
  xirr: number | null;
  allocationPct: number;
  user?: { id: string; name: string };
}

interface InvestmentTxn {
  id: string;
  type: 'BUY' | 'SELL' | 'DIVIDEND' | 'INTEREST';
  date: string;
  amount: number;
  units?: number | null;
  nav?: number | null;
}

interface InvestmentDetail extends Investment {
  transactions: InvestmentTxn[];
}

interface InvestmentSummary {
  totalInvested: number;
  totalCurrent: number;
  totalReturnPct: number;
  xirr: number | null;
  allocation: Array<{ type: string; label: string; value: number; pct: number; targetPct: number | null }>;
  topPerformers: Array<{ id: string; name: string }>;
  underperformers: Array<{ id: string; name: string }>;
}

interface Sip {
  id: string;
  name: string;
  amount: number;
  currency: Currency;
  amountInr: number;
  dayOfMonth: number;
  stepUpPct: number;
  active: boolean;
  investmentId?: string | null;
  investment?: { id: string; name: string } | null;
  nextDate: string;
  user?: { id: string; name: string };
}

interface SipSummary {
  monthlyTotal: number;
  active: number;
  upcoming: Array<{ id: string; name: string; amount: number; nextDate: string }>;
}

interface GoalOption {
  id: string;
  name: string;
}

// ─── Constants ───

const TYPE_LABELS: Record<InvestmentType, string> = {
  MUTUAL_FUND: 'Mutual Fund',
  STOCK: 'Stock',
  ETF: 'ETF',
  GOLD: 'Gold',
  BOND: 'Bond',
  LIQUID_FUND: 'Liquid Fund',
  DEBT_FUND: 'Debt Fund',
  PPF: 'PPF',
  EPF: 'EPF',
  NPS: 'NPS',
  FIXED_DEPOSIT: 'Fixed Deposit',
  RECURRING_DEPOSIT: 'Recurring Deposit',
  REAL_ESTATE: 'Real Estate',
};

const INVESTMENT_TYPES = Object.keys(TYPE_LABELS) as InvestmentType[];
const RISK_LEVELS: RiskLevel[] = ['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'];
const TXN_TYPES = ['BUY', 'SELL', 'DIVIDEND', 'INTEREST'] as const;

const RISK_BADGE: Record<RiskLevel, 'good' | 'default' | 'serious' | 'critical'> = {
  LOW: 'good',
  MODERATE: 'default',
  HIGH: 'serious',
  VERY_HIGH: 'critical',
};

function returnClass(value: number | null | undefined) {
  return (value ?? 0) >= 0 ? 'text-[var(--delta-up)]' : 'text-status-critical';
}

/** '' → undefined, else Number */
function num(value: string): number | undefined {
  return value === '' ? undefined : Number(value);
}

/** Compact for INR, full formatMoney otherwise (no compact notation for AED/USD). */
function formatNativeCompact(value: number | null | undefined, currency: Currency): string {
  return currency === 'INR' ? formatINRCompact(value) : formatMoney(value, currency);
}

// ─── Investment form ───

const EMPTY_INVESTMENT_FORM = {
  type: 'MUTUAL_FUND' as InvestmentType,
  currency: 'INR' as Currency,
  name: '',
  fundHouse: '',
  category: '',
  units: '',
  avgBuyPrice: '',
  currentNav: '',
  investedAmount: '',
  currentValue: '',
  risk: 'MODERATE' as RiskLevel,
  expenseRatio: '',
  interestRate: '',
  areaSqft: '',
  rentalYieldPct: '',
  startDate: '',
  maturityDate: '',
  targetAllocationPct: '',
  goalId: '',
};

type InvestmentForm = typeof EMPTY_INVESTMENT_FORM;

function investmentToForm(inv: Investment): InvestmentForm {
  return {
    type: inv.type,
    currency: inv.currency,
    name: inv.name,
    fundHouse: inv.fundHouse ?? '',
    category: inv.category ?? '',
    units: inv.units ? String(inv.units) : '',
    avgBuyPrice: inv.avgBuyPrice ? String(inv.avgBuyPrice) : '',
    currentNav: inv.currentNav ? String(inv.currentNav) : '',
    investedAmount: String(inv.investedAmount ?? 0),
    currentValue: String(inv.currentValue ?? 0),
    risk: inv.risk,
    expenseRatio: inv.expenseRatio != null ? String(inv.expenseRatio) : '',
    interestRate: inv.interestRate != null ? String(inv.interestRate) : '',
    areaSqft: inv.areaSqft != null ? String(inv.areaSqft) : '',
    rentalYieldPct: inv.rentalYieldPct != null ? String(inv.rentalYieldPct) : '',
    startDate: inv.startDate ? inv.startDate.slice(0, 10) : '',
    maturityDate: inv.maturityDate ? inv.maturityDate.slice(0, 10) : '',
    targetAllocationPct: inv.targetAllocationPct != null ? String(inv.targetAllocationPct) : '',
    goalId: inv.goalId ?? '',
  };
}

function formToBody(form: InvestmentForm) {
  return {
    type: form.type,
    currency: form.currency,
    name: form.name,
    fundHouse: form.fundHouse || undefined,
    category: form.category || undefined,
    units: num(form.units),
    avgBuyPrice: num(form.avgBuyPrice),
    currentNav: num(form.currentNav),
    investedAmount: Number(form.investedAmount || 0),
    currentValue: Number(form.currentValue || 0),
    risk: form.risk,
    expenseRatio: num(form.expenseRatio),
    interestRate: num(form.interestRate),
    areaSqft: num(form.areaSqft),
    rentalYieldPct: num(form.rentalYieldPct),
    startDate: form.startDate || undefined,
    maturityDate: form.maturityDate || undefined,
    targetAllocationPct: num(form.targetAllocationPct),
    goalId: form.goalId || undefined,
  };
}

// ─── Page ───

export default function InvestmentsPage() {
  const [tab, setTab] = useState<'portfolio' | 'sips'>('portfolio');

  return (
    <div>
      <PageHeader
        title="Investments"
        subtitle="Portfolio, returns and systematic investment plans"
        actions={
          <Tabs
            tabs={[
              { value: 'portfolio', label: 'Portfolio' },
              { value: 'sips', label: 'SIPs' },
            ]}
            value={tab}
            onChange={setTab}
          />
        }
      />
      {tab === 'portfolio' ? <PortfolioTab /> : <SipsTab />}
    </div>
  );
}

// ─── Portfolio tab ───

function PortfolioTab() {
  const [typeFilter, setTypeFilter] = useState('');
  const { data: investments, isLoading } = useScopedQuery<Investment[]>(
    ['investments', 'list', typeFilter || 'all'],
    typeFilter ? `/investments?type=${typeFilter}` : '/investments',
  );
  const { data: summary } = useScopedQuery<InvestmentSummary>(['investments', 'summary'], '/investments/summary');
  const { data: goals } = useScopedQuery<GoalOption[]>(['goals'], '/goals');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Investment | null>(null);
  const [form, setForm] = useState<InvestmentForm>(EMPTY_INVESTMENT_FORM);

  const save = useInvalidatingMutation(
    (payload: InvestmentForm) =>
      editing ? api.patch(`/investments/${editing.id}`, formToBody(payload)) : api.post('/investments', formToBody(payload)),
    [['investments'], ['dashboard']],
    () => setFormOpen(false),
  );

  const remove = useInvalidatingMutation(
    (id: string) => api.delete(`/investments/${id}`),
    [['investments'], ['dashboard']],
    () => setSelectedId(null),
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_INVESTMENT_FORM);
    setFormOpen(true);
  };

  const openEdit = (inv: Investment) => {
    setEditing(inv);
    setForm(investmentToForm(inv));
    setSelectedId(null);
    setFormOpen(true);
  };

  if (isLoading) return <PageSkeleton />;

  return (
    <div>
      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total invested" value={formatINRCompact(summary?.totalInvested)} icon={<IndianRupee size={15} />} />
        <StatCard label="Current value" value={formatINRCompact(summary?.totalCurrent)} icon={<TrendingUp size={15} />} />
        <StatCard
          label="Overall return"
          value={<span className={returnClass(summary?.totalReturnPct)}>{formatPct(summary?.totalReturnPct)}</span>}
          sub={summary ? `${formatINRCompact(summary.totalCurrent - summary.totalInvested)} gain` : undefined}
        />
        <StatCard
          label="XIRR"
          value={
            summary?.xirr != null ? <span className={returnClass(summary.xirr)}>{formatPct(summary.xirr)}</span> : '—'
          }
          sub="annualized"
        />
      </div>

      {!!summary?.allocation?.length && (
        <Card className="mb-5">
          <CardHeader>
            <div>
              <CardTitle>Allocation vs target</CardTitle>
              <p className="text-xs text-muted-ink">Actual share of portfolio against your target mix</p>
            </div>
          </CardHeader>
          <div className="space-y-3">
            {summary.allocation.map((a, i) => (
              <div key={a.type}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-secondary-ink">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
                    {a.label}
                  </span>
                  <span className="text-muted-ink">
                    <span className="font-medium text-foreground">{formatPct(a.pct)}</span>
                    {a.targetPct != null ? ` / target ${formatPct(a.targetPct)}` : ''} · {formatINRCompact(a.value)}
                  </span>
                </div>
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-foreground/8">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, a.pct)}%`, background: SERIES_COLORS[i % SERIES_COLORS.length] }}
                  />
                  {a.targetPct != null && (
                    <div
                      className="absolute inset-y-0 w-0.5 bg-foreground/60"
                      style={{ left: `${Math.min(100, a.targetPct)}%` }}
                      title={`Target ${formatPct(a.targetPct)}`}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="h-9 w-52 text-xs">
          <option value="">All types</option>
          {INVESTMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
        <Button onClick={openCreate}>
          <Plus size={15} /> Add investment
        </Button>
      </div>

      {!investments?.length ? (
        <EmptyState
          title={typeFilter ? `No ${TYPE_LABELS[typeFilter as InvestmentType]} investments` : 'No investments yet'}
          hint="Add your first investment to start tracking returns."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AnimatedList>
            {investments.map((inv) => (
              <motion.div key={inv.id} variants={listItem}>
                <Card
                  className="flex h-full cursor-pointer flex-col gap-3 transition-transform duration-200 hover:-translate-y-0.5"
                  onClick={() => setSelectedId(inv.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedId(inv.id)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold">{inv.name}</h3>
                      <p className="truncate text-xs text-muted-ink">
                        {[inv.fundHouse, inv.category, inv.user?.name].filter(Boolean).join(' · ') || TYPE_LABELS[inv.type]}
                      </p>
                    </div>
                    <Badge variant="primary" className="shrink-0">
                      {TYPE_LABELS[inv.type]}
                    </Badge>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs text-muted-ink">{formatNativeCompact(inv.investedAmount, inv.currency)} →</span>
                    <span className="text-xl font-semibold tracking-tight">{formatNativeCompact(inv.currentValue, inv.currency)}</span>
                  </div>
                  {inv.currency !== 'INR' && (
                    <p className="text-xs text-muted-ink">≈ {formatINRCompact(inv.currentValueInr)}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className={cn('font-medium', returnClass(inv.absoluteReturnPct))}>
                      {inv.absoluteReturnPct >= 0 ? '+' : ''}
                      {formatPct(inv.absoluteReturnPct)}
                    </span>
                    {inv.xirr != null && (
                      <span className="text-muted-ink">
                        XIRR <span className={cn('font-medium', returnClass(inv.xirr))}>{formatPct(inv.xirr)}</span>
                      </span>
                    )}
                    <span className="text-muted-ink">{formatPct(inv.allocationPct)} of portfolio</span>
                  </div>
                  <div className="mt-auto flex flex-wrap gap-1.5">
                    <Badge variant={RISK_BADGE[inv.risk]}>{inv.risk.replace('_', ' ')} risk</Badge>
                    {inv.currency !== 'INR' && <Badge variant="outline">{inv.currency}</Badge>}
                    {inv.type === 'REAL_ESTATE' && inv.areaSqft != null && (
                      <Badge variant="outline">{Number(inv.areaSqft).toLocaleString('en-IN', { maximumFractionDigits: 2 })} sqft</Badge>
                    )}
                    {inv.type === 'REAL_ESTATE' && inv.rentalYieldPct != null && (
                      <Badge variant="good">{formatPct(inv.rentalYieldPct)} yield</Badge>
                    )}
                    {inv.goal && (
                      <Badge variant="outline">
                        <Target size={11} /> {inv.goal.name}
                      </Badge>
                    )}
                  </div>
                </Card>
              </motion.div>
            ))}
          </AnimatedList>
        </div>
      )}

      <InvestmentDetailDialog
        investmentId={selectedId}
        onClose={() => setSelectedId(null)}
        onEdit={openEdit}
        onDelete={(inv) => {
          if (window.confirm(`Delete ${inv.name}? This removes its transactions too.`)) remove.mutate(inv.id);
        }}
      />

      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit investment' : 'Add investment'}
        className="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as InvestmentType })}>
                {INVESTMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Currency">
              <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value as Currency })}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Name" className="col-span-2">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Nifty 50 Index Fund" />
            </Field>
            <Field label="Fund house">
              <Input value={form.fundHouse} onChange={(e) => setForm({ ...form, fundHouse: e.target.value })} placeholder="UTI" />
            </Field>
            <Field label="Category">
              <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Large Cap" />
            </Field>
            <Field label="Risk">
              <Select value={form.risk} onChange={(e) => setForm({ ...form, risk: e.target.value as RiskLevel })}>
                {RISK_LEVELS.map((r) => (
                  <option key={r} value={r}>
                    {r.replace('_', ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Invested amount">
              <Input type="number" min={0} step="any" value={form.investedAmount} onChange={(e) => setForm({ ...form, investedAmount: e.target.value })} required />
            </Field>
            <Field label="Current value">
              <Input type="number" min={0} step="any" value={form.currentValue} onChange={(e) => setForm({ ...form, currentValue: e.target.value })} required />
            </Field>
            <Field label="Units">
              <Input type="number" min={0} step="any" value={form.units} onChange={(e) => setForm({ ...form, units: e.target.value })} />
            </Field>
            <Field label="Avg buy price">
              <Input type="number" min={0} step="any" value={form.avgBuyPrice} onChange={(e) => setForm({ ...form, avgBuyPrice: e.target.value })} />
            </Field>
            <Field label="Current NAV">
              <Input type="number" min={0} step="any" value={form.currentNav} onChange={(e) => setForm({ ...form, currentNav: e.target.value })} />
            </Field>
            <Field label="Expense ratio (%)">
              <Input type="number" min={0} step="0.01" value={form.expenseRatio} onChange={(e) => setForm({ ...form, expenseRatio: e.target.value })} />
            </Field>
            <Field label="Interest rate (% p.a.)">
              <Input type="number" min={0} step="0.1" value={form.interestRate} onChange={(e) => setForm({ ...form, interestRate: e.target.value })} />
            </Field>
            {form.type === 'REAL_ESTATE' && (
              <>
                <Field label="Own area (sqft)">
                  <Input type="number" min={0} step="any" value={form.areaSqft} onChange={(e) => setForm({ ...form, areaSqft: e.target.value })} placeholder="219.82" />
                </Field>
                <Field label="Gross rental yield (%)">
                  <Input type="number" min={0} max={100} step="0.1" value={form.rentalYieldPct} onChange={(e) => setForm({ ...form, rentalYieldPct: e.target.value })} placeholder="9.1" />
                </Field>
              </>
            )}
            <Field label="Target allocation (%)">
              <Input type="number" min={0} max={100} step="0.5" value={form.targetAllocationPct} onChange={(e) => setForm({ ...form, targetAllocationPct: e.target.value })} />
            </Field>
            <Field label="Start date">
              <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <Field label="Maturity date">
              <Input type="date" value={form.maturityDate} onChange={(e) => setForm({ ...form, maturityDate: e.target.value })} />
            </Field>
            <Field label="Linked goal">
              <Select value={form.goalId} onChange={(e) => setForm({ ...form, goalId: e.target.value })}>
                <option value="">None</option>
                {goals?.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {save.isError && <p className="text-xs text-status-critical">{(save.error as Error).message}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

// ─── Investment detail dialog ───

const EMPTY_TXN_FORM = { type: 'BUY' as (typeof TXN_TYPES)[number], date: '', amount: '', units: '', nav: '' };

function InvestmentDetailDialog({
  investmentId,
  onClose,
  onEdit,
  onDelete,
}: {
  investmentId: string | null;
  onClose: () => void;
  onEdit: (inv: Investment) => void;
  onDelete: (inv: Investment) => void;
}) {
  const { data: detail, isLoading } = useApiQuery<InvestmentDetail>(
    ['investments', 'detail', investmentId ?? 'none'],
    `/investments/${investmentId}`,
    !!investmentId,
  );
  const [txnForm, setTxnForm] = useState(EMPTY_TXN_FORM);

  const addTxn = useInvalidatingMutation(
    (payload: typeof EMPTY_TXN_FORM) =>
      api.post(`/investments/${investmentId}/transactions`, {
        type: payload.type,
        date: payload.date,
        amount: Number(payload.amount || 0),
        units: num(payload.units),
        nav: num(payload.nav),
      }),
    [['investments'], ['dashboard']],
    () => setTxnForm(EMPTY_TXN_FORM),
  );

  const deleteTxn = useInvalidatingMutation(
    (txnId: string) => api.delete(`/investments/${investmentId}/transactions/${txnId}`),
    [['investments'], ['dashboard']],
  );

  const fields: Array<[string, string]> = detail
    ? [
        ['Type', TYPE_LABELS[detail.type]],
        ['Units', detail.units ? detail.units.toLocaleString('en-IN') : '—'],
        ['Avg buy price', detail.avgBuyPrice ? formatMoney(detail.avgBuyPrice, detail.currency) : '—'],
        ['Current NAV', detail.currentNav ? formatMoney(detail.currentNav, detail.currency) : '—'],
        ['Expense ratio', detail.expenseRatio != null ? formatPct(detail.expenseRatio, 2) : '—'],
        ['Interest rate', detail.interestRate != null ? `${formatPct(detail.interestRate)} p.a.` : '—'],
        ...(detail.type === 'REAL_ESTATE'
          ? ([
              ['Own area', detail.areaSqft != null ? `${Number(detail.areaSqft).toLocaleString('en-IN', { maximumFractionDigits: 2 })} sqft` : '—'],
              ['Gross rental yield', detail.rentalYieldPct != null ? formatPct(detail.rentalYieldPct) : '—'],
            ] as Array<[string, string]>)
          : []),
        ['Start date', formatDate(detail.startDate)],
        ['Maturity date', formatDate(detail.maturityDate)],
        ['Target allocation', detail.targetAllocationPct != null ? formatPct(detail.targetAllocationPct) : '—'],
        ['Portfolio share', formatPct(detail.allocationPct)],
      ]
    : [];

  return (
    <Dialog open={!!investmentId} onClose={onClose} title={detail?.name ?? 'Investment'} className="max-w-2xl">
      {isLoading || !detail ? (
        <div className="space-y-3">
          <div className="h-24 animate-pulse rounded-xl bg-foreground/8" />
          <div className="h-40 animate-pulse rounded-xl bg-foreground/8" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="primary">{TYPE_LABELS[detail.type]}</Badge>
              <Badge variant={RISK_BADGE[detail.risk]}>{detail.risk.replace('_', ' ')} risk</Badge>
              {detail.goal && (
                <Badge variant="outline">
                  <Target size={11} /> {detail.goal.name}
                </Badge>
              )}
            </div>
            <div className="flex gap-1.5">
              <Button variant="outline" size="sm" onClick={() => onEdit(detail)}>
                <Pencil size={13} /> Edit
              </Button>
              <Button variant="destructive" size="sm" onClick={() => onDelete(detail)}>
                <Trash2 size={13} /> Delete
              </Button>
            </div>
          </div>

          <div className="glass rounded-xl p-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-xs text-muted-ink">{formatMoney(detail.investedAmount, detail.currency)} invested →</span>
              <span className="text-2xl font-semibold tracking-tight">{formatMoney(detail.currentValue, detail.currency)}</span>
              {detail.currency !== 'INR' && (
                <span className="text-xs text-muted-ink">≈ {formatINR(detail.currentValueInr)}</span>
              )}
              <span className={cn('text-sm font-medium', returnClass(detail.absoluteReturnPct))}>
                {detail.absoluteReturnPct >= 0 ? '+' : ''}
                {formatPct(detail.absoluteReturnPct)}
              </span>
              {detail.xirr != null && (
                <span className="text-xs text-muted-ink">
                  XIRR <span className={cn('font-medium', returnClass(detail.xirr))}>{formatPct(detail.xirr)}</span>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            {fields.map(([label, value]) => (
              <div key={label}>
                <p className="text-[10px] uppercase tracking-wide text-muted-ink">{label}</p>
                <p className="text-xs font-medium">{value}</p>
              </div>
            ))}
          </div>

          <div>
            <h4 className="mb-2 text-xs font-semibold text-secondary-ink">Transactions</h4>
            {detail.transactions.length ? (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted-ink">
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium">Type</th>
                      <th className="px-3 py-2 text-right font-medium">Amount</th>
                      <th className="px-3 py-2 text-right font-medium">Units</th>
                      <th className="px-3 py-2" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {detail.transactions.map((t) => (
                      <tr key={t.id} className="border-b border-border/50 last:border-0">
                        <td className="px-3 py-2">{formatDate(t.date)}</td>
                        <td className="px-3 py-2">
                          <Badge variant={t.type === 'SELL' ? 'serious' : 'default'}>{t.type}</Badge>
                        </td>
                        <td className="px-3 py-2 text-right font-medium">{formatMoney(t.amount, detail.currency)}</td>
                        <td className="px-3 py-2 text-right text-muted-ink">{t.units != null ? t.units.toLocaleString('en-IN') : '—'}</td>
                        <td className="px-2 py-2 text-right">
                          <button
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Delete this ${t.type} of ${formatMoney(t.amount, detail.currency)}?${
                                    t.type === 'BUY' || t.type === 'SELL'
                                      ? ' Invested amount, current value and units will be adjusted back.'
                                      : ''
                                  }`,
                                )
                              )
                                deleteTxn.mutate(t.id);
                            }}
                            disabled={deleteTxn.isPending}
                            className="rounded-lg p-1 text-muted-ink hover:bg-foreground/5 hover:text-status-critical disabled:opacity-50"
                            aria-label="Delete transaction"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-muted-ink">No transactions recorded yet.</p>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              addTxn.mutate(txnForm);
            }}
            className="space-y-2 rounded-xl border border-border p-3"
          >
            <h4 className="text-xs font-semibold text-secondary-ink">Add transaction</h4>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Select value={txnForm.type} onChange={(e) => setTxnForm({ ...txnForm, type: e.target.value as (typeof TXN_TYPES)[number] })} className="h-9 text-xs">
                {TXN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
              <Input type="date" value={txnForm.date} onChange={(e) => setTxnForm({ ...txnForm, date: e.target.value })} required className="h-9 text-xs" />
              <Input type="number" min={0} step="any" placeholder="Amount" value={txnForm.amount} onChange={(e) => setTxnForm({ ...txnForm, amount: e.target.value })} required className="h-9 text-xs" />
              <Input type="number" min={0} step="any" placeholder="Units" value={txnForm.units} onChange={(e) => setTxnForm({ ...txnForm, units: e.target.value })} className="h-9 text-xs" />
              <Input type="number" min={0} step="any" placeholder="NAV" value={txnForm.nav} onChange={(e) => setTxnForm({ ...txnForm, nav: e.target.value })} className="h-9 text-xs" />
            </div>
            {addTxn.isError && <p className="text-xs text-status-critical">{(addTxn.error as Error).message}</p>}
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={addTxn.isPending}>
                {addTxn.isPending ? 'Adding…' : 'Add transaction'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </Dialog>
  );
}

// ─── SIPs tab ───

const EMPTY_SIP_FORM = { name: '', amount: '', currency: 'INR' as Currency, dayOfMonth: '5', stepUpPct: '', investmentId: '', active: true };

type SipForm = typeof EMPTY_SIP_FORM;

function SipsTab() {
  const { data: sips, isLoading } = useScopedQuery<Sip[]>(['sips'], '/sips');
  const { data: summary } = useScopedQuery<SipSummary>(['sips', 'summary'], '/sips/summary');
  const { data: investments } = useScopedQuery<Investment[]>(['investments', 'list', 'all'], '/investments');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Sip | null>(null);
  const [form, setForm] = useState<SipForm>(EMPTY_SIP_FORM);

  const save = useInvalidatingMutation(
    (payload: SipForm) => {
      const body = {
        name: payload.name,
        amount: Number(payload.amount || 0),
        currency: payload.currency,
        dayOfMonth: Number(payload.dayOfMonth || 1),
        stepUpPct: num(payload.stepUpPct),
        investmentId: payload.investmentId || undefined,
        active: payload.active,
      };
      return editing ? api.patch(`/sips/${editing.id}`, body) : api.post('/sips', body);
    },
    [['sips'], ['dashboard']],
    () => setDialogOpen(false),
  );

  const toggle = useInvalidatingMutation(
    ({ id, active }: { id: string; active: boolean }) => api.patch(`/sips/${id}`, { active }),
    [['sips'], ['dashboard']],
  );

  const remove = useInvalidatingMutation((id: string) => api.delete(`/sips/${id}`), [['sips'], ['dashboard']]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_SIP_FORM);
    setDialogOpen(true);
  };

  const openEdit = (sip: Sip) => {
    setEditing(sip);
    setForm({
      name: sip.name,
      amount: String(sip.amount),
      currency: sip.currency,
      dayOfMonth: String(sip.dayOfMonth),
      stepUpPct: sip.stepUpPct ? String(sip.stepUpPct) : '',
      investmentId: sip.investmentId ?? '',
      active: sip.active,
    });
    setDialogOpen(true);
  };

  if (isLoading) return <PageSkeleton />;

  const nextUpcoming = summary?.upcoming?.[0];

  return (
    <div>
      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Monthly SIP total (₹)" value={formatINRCompact(summary?.monthlyTotal)} icon={<Repeat size={15} />} />
        <StatCard label="Active SIPs" value={summary?.active ?? 0} sub={`${sips?.length ?? 0} total`} />
        <StatCard
          label="Next installment"
          value={nextUpcoming ? formatINRCompact(nextUpcoming.amount) : '—'}
          icon={<CalendarClock size={15} />}
          sub={nextUpcoming ? `${nextUpcoming.name} · ${formatDate(nextUpcoming.nextDate)}` : 'nothing scheduled'}
        />
      </div>

      <div className="mb-4 flex justify-end">
        <Button onClick={openCreate}>
          <Plus size={15} /> Add SIP
        </Button>
      </div>

      {!sips?.length ? (
        <EmptyState title="No SIPs yet" hint="Set up a systematic investment plan to automate investing." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AnimatedList>
            {sips.map((sip) => (
              <motion.div key={sip.id} variants={listItem}>
                <Card className={cn('flex h-full flex-col gap-3', !sip.active && 'opacity-60')}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold">{sip.name}</h3>
                      <p className="text-xs text-muted-ink">
                        Day {sip.dayOfMonth} of every month
                        {sip.user ? ` · ${sip.user.name}` : ''}
                      </p>
                    </div>
                    <button
                      onClick={() => toggle.mutate({ id: sip.id, active: !sip.active })}
                      role="switch"
                      aria-checked={sip.active}
                      aria-label={sip.active ? 'Pause SIP' : 'Activate SIP'}
                      className={cn(
                        'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                        sip.active ? 'bg-primary' : 'bg-foreground/15',
                      )}
                    >
                      <span
                        className={cn(
                          'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all',
                          sip.active ? 'left-[18px]' : 'left-0.5',
                        )}
                      />
                    </button>
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-semibold tracking-tight">{formatMoney(sip.amount, sip.currency)}</span>
                    <span className="text-xs text-muted-ink">/month</span>
                  </div>
                  {sip.currency !== 'INR' && (
                    <p className="text-xs text-muted-ink">≈ {formatINR(sip.amountInr)}/mo</p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={sip.active ? 'good' : 'default'}>{sip.active ? 'Active' : 'Paused'}</Badge>
                    {sip.currency !== 'INR' && <Badge variant="outline">{sip.currency}</Badge>}
                    <Badge>
                      <CalendarClock size={11} /> next {formatDate(sip.nextDate)}
                    </Badge>
                    {sip.stepUpPct > 0 && (
                      <Badge variant="primary">
                        <Percent size={11} /> {formatPct(sip.stepUpPct, 0)} yearly step-up
                      </Badge>
                    )}
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2">
                    {sip.investment ? (
                      <span className="flex min-w-0 items-center gap-1 text-xs text-muted-ink">
                        <Link2 size={12} className="shrink-0" />
                        <span className="truncate">{sip.investment.name}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-muted-ink">Not linked to an investment</span>
                    )}
                    <div className="flex shrink-0 gap-1">
                      <button onClick={() => openEdit(sip)} className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5" aria-label="Edit">
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Delete SIP "${sip.name}"?`)) remove.mutate(sip.id);
                        }}
                        className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-status-critical"
                        aria-label="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </Card>
              </motion.div>
            ))}
          </AnimatedList>
        </div>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? 'Edit SIP' : 'Add SIP'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name" className="col-span-2">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Nifty 50 monthly SIP" />
            </Field>
            <Field label="Amount (/month)">
              <Input type="number" min={0} step="any" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
            </Field>
            <Field label="Currency">
              <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value as Currency })}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Day of month">
              <Input type="number" min={1} max={28} value={form.dayOfMonth} onChange={(e) => setForm({ ...form, dayOfMonth: e.target.value })} required />
            </Field>
            <Field label="Annual step-up (%)">
              <Input type="number" min={0} step="0.5" value={form.stepUpPct} onChange={(e) => setForm({ ...form, stepUpPct: e.target.value })} />
            </Field>
            <Field label="Linked investment">
              <Select value={form.investmentId} onChange={(e) => setForm({ ...form, investmentId: e.target.value })}>
                <option value="">None</option>
                {investments?.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-secondary-ink">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
            Active
          </label>
          {save.isError && <p className="text-xs text-status-critical">{(save.error as Error).message}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
