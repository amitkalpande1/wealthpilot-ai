'use client';

import { useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeftRight,
  CalendarDays,
  CalendarRange,
  Download,
  Loader2,
  PieChart,
  Receipt,
  ShieldCheck,
  Target,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { useApiQuery, useScopedQuery } from '@/lib/hooks';
import { useScope } from '@/lib/scope';
import { formatINR, formatINRCompact, formatMonth, formatPct } from '@/lib/format';
import { PageHeader, listItem, AnimatedList } from '@/components/layout/page-header';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface Me {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'MEMBER';
  familyId: string | null;
}

interface CashflowMonth {
  month: string;
  income: number;
  expenses: number;
  savings: number;
  savingsRate: number;
}

interface CashflowSummary {
  months: CashflowMonth[];
  avgSavingsRate: number;
  totalIncome: number;
  totalExpenses: number;
}

interface TaxTrendPoint {
  fy: string;
  tax: number;
}

type ReportType =
  | 'monthly'
  | 'annual'
  | 'investment'
  | 'goal'
  | 'tax'
  | 'insurance'
  | 'networth'
  | 'cashflow'
  | 'portfolio'
  | 'family';

const REPORTS: Array<{ type: ReportType; title: string; description: string; icon: ReactNode }> = [
  { type: 'monthly', title: 'Monthly report', description: 'Income, spending and savings for the current month.', icon: <CalendarDays size={16} /> },
  { type: 'annual', title: 'Annual report', description: 'Full financial-year review across all accounts.', icon: <CalendarRange size={16} /> },
  { type: 'investment', title: 'Investment report', description: 'Holdings, returns and XIRR across your portfolio.', icon: <TrendingUp size={16} /> },
  { type: 'goal', title: 'Goals report', description: 'Progress, required SIPs and projections for every goal.', icon: <Target size={16} /> },
  { type: 'tax', title: 'Tax report', description: 'Regime comparison, deductions and tax due summary.', icon: <Receipt size={16} /> },
  { type: 'insurance', title: 'Insurance report', description: 'Coverage, premiums and upcoming renewals.', icon: <ShieldCheck size={16} /> },
  { type: 'networth', title: 'Net worth report', description: 'Assets, liabilities and net-worth history.', icon: <Wallet size={16} /> },
  { type: 'cashflow', title: 'Cashflow report', description: 'Month-by-month income vs expenses breakdown.', icon: <ArrowLeftRight size={16} /> },
  { type: 'portfolio', title: 'Portfolio report', description: 'Allocation vs targets with rebalancing notes.', icon: <PieChart size={16} /> },
  { type: 'family', title: 'Family report', description: 'Combined finances across your family members.', icon: <Users size={16} /> },
];

const tooltipStyle = {
  background: 'var(--surface)',
  border: '1px solid var(--hairline)',
  borderRadius: 12,
};

export default function ReportsPage() {
  const { scope } = useScope();
  const { data: me } = useApiQuery<Me>(['auth', 'me'], '/auth/me');
  const { data: cashflow } = useScopedQuery<CashflowSummary>(['analytics', 'cashflow'], '/analytics/cashflow?months=12');
  const { data: taxTrend } = useScopedQuery<TaxTrendPoint[]>(['analytics', 'tax-trend'], '/analytics/tax-trend');

  const [downloading, setDownloading] = useState<ReportType | null>(null);
  const [error, setError] = useState<string | null>(null);

  const downloadReport = async (type: ReportType) => {
    setDownloading(type);
    setError(null);
    try {
      const blob = await api.get<Blob>(`/reports/${type}?scope=${scope}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wealthpilot-${type}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(`Could not generate the ${type} report: ${(e as Error).message}`);
    } finally {
      setDownloading(null);
    }
  };

  const hasFamily = !!me?.familyId;
  const months = cashflow?.months ?? [];

  return (
    <div>
      <PageHeader title="Reports" subtitle="Downloadable PDF reports and analytics" />

      {error && <p className="mb-4 text-xs text-status-critical">{error}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <AnimatedList>
          {REPORTS.map((report) => {
            const disabled = report.type === 'family' && !hasFamily;
            return (
              <motion.div key={report.type} variants={listItem}>
                <Card className="flex h-full flex-col gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    {report.icon}
                  </span>
                  <div className="flex-1">
                    <h3 className="text-sm font-semibold">{report.title}</h3>
                    <p className="mt-1 text-xs text-muted-ink">{report.description}</p>
                    {disabled && <p className="mt-1 text-xs text-muted-ink">Requires a family — create one in Settings.</p>}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={disabled || downloading === report.type}
                    onClick={() => downloadReport(report.type)}
                  >
                    {downloading === report.type ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Download size={14} />
                    )}
                    Download PDF
                  </Button>
                </Card>
              </motion.div>
            );
          })}
        </AnimatedList>
      </div>

      <h3 className="mb-3 mt-8 text-sm font-semibold tracking-tight">Analytics</h3>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Income vs expenses</CardTitle>
              <CardDescription>Last 12 months · avg savings rate {formatPct(cashflow?.avgSavingsRate)}</CardDescription>
            </div>
          </CardHeader>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" tickFormatter={(v: string) => formatMonth(v)} tickLine={false} />
                <YAxis tickFormatter={(v: number) => formatINRCompact(v)} width={64} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value) => formatINR(Number(value))}
                  labelFormatter={(label) => formatMonth(String(label))}
                />
                <Legend />
                <Bar dataKey="income" name="Income" fill="var(--series-1)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="var(--series-2)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Savings rate</CardTitle>
                <CardDescription>Percentage of income saved each month</CardDescription>
              </div>
            </CardHeader>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={months} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" tickFormatter={(v: string) => formatMonth(v)} tickLine={false} />
                  <YAxis tickFormatter={(v: number) => formatPct(v, 0)} width={40} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value) => formatPct(Number(value))}
                    labelFormatter={(label) => formatMonth(String(label))}
                  />
                  <Line
                    type="monotone"
                    dataKey="savingsRate"
                    name="Savings rate"
                    stroke="var(--series-3)"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Tax paid by year</CardTitle>
                <CardDescription>Total tax per financial year</CardDescription>
              </div>
            </CardHeader>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={taxTrend ?? []} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="fy" tickLine={false} />
                  <YAxis tickFormatter={(v: number) => formatINRCompact(v)} width={56} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatINR(Number(value))} />
                  <Bar dataKey="tax" name="Tax" fill="var(--series-1)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
