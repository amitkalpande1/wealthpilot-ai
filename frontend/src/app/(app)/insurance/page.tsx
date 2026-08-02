'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { differenceInCalendarDays } from 'date-fns';
import {
  Car,
  CalendarClock,
  HeartPulse,
  Home,
  Info,
  Plane,
  Plus,
  Shield,
  ShieldCheck,
  Umbrella,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useScopedQuery, useInvalidatingMutation } from '@/lib/hooks';
import { formatINR, formatINRCompact, formatDate } from '@/lib/format';
import { PageHeader, AnimatedList, listItem } from '@/components/layout/page-header';
import { StatCard, Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';
import {
  PolicyDetailDialog,
  PREMIUM_FREQUENCY_LABELS,
  type InsurancePolicy,
  type InsuranceType,
  type PremiumFrequency,
} from '@/components/insurance/policy-detail-dialog';
import { LoansSection } from '@/components/insurance/loans-section';

interface InsuranceSummary {
  totalCoverage: number;
  byType: Array<{ type: string; coverage?: number; count?: number }>;
  annualPremium: number;
  upcomingRenewals: Array<{ id: string; provider: string; type: string; renewalDate: string; premium: number }>;
  lifeCoverGapNote?: string | null;
}

const TYPE_ICONS: Record<InsuranceType, LucideIcon> = {
  HEALTH: HeartPulse,
  LIFE: Shield,
  TERM: ShieldCheck,
  VEHICLE: Car,
  HOME: Home,
  TRAVEL: Plane,
};

const INSURANCE_TYPES: InsuranceType[] = ['HEALTH', 'LIFE', 'TERM', 'VEHICLE', 'HOME', 'TRAVEL'];
const PREMIUM_FREQUENCIES: PremiumFrequency[] = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'SINGLE'];

function RenewalBadge({ renewalDate }: { renewalDate: string }) {
  const days = differenceInCalendarDays(new Date(renewalDate), new Date());
  if (days < 0) return <Badge variant="critical">Renewal overdue</Badge>;
  if (days < 30) return <Badge variant="critical">Renews in {days}d</Badge>;
  if (days < 60) return <Badge variant="warning">Renews in {days}d</Badge>;
  return <Badge variant="outline">Renews {formatDate(renewalDate)}</Badge>;
}

const EMPTY_FORM = {
  type: 'HEALTH' as InsuranceType,
  provider: '',
  policyNumber: '',
  coverageAmount: 0,
  premium: 0,
  premiumFrequency: 'YEARLY' as PremiumFrequency,
  startDate: '',
  renewalDate: '',
  nominee: '',
  reminderDays: 30,
};

export default function InsurancePage() {
  const { data: policies, isLoading } = useScopedQuery<InsurancePolicy[]>(['insurance'], '/insurance');
  const { data: summary } = useScopedQuery<InsuranceSummary>(['insurance', 'summary'], '/insurance/summary');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<InsurancePolicy | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<typeof EMPTY_FORM>(EMPTY_FORM);

  const save = useInvalidatingMutation(
    (payload: typeof EMPTY_FORM) => {
      const body = {
        type: payload.type,
        provider: payload.provider,
        policyNumber: payload.policyNumber,
        coverageAmount: Number(payload.coverageAmount),
        premium: Number(payload.premium),
        premiumFrequency: payload.premiumFrequency,
        startDate: new Date(payload.startDate).toISOString(),
        renewalDate: new Date(payload.renewalDate).toISOString(),
        nominee: payload.nominee || undefined,
        reminderDays: Number(payload.reminderDays),
      };
      return editing ? api.patch(`/insurance/${editing.id}`, body) : api.post('/insurance', body);
    },
    [['insurance']],
    () => setDialogOpen(false),
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (policy: InsurancePolicy) => {
    setSelectedId(null);
    setEditing(policy);
    setForm({
      type: policy.type,
      provider: policy.provider,
      policyNumber: policy.policyNumber,
      coverageAmount: policy.coverageAmount,
      premium: policy.premium,
      premiumFrequency: policy.premiumFrequency,
      startDate: policy.startDate ? policy.startDate.slice(0, 10) : '',
      renewalDate: policy.renewalDate ? policy.renewalDate.slice(0, 10) : '',
      nominee: policy.nominee ?? '',
      reminderDays: policy.reminderDays,
    });
    setDialogOpen(true);
  };

  if (isLoading) return <PageSkeleton />;

  const nextRenewal = summary?.upcomingRenewals?.[0];

  return (
    <div>
      <PageHeader
        title="Insurance"
        subtitle="Coverage, premiums and renewals across all policies"
        actions={
          <Button onClick={openCreate}>
            <Plus size={15} /> Add policy
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total coverage" value={formatINRCompact(summary?.totalCoverage)} icon={<Umbrella size={15} />} />
        <StatCard label="Annual premium" value={formatINR(summary?.annualPremium)} icon={<Wallet size={15} />} sub="per year" />
        <StatCard label="Policies" value={policies?.length ?? 0} icon={<ShieldCheck size={15} />} />
        <StatCard
          label="Next renewal"
          value={nextRenewal ? formatDate(nextRenewal.renewalDate) : '—'}
          icon={<CalendarClock size={15} />}
          sub={nextRenewal ? `${nextRenewal.provider} · ${nextRenewal.type}` : 'nothing upcoming'}
        />
      </div>

      {summary?.lifeCoverGapNote && (
        <div className="glass mb-5 flex items-start gap-3 rounded-2xl border-l-4 border-l-primary p-4">
          <Info size={16} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-sm text-secondary-ink">{summary.lifeCoverGapNote}</p>
        </div>
      )}

      {!policies?.length ? (
        <EmptyState title="No insurance policies yet" hint="Add health, term and vehicle policies to track renewals and coverage." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AnimatedList>
            {policies.map((policy) => {
              const Icon = TYPE_ICONS[policy.type] ?? Shield;
              return (
                <motion.div key={policy.id} variants={listItem}>
                  <Card
                    className="flex h-full cursor-pointer flex-col gap-3 transition-transform duration-200 hover:-translate-y-0.5"
                    onClick={() => setSelectedId(policy.id)}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                          <Icon size={16} />
                        </span>
                        <div>
                          <h3 className="text-sm font-semibold">{policy.provider}</h3>
                          <p className="text-xs text-muted-ink">
                            #{policy.policyNumber}
                            {policy.user ? ` · ${policy.user.name}` : ''}
                          </p>
                        </div>
                      </div>
                      <Badge>{policy.type}</Badge>
                    </div>
                    <div>
                      <p className="text-2xl font-semibold tracking-tight">{formatINRCompact(policy.coverageAmount)}</p>
                      <p className="text-xs text-muted-ink">
                        {formatINR(policy.premium)} {PREMIUM_FREQUENCY_LABELS[policy.premiumFrequency]}
                      </p>
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-1.5">
                      <RenewalBadge renewalDate={policy.renewalDate} />
                      {policy.nominee && <Badge variant="outline">Nominee: {policy.nominee}</Badge>}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </AnimatedList>
        </div>
      )}

      <PolicyDetailDialog policyId={selectedId} onClose={() => setSelectedId(null)} onEdit={openEdit} />

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? 'Edit policy' : 'Add insurance policy'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as InsuranceType })}>
                {INSURANCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Provider">
              <Input value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} required placeholder="LIC, Star Health…" />
            </Field>
            <Field label="Policy number">
              <Input value={form.policyNumber} onChange={(e) => setForm({ ...form, policyNumber: e.target.value })} required />
            </Field>
            <Field label="Coverage amount (₹)">
              <Input type="number" min={0} value={form.coverageAmount} onChange={(e) => setForm({ ...form, coverageAmount: Number(e.target.value) })} required />
            </Field>
            <Field label="Premium (₹)">
              <Input type="number" min={0} value={form.premium} onChange={(e) => setForm({ ...form, premium: Number(e.target.value) })} required />
            </Field>
            <Field label="Premium frequency">
              <Select value={form.premiumFrequency} onChange={(e) => setForm({ ...form, premiumFrequency: e.target.value as PremiumFrequency })}>
                {PREMIUM_FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {f.replace('_', ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Start date">
              <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
            </Field>
            <Field label="Renewal date">
              <Input type="date" value={form.renewalDate} onChange={(e) => setForm({ ...form, renewalDate: e.target.value })} required />
            </Field>
            <Field label="Nominee">
              <Input value={form.nominee} onChange={(e) => setForm({ ...form, nominee: e.target.value })} />
            </Field>
            <Field label="Remind (days before)">
              <Input type="number" min={0} max={365} value={form.reminderDays} onChange={(e) => setForm({ ...form, reminderDays: Number(e.target.value) })} />
            </Field>
          </div>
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

      <LoansSection />
    </div>
  );
}
