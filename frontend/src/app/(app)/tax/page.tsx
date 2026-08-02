'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, BadgeCheck, Lightbulb, Plus, Save, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { useApiQuery, useInvalidatingMutation } from '@/lib/hooks';
import { formatINR, formatINRCompact } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageHeader, AnimatedList, listItem } from '@/components/layout/page-header';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Field, Input, Select } from '@/components/ui/input';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

type Regime = 'OLD' | 'NEW';

interface TaxProfile {
  id: string;
  financialYear: string;
  regime: Regime;
  grossSalary: number;
  otherIncome: number;
  savingsInterest: number;
  capitalGains: number;
  dividendIncome: number;
  deductions: Record<string, number>;
  taxPaid: number;
  advanceTaxPaid: number;
  tdsDeducted: number;
  refundExpected: number;
  itrFiled: boolean;
}

interface RegimeComputation {
  taxableIncome: number;
  tax: number;
  cess: number;
  total: number;
}

interface TaxComputation {
  oldRegime: RegimeComputation;
  newRegime: RegimeComputation;
  recommended: Regime;
  savings: number;
  taxDue: number;
  refundExpected: number;
}

interface TaxSuggestion {
  title: string;
  detail: string;
  impact?: string | number;
}

const FY_OPTIONS = ['2024-25', '2025-26', '2026-27'];
const DEDUCTION_KEYS = ['80C', '80D', '80CCD(1B)', '24(b)', '80G'];

interface DeductionRow {
  key: string;
  value: number;
}

const EMPTY_FORM = {
  grossSalary: 0,
  otherIncome: 0,
  savingsInterest: 0,
  capitalGains: 0,
  dividendIncome: 0,
  tdsDeducted: 0,
  advanceTaxPaid: 0,
  taxPaid: 0,
  regime: 'NEW' as Regime,
  itrFiled: false,
};

function RegimeCard({
  name,
  computation,
  recommended,
}: {
  name: string;
  computation: RegimeComputation;
  recommended: boolean;
}) {
  return (
    <Card className={cn('flex flex-col gap-2', recommended && 'ring-2 ring-primary')}>
      <CardHeader className="mb-1">
        <CardTitle>{name}</CardTitle>
        {recommended && (
          <Badge variant="primary">
            <BadgeCheck size={12} /> Recommended
          </Badge>
        )}
      </CardHeader>
      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between">
          <dt className="text-secondary-ink">Taxable income</dt>
          <dd className="font-medium">{formatINR(computation.taxableIncome)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-secondary-ink">Tax</dt>
          <dd className="font-medium">{formatINR(computation.tax)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-secondary-ink">Cess (4%)</dt>
          <dd className="font-medium">{formatINR(computation.cess)}</dd>
        </div>
        <div className="flex justify-between border-t border-hairline pt-1.5">
          <dt className="font-semibold">Total tax</dt>
          <dd className="text-lg font-semibold tracking-tight">{formatINR(computation.total)}</dd>
        </div>
      </dl>
    </Card>
  );
}

export default function TaxPage() {
  const [fy, setFy] = useState('2025-26');
  const { data: profile, isLoading } = useApiQuery<TaxProfile>(['tax', fy], `/tax?fy=${fy}`);
  const { data: computation } = useApiQuery<TaxComputation>(['tax', 'computation', fy], `/tax/computation?fy=${fy}`);
  const { data: suggestions } = useApiQuery<TaxSuggestion[]>(['tax', 'suggestions', fy], `/tax/suggestions?fy=${fy}`);

  const [form, setForm] = useState<typeof EMPTY_FORM>(EMPTY_FORM);
  const [deductionRows, setDeductionRows] = useState<DeductionRow[]>([]);

  useEffect(() => {
    if (!profile) return;
    setForm({
      grossSalary: profile.grossSalary,
      otherIncome: profile.otherIncome,
      savingsInterest: profile.savingsInterest,
      capitalGains: profile.capitalGains,
      dividendIncome: profile.dividendIncome,
      tdsDeducted: profile.tdsDeducted,
      advanceTaxPaid: profile.advanceTaxPaid,
      taxPaid: profile.taxPaid,
      regime: profile.regime,
      itrFiled: profile.itrFiled,
    });
    setDeductionRows(
      Object.entries(profile.deductions ?? {}).map(([key, value]) => ({ key, value: Number(value) })),
    );
  }, [profile]);

  const save = useInvalidatingMutation(
    () => {
      const deductions: Record<string, number> = {};
      for (const row of deductionRows) {
        if (row.key.trim()) deductions[row.key.trim()] = Number(row.value) || 0;
      }
      return api.patch(`/tax/${profile?.id}`, {
        grossSalary: Number(form.grossSalary),
        otherIncome: Number(form.otherIncome),
        savingsInterest: Number(form.savingsInterest),
        capitalGains: Number(form.capitalGains),
        dividendIncome: Number(form.dividendIncome),
        tdsDeducted: Number(form.tdsDeducted),
        advanceTaxPaid: Number(form.advanceTaxPaid),
        taxPaid: Number(form.taxPaid),
        regime: form.regime,
        itrFiled: form.itrFiled,
        deductions,
      });
    },
    [['tax']],
  );

  const setNum = (key: keyof typeof EMPTY_FORM) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: Number(e.target.value) });

  const addDeductionRow = () => {
    const unused = DEDUCTION_KEYS.find((k) => !deductionRows.some((r) => r.key === k));
    setDeductionRows([...deductionRows, { key: unused ?? '', value: 0 }]);
  };

  if (isLoading) return <PageSkeleton />;

  const chartData = computation
    ? [
        { name: 'Old regime', total: computation.oldRegime.total },
        { name: 'New regime', total: computation.newRegime.total },
      ]
    : [];

  return (
    <div>
      <PageHeader
        title="Tax Planner"
        subtitle={`Income, deductions and regime comparison for FY ${fy}`}
        actions={
          <Select value={fy} onChange={(e) => setFy(e.target.value)} className="w-36">
            {FY_OPTIONS.map((option) => (
              <option key={option} value={option}>
                FY {option}
              </option>
            ))}
          </Select>
        }
      />

      {computation && computation.taxDue > 0 && (
        <div className="glass mb-5 flex items-start gap-3 rounded-2xl border-l-4 border-l-status-warning p-4">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-status-warning" />
          <p className="text-sm text-secondary-ink">
            <span className="font-semibold text-foreground">{formatINR(computation.taxDue)} tax due</span> for FY {fy}. Consider
            paying advance tax to avoid interest under 234B/234C.
          </p>
        </div>
      )}
      {computation && computation.taxDue <= 0 && computation.refundExpected > 0 && (
        <div className="glass mb-5 flex items-start gap-3 rounded-2xl border-l-4 border-l-status-good p-4">
          <BadgeCheck size={16} className="mt-0.5 shrink-0 text-status-good" />
          <p className="text-sm text-secondary-ink">
            Refund of <span className="font-semibold text-foreground">{formatINR(computation.refundExpected)}</span> expected —
            you have paid more tax than owed for FY {fy}.
          </p>
        </div>
      )}

      {computation && (
        <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <RegimeCard name="Old regime" computation={computation.oldRegime} recommended={computation.recommended === 'OLD'} />
          <RegimeCard name="New regime" computation={computation.newRegime} recommended={computation.recommended === 'NEW'} />
          <Card className="flex flex-col">
            <CardHeader className="mb-1">
              <CardTitle>Old vs New — total tax</CardTitle>
            </CardHeader>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 24, right: 8, left: 8, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} />
                  <YAxis hide />
                  <Tooltip
                    cursor={{ fill: 'var(--foreground)', fillOpacity: 0.04 }}
                    formatter={(value: number) => [formatINR(value), 'Total tax']}
                    contentStyle={{ background: 'var(--surface)', border: '1px solid var(--hairline)', borderRadius: 12 }}
                  />
                  <Bar dataKey="total" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={56}>
                    <LabelList
                      dataKey="total"
                      position="top"
                      formatter={(value: number) => formatINRCompact(value)}
                      style={{ fill: 'var(--secondary-ink)', fontSize: 11, fontWeight: 600 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {computation.savings > 0 && (
              <p className="mt-2 rounded-xl bg-primary/10 p-2.5 text-xs text-secondary-ink">
                The <span className="font-semibold text-primary">{computation.recommended === 'OLD' ? 'old' : 'new'} regime</span>{' '}
                saves you <span className="font-semibold text-foreground">{formatINR(computation.savings)}</span> this year.
              </p>
            )}
          </Card>
        </div>
      )}

      <div className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Income &amp; taxes paid</CardTitle>
            <Badge variant={form.itrFiled ? 'good' : 'outline'}>{form.itrFiled ? 'ITR filed' : 'ITR pending'}</Badge>
          </CardHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Gross salary (₹)">
              <Input type="number" min={0} value={form.grossSalary} onChange={setNum('grossSalary')} />
            </Field>
            <Field label="Other income (₹)">
              <Input type="number" min={0} value={form.otherIncome} onChange={setNum('otherIncome')} />
            </Field>
            <Field label="Savings interest (₹)">
              <Input type="number" min={0} value={form.savingsInterest} onChange={setNum('savingsInterest')} />
            </Field>
            <Field label="Capital gains (₹)">
              <Input type="number" value={form.capitalGains} onChange={setNum('capitalGains')} />
            </Field>
            <Field label="Dividend income (₹)">
              <Input type="number" min={0} value={form.dividendIncome} onChange={setNum('dividendIncome')} />
            </Field>
            <Field label="TDS deducted (₹)">
              <Input type="number" min={0} value={form.tdsDeducted} onChange={setNum('tdsDeducted')} />
            </Field>
            <Field label="Advance tax paid (₹)">
              <Input type="number" min={0} value={form.advanceTaxPaid} onChange={setNum('advanceTaxPaid')} />
            </Field>
            <Field label="Self-assessment tax (₹)">
              <Input type="number" min={0} value={form.taxPaid} onChange={setNum('taxPaid')} />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-3 text-xs font-medium text-secondary-ink">
              Regime:
              {(['OLD', 'NEW'] as Regime[]).map((r) => (
                <label key={r} className="flex items-center gap-1.5">
                  <input type="radio" name="regime" checked={form.regime === r} onChange={() => setForm({ ...form, regime: r })} />
                  {r === 'OLD' ? 'Old' : 'New'}
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-secondary-ink">
              <input type="checkbox" checked={form.itrFiled} onChange={(e) => setForm({ ...form, itrFiled: e.target.checked })} />
              ITR filed for this FY
            </label>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Deductions (old regime)</CardTitle>
            <Button variant="ghost" size="sm" onClick={addDeductionRow}>
              <Plus size={14} /> Add row
            </Button>
          </CardHeader>
          {!deductionRows.length ? (
            <p className="rounded-xl border border-border p-3 text-xs text-muted-ink">
              No deductions yet — add 80C, 80D, NPS and home-loan interest to lower old-regime tax.
            </p>
          ) : (
            <div className="space-y-2">
              {deductionRows.map((row, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    className="w-36"
                    value={row.key}
                    list="deduction-sections"
                    placeholder="Section"
                    onChange={(e) =>
                      setDeductionRows(deductionRows.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))
                    }
                  />
                  <Input
                    type="number"
                    min={0}
                    value={row.value}
                    placeholder="Amount"
                    onChange={(e) =>
                      setDeductionRows(deductionRows.map((r, j) => (j === i ? { ...r, value: Number(e.target.value) } : r)))
                    }
                  />
                  <button
                    onClick={() => setDeductionRows(deductionRows.filter((_, j) => j !== i))}
                    className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-status-critical"
                    aria-label="Remove deduction"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <datalist id="deduction-sections">
                {DEDUCTION_KEYS.map((k) => (
                  <option key={k} value={k} />
                ))}
              </datalist>
              <p className="pt-1 text-right text-xs text-muted-ink">
                Total deductions:{' '}
                <span className="font-semibold text-foreground">
                  {formatINR(deductionRows.reduce((sum, r) => sum + (Number(r.value) || 0), 0))}
                </span>
              </p>
            </div>
          )}
          <div className="mt-4 flex items-center justify-end gap-3 border-t border-hairline pt-3">
            {save.isError && <p className="text-xs text-status-critical">{(save.error as Error).message}</p>}
            {save.isSuccess && !save.isPending && <p className="text-xs text-status-good">Saved</p>}
            <Button onClick={() => save.mutate(undefined)} disabled={save.isPending || !profile}>
              <Save size={15} /> {save.isPending ? 'Saving…' : 'Save profile'}
            </Button>
          </div>
        </Card>
      </div>

      <h2 className="mb-3 text-lg font-semibold tracking-tight">Suggestions</h2>
      {!suggestions?.length ? (
        <EmptyState title="No suggestions right now" hint="You are making the most of the available deductions." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AnimatedList>
            {suggestions.map((s, i) => (
              <motion.div key={i} variants={listItem}>
                <Card className="flex h-full flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-status-warning/20">
                        <Lightbulb size={15} className="text-foreground" />
                      </span>
                      <h3 className="text-sm font-semibold">{s.title}</h3>
                    </div>
                  </div>
                  <p className="text-xs text-secondary-ink">{s.detail}</p>
                  {s.impact != null && s.impact !== '' && (
                    <Badge variant="good" className="mt-auto self-start">
                      {typeof s.impact === 'number' ? `Save ${formatINR(s.impact)}` : s.impact}
                    </Badge>
                  )}
                </Card>
              </motion.div>
            ))}
          </AnimatedList>
        </div>
      )}
    </div>
  );
}
