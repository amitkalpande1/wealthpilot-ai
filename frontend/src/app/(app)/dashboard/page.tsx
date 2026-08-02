'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Bell,
  Flame,
  Landmark,
  ListChecks,
  PiggyBank,
  Receipt,
  Repeat,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useScopedQuery } from '@/lib/hooks';
import { formatDate, formatINR, formatINRCompact, formatMonth, formatPct, SERIES_COLORS } from '@/lib/format';
import { PageHeader, AnimatedList, listItem } from '@/components/layout/page-header';
import { Card, CardHeader, CardTitle, StatCard } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

// ─── Types (per docs/API-CONTRACT.md → GET /dashboard) ───

interface HealthFactor {
  name: string;
  score: number;
  max: number;
  note: string;
}

interface DashboardData {
  netWorth: number;
  cash: number;
  bankBalance: number;
  emergencyFund: { current: number; target: number; months: number };
  assets: Record<string, number>;
  liabilities: { loans: number; creditCards: number };
  insuranceCover: { life: number; health: number };
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlySavings: number;
  monthlyInvestment: number;
  savingsRate: number;
  healthScore: { score: number; grade: string; factors: HealthFactor[] };
  tasks: {
    pending: number;
    overdue: number;
    completed: number;
    upcoming: Array<{ id: string; title: string; dueDate?: string | null }>;
  };
  upcomingSips: Array<{ id: string; name: string; amount: number; nextDate: string }>;
  upcomingRenewals: Array<{ id: string; provider: string; type: string; renewalDate: string; premium: number }>;
  taxDue: number;
  allocation: Array<{ type: string; label: string; value: number; pct: number }>;
  netWorthHistory: Array<{ date: string; netWorth: number }>;
  yearlyGrowthPct: number;
  projectedWealth: Array<{ year: number; value: number }>;
  fire: { fireNumber: number; progressPct: number };
  retirement: { targetCorpus: number; projectedCorpus: number; progressPct: number; onTrack: boolean };
  goals: Array<{ id: string; name: string; completionPct: number; onTrack: boolean }>;
  aiSuggestions: Array<{ id: string; title: string; detail: string; severity: 'info' | 'warning' | 'critical'; category: string }>;
  recentActivity: Array<{ date: string; type: string; title: string }>;
  alerts: Array<{ id: string; title: string; message: string; createdAt?: string }>;
}

interface ProjectionPoint {
  year: number;
  invested: number;
  value: number;
}

const TOOLTIP_STYLE = {
  background: 'var(--surface)',
  border: '1px solid var(--hairline)',
  borderRadius: 12,
} as const;

const MAX_PIE_SLICES = 6;

function severityBadge(severity: 'info' | 'warning' | 'critical') {
  if (severity === 'critical') return 'critical' as const;
  if (severity === 'warning') return 'warning' as const;
  return 'default' as const;
}

function gradeBadge(grade: string) {
  const g = grade.trim().charAt(0).toUpperCase();
  if (g === 'A') return 'good' as const;
  if (g === 'B') return 'primary' as const;
  if (g === 'C') return 'warning' as const;
  return 'critical' as const;
}

function factorColor(score: number, max: number) {
  const ratio = max > 0 ? score / max : 0;
  if (ratio >= 0.7) return 'var(--status-good)';
  if (ratio >= 0.4) return 'var(--status-warning)';
  return 'var(--status-critical)';
}

export default function DashboardPage() {
  const { data, isLoading } = useScopedQuery<DashboardData>(['dashboard'], '/dashboard');
  const { data: projection } = useScopedQuery<ProjectionPoint[]>(
    ['analytics', 'projection'],
    '/analytics/projection?years=20',
  );

  if (isLoading || !data) return <PageSkeleton />;

  // Donut: cap at 6 visible slices, fold the rest into "Other".
  const sortedAllocation = [...data.allocation].filter((a) => a.value > 0).sort((a, b) => b.value - a.value);
  const visibleSlices = sortedAllocation.slice(0, MAX_PIE_SLICES);
  const foldedSlices = sortedAllocation.slice(MAX_PIE_SLICES);
  const allocationSlices = foldedSlices.length
    ? [
        ...visibleSlices,
        {
          type: 'OTHER',
          label: 'Other',
          value: foldedSlices.reduce((s, a) => s + a.value, 0),
          pct: foldedSlices.reduce((s, a) => s + a.pct, 0),
        },
      ]
    : visibleSlices;

  // Projection: prefer analytics (invested + value); fall back to dashboard payload (value only).
  const hasInvestedSeries = Boolean(projection?.length);
  const projectionData: Array<{ year: number; invested?: number; value: number }> =
    projection?.length ? projection : data.projectedWealth;

  // Upcoming: merge SIPs, renewals and tax due into one dated list.
  const upcoming: Array<{ key: string; icon: React.ReactNode; title: string; sub: string; amount: number; date: string | null }> = [
    ...data.upcomingSips.map((s) => ({
      key: `sip-${s.id}`,
      icon: <Repeat size={14} className="text-primary" />,
      title: s.name,
      sub: 'SIP installment',
      amount: s.amount,
      date: s.nextDate as string | null,
    })),
    ...data.upcomingRenewals.map((r) => ({
      key: `renewal-${r.id}`,
      icon: <ShieldCheck size={14} className="text-secondary-ink" />,
      title: r.provider,
      sub: `${r.type} renewal`,
      amount: r.premium,
      date: r.renewalDate as string | null,
    })),
    ...(data.taxDue > 0
      ? [
          {
            key: 'tax-due',
            icon: <Receipt size={14} className="text-status-serious" />,
            title: 'Advance tax due',
            sub: 'This financial year',
            amount: data.taxDue,
            date: null,
          },
        ]
      : []),
  ].sort((a, b) => {
    if (!a.date) return 1;
    if (!b.date) return -1;
    return new Date(a.date).getTime() - new Date(b.date).getTime();
  });

  const emergencyPct = data.emergencyFund.target > 0 ? (data.emergencyFund.current / data.emergencyFund.target) * 100 : 0;

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Your complete financial picture at a glance · All values in ₹" />

      {/* ── KPI row ── */}
      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AnimatedList>
          <motion.div variants={listItem}>
            <StatCard
              label="Net worth"
              value={formatINRCompact(data.netWorth)}
              icon={<Wallet size={15} />}
              delta={`${data.yearlyGrowthPct >= 0 ? '+' : ''}${formatPct(data.yearlyGrowthPct)} YoY`}
              deltaGood={data.yearlyGrowthPct >= 0}
            />
          </motion.div>
          <motion.div variants={listItem}>
            <StatCard label="Bank balance" value={formatINRCompact(data.bankBalance)} icon={<Landmark size={15} />} sub="across all accounts" />
          </motion.div>
          <motion.div variants={listItem}>
            <StatCard
              label="Monthly savings"
              value={formatINRCompact(data.monthlySavings)}
              icon={<PiggyBank size={15} />}
              sub={`${formatPct(data.savingsRate)} savings rate`}
            />
          </motion.div>
          <motion.div variants={listItem}>
            <StatCard
              label="Monthly investment"
              value={formatINRCompact(data.monthlyInvestment)}
              icon={<TrendingUp size={15} />}
              sub="active SIP total"
            />
          </motion.div>
        </AnimatedList>
      </div>

      {/* ── Health row ── */}
      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AnimatedList>
          <motion.div variants={listItem}>
            <Card className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-secondary-ink">Emergency fund</span>
                <ShieldCheck size={15} className="text-muted-ink" />
              </div>
              <span className="text-2xl font-semibold tracking-tight">{formatINRCompact(data.emergencyFund.current)}</span>
              <Progress value={emergencyPct} color={emergencyPct >= 100 ? 'var(--status-good)' : 'var(--primary)'} />
              <p className="text-xs text-muted-ink">
                {data.emergencyFund.months.toFixed(1)} months of expenses · target {formatINRCompact(data.emergencyFund.target)}
              </p>
            </Card>
          </motion.div>

          <motion.div variants={listItem}>
            <Card className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-secondary-ink">Financial health</span>
                <Badge variant={gradeBadge(data.healthScore.grade)}>Grade {data.healthScore.grade}</Badge>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-semibold tracking-tight">{Math.round(data.healthScore.score)}</span>
                <span className="text-xs text-muted-ink">/ 100</span>
              </div>
              <div className="space-y-1.5">
                {data.healthScore.factors.map((f) => (
                  <div key={f.name} title={f.note}>
                    <div className="mb-0.5 flex items-center justify-between text-[10px] text-muted-ink">
                      <span className="truncate">{f.name}</span>
                      <span>
                        {Math.round(f.score)}/{f.max}
                      </span>
                    </div>
                    <Progress value={f.max > 0 ? (f.score / f.max) * 100 : 0} color={factorColor(f.score, f.max)} className="h-1" />
                  </div>
                ))}
              </div>
            </Card>
          </motion.div>

          <motion.div variants={listItem}>
            <Card className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-secondary-ink">FIRE progress</span>
                <Flame size={15} className="text-muted-ink" />
              </div>
              <span className="text-2xl font-semibold tracking-tight">{formatPct(data.fire.progressPct)}</span>
              <Progress value={data.fire.progressPct} />
              <p className="text-xs text-muted-ink">FIRE number {formatINRCompact(data.fire.fireNumber)} (25× annual expenses)</p>
            </Card>
          </motion.div>

          <motion.div variants={listItem}>
            <Card className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-secondary-ink">Retirement</span>
                {data.retirement.onTrack ? <Badge variant="good">On track</Badge> : <Badge variant="serious">Off track</Badge>}
              </div>
              <span className="text-2xl font-semibold tracking-tight">{formatINRCompact(data.retirement.projectedCorpus)}</span>
              <Progress
                value={data.retirement.progressPct}
                color={data.retirement.onTrack ? 'var(--primary)' : 'var(--status-serious)'}
              />
              <p className="text-xs text-muted-ink">projected vs {formatINRCompact(data.retirement.targetCorpus)} target corpus</p>
            </Card>
          </motion.div>
        </AnimatedList>
      </div>

      {/* ── Charts + side column ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Net worth history</CardTitle>
                  <p className="text-xs text-muted-ink">How your wealth has compounded</p>
                </div>
              </CardHeader>
              {data.netWorthHistory.length ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.netWorthHistory} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                      <defs>
                        <linearGradient id="netWorthGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.28} />
                          <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(v: string) => formatMonth(v)} minTickGap={28} tickMargin={6} />
                      <YAxis tickFormatter={(v: number) => formatINRCompact(v)} width={64} />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        labelFormatter={(v) => formatMonth(v as string)}
                        formatter={(value) => [formatINR(value as number), 'Net worth']}
                      />
                      <Area
                        type="monotone"
                        dataKey="netWorth"
                        stroke="var(--series-1)"
                        strokeWidth={2}
                        fill="url(#netWorthGradient)"
                        dot={false}
                        activeDot={{ r: 4 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState title="No history yet" hint="Snapshots are recorded as your data grows." />
              )}
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.05 }}>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Projected wealth — next 20 years</CardTitle>
                  <p className="text-xs text-muted-ink">Current corpus + SIPs compounding</p>
                </div>
              </CardHeader>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={projectionData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="year" tickMargin={6} />
                    <YAxis tickFormatter={(v: number) => formatINRCompact(v)} width={64} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value, name) => [formatINR(value as number), name as string]}
                    />
                    {hasInvestedSeries && <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />}
                    {hasInvestedSeries && (
                      <Line
                        type="monotone"
                        name="Invested"
                        dataKey="invested"
                        stroke="var(--series-1)"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4 }}
                      />
                    )}
                    <Line
                      type="monotone"
                      name="Projected value"
                      dataKey="value"
                      stroke="var(--series-3)"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1 }}>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Asset allocation</CardTitle>
                  <p className="text-xs text-muted-ink">Where your money sits today</p>
                </div>
              </CardHeader>
              {allocationSlices.length ? (
                <div className="flex flex-col items-center gap-4 sm:flex-row">
                  <div className="h-52 w-full sm:w-1/2">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={allocationSlices}
                          dataKey="value"
                          nameKey="label"
                          innerRadius="62%"
                          outerRadius="90%"
                          paddingAngle={2}
                          stroke="var(--surface)"
                          strokeWidth={2}
                        >
                          {allocationSlices.map((slice, i) => (
                            <Cell key={slice.type} fill={SERIES_COLORS[i % SERIES_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, name) => [formatINR(value as number), name as string]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="w-full space-y-2 sm:w-1/2">
                    {allocationSlices.map((slice, i) => (
                      <li key={slice.type} className="flex items-center gap-2 text-xs">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }}
                        />
                        <span className="flex-1 truncate text-secondary-ink">{slice.label}</span>
                        <span className="font-medium text-foreground">{formatPct(slice.pct)}</span>
                        <span className="w-16 text-right text-muted-ink">{formatINRCompact(slice.value)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <EmptyState title="No assets tracked yet" hint="Add investments to see your allocation." />
              )}
            </Card>
          </motion.div>
        </div>

        {/* ── Right column ── */}
        <div className="space-y-4">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            <Card>
              <CardHeader className="mb-3">
                <CardTitle className="flex items-center gap-1.5">
                  <Sparkles size={14} className="text-primary" /> AI suggestions
                </CardTitle>
              </CardHeader>
              {data.aiSuggestions.length ? (
                <ul className="space-y-3">
                  {data.aiSuggestions.map((s) => (
                    <li key={s.id} className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium leading-snug">{s.title}</p>
                        <Badge variant={severityBadge(s.severity)} className="shrink-0 capitalize">
                          {s.severity}
                        </Badge>
                      </div>
                      <p className="text-[11px] leading-snug text-muted-ink">{s.detail}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-ink">All clear — no suggestions right now.</p>
              )}
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.05 }}>
            <Card>
              <CardHeader className="mb-3">
                <CardTitle>Upcoming</CardTitle>
              </CardHeader>
              {upcoming.length ? (
                <ul className="space-y-2.5">
                  {upcoming.map((item) => (
                    <li key={item.key} className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-foreground/5">{item.icon}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{item.title}</p>
                        <p className="text-[11px] text-muted-ink">
                          {item.sub}
                          {item.date ? ` · ${formatDate(item.date)}` : ''}
                        </p>
                      </div>
                      <span className="text-xs font-medium">{formatINRCompact(item.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-ink">Nothing due in the next few days.</p>
              )}
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1 }}>
            <Card>
              <CardHeader className="mb-3">
                <CardTitle className="flex items-center gap-1.5">
                  <ListChecks size={14} /> Tasks
                </CardTitle>
                <Link href="/tasks" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                  View all <ArrowRight size={12} />
                </Link>
              </CardHeader>
              <div className="mb-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-foreground/5 p-2">
                  <p className="text-lg font-semibold">{data.tasks.pending}</p>
                  <p className="text-[10px] text-muted-ink">Pending</p>
                </div>
                <div className="rounded-xl bg-foreground/5 p-2">
                  <p className={`text-lg font-semibold ${data.tasks.overdue > 0 ? 'text-status-critical' : ''}`}>{data.tasks.overdue}</p>
                  <p className="text-[10px] text-muted-ink">Overdue</p>
                </div>
                <div className="rounded-xl bg-foreground/5 p-2">
                  <p className="text-lg font-semibold">{data.tasks.completed}</p>
                  <p className="text-[10px] text-muted-ink">Done</p>
                </div>
              </div>
              {data.tasks.upcoming.length ? (
                <ul className="space-y-1.5">
                  {data.tasks.upcoming.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate">{t.title}</span>
                      <span className="shrink-0 text-[11px] text-muted-ink">{t.dueDate ? formatDate(t.dueDate) : '—'}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-ink">No upcoming tasks.</p>
              )}
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.15 }}>
            <Card>
              <CardHeader className="mb-3">
                <CardTitle className="flex items-center gap-1.5">
                  <Activity size={14} /> Recent activity
                </CardTitle>
              </CardHeader>
              {data.recentActivity.length ? (
                <ul className="space-y-2">
                  {data.recentActivity.map((a, i) => (
                    <li key={`${a.date}-${i}`} className="flex items-center gap-2.5 text-xs">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                      <span className="min-w-0 flex-1 truncate">{a.title}</span>
                      <span className="shrink-0 text-[11px] text-muted-ink">{formatDate(a.date)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-ink">No recent activity.</p>
              )}
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.2 }}>
            <Card>
              <CardHeader className="mb-3">
                <CardTitle className="flex items-center gap-1.5">
                  <Bell size={14} /> Alerts
                </CardTitle>
                <Link href="/alerts" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                  View all <ArrowRight size={12} />
                </Link>
              </CardHeader>
              {data.alerts.length ? (
                <ul className="space-y-2.5">
                  {data.alerts.map((alert) => (
                    <li key={alert.id}>
                      <p className="text-xs font-medium">{alert.title}</p>
                      <p className="line-clamp-2 text-[11px] text-muted-ink">{alert.message}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-ink">You&apos;re all caught up.</p>
              )}
            </Card>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
