'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Banknote, CreditCard, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useScopedQuery, useInvalidatingMutation } from '@/lib/hooks';
import { formatINR, formatINRCompact, formatDate } from '@/lib/format';
import { AnimatedList, listItem } from '@/components/layout/page-header';
import { Card, StatCard } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { EmptyState, Skeleton } from '@/components/ui/skeleton';
import { Progress } from '@/components/ui/progress';

type LoanType = 'HOME' | 'VEHICLE' | 'PERSONAL' | 'EDUCATION' | 'GOLD_LOAN' | 'CREDIT_CARD';

interface Loan {
  id: string;
  type: LoanType;
  lender: string;
  principal: number;
  outstanding: number;
  emi: number;
  interestRate: number;
  startDate: string;
  endDate?: string | null;
  creditLimit?: number | null;
  billDay?: number | null;
  dueDay?: number | null;
  user?: { id: string; name: string };
}

interface LoanSummary {
  totalOutstanding: number;
  totalEmi: number;
  byType: Array<{ type: string; outstanding: number }>;
  creditCards: Array<{ lender: string; outstanding: number; creditLimit: number; utilizationPct: number; dueDay: number | null }>;
}

const LOAN_TYPES: LoanType[] = ['HOME', 'VEHICLE', 'PERSONAL', 'EDUCATION', 'GOLD_LOAN', 'CREDIT_CARD'];

const LOAN_TYPE_LABELS: Record<LoanType, string> = {
  HOME: 'Home loan',
  VEHICLE: 'Vehicle loan',
  PERSONAL: 'Personal loan',
  EDUCATION: 'Education loan',
  GOLD_LOAN: 'Gold loan',
  CREDIT_CARD: 'Credit card',
};

function utilizationColor(pct: number): string {
  if (pct < 30) return 'var(--status-good)';
  if (pct < 60) return 'var(--status-warning)';
  return 'var(--status-critical)';
}

const EMPTY_LOAN = {
  type: 'HOME' as LoanType,
  lender: '',
  principal: 0,
  outstanding: 0,
  emi: 0,
  interestRate: 8.5,
  startDate: '',
  endDate: '',
  creditLimit: 0,
  billDay: 1,
  dueDay: 15,
};

export function LoansSection() {
  const { data: loans, isLoading } = useScopedQuery<Loan[]>(['loans'], '/loans');
  const { data: summary } = useScopedQuery<LoanSummary>(['loans', 'summary'], '/loans/summary');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Loan | null>(null);
  const [form, setForm] = useState<typeof EMPTY_LOAN>(EMPTY_LOAN);

  const isCard = form.type === 'CREDIT_CARD';

  const save = useInvalidatingMutation(
    (payload: typeof EMPTY_LOAN) => {
      const body = {
        type: payload.type,
        lender: payload.lender,
        principal: Number(payload.principal),
        outstanding: Number(payload.outstanding),
        emi: Number(payload.emi),
        interestRate: Number(payload.interestRate),
        startDate: new Date(payload.startDate).toISOString(),
        endDate: payload.endDate ? new Date(payload.endDate).toISOString() : undefined,
        ...(payload.type === 'CREDIT_CARD'
          ? {
              creditLimit: Number(payload.creditLimit),
              billDay: Number(payload.billDay),
              dueDay: Number(payload.dueDay),
            }
          : {}),
      };
      return editing ? api.patch(`/loans/${editing.id}`, body) : api.post('/loans', body);
    },
    [['loans']],
    () => setDialogOpen(false),
  );

  const remove = useInvalidatingMutation((id: string) => api.delete(`/loans/${id}`), [['loans']]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_LOAN);
    setDialogOpen(true);
  };

  const openEdit = (loan: Loan) => {
    setEditing(loan);
    setForm({
      type: loan.type,
      lender: loan.lender,
      principal: loan.principal,
      outstanding: loan.outstanding,
      emi: loan.emi,
      interestRate: loan.interestRate,
      startDate: loan.startDate ? loan.startDate.slice(0, 10) : '',
      endDate: loan.endDate ? loan.endDate.slice(0, 10) : '',
      creditLimit: loan.creditLimit ?? 0,
      billDay: loan.billDay ?? 1,
      dueDay: loan.dueDay ?? 15,
    });
    setDialogOpen(true);
  };

  const creditCards = loans?.filter((l) => l.type === 'CREDIT_CARD') ?? [];
  const otherLoans = loans?.filter((l) => l.type !== 'CREDIT_CARD') ?? [];

  return (
    <section className="mt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Loans &amp; Credit Cards</h2>
          <p className="text-xs text-muted-ink">Outstanding debt, EMIs and card utilisation</p>
        </div>
        <Button variant="secondary" onClick={openCreate}>
          <Plus size={15} /> Add loan / card
        </Button>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          label="Total outstanding"
          value={formatINRCompact(summary?.totalOutstanding)}
          icon={<Banknote size={15} />}
          sub={`${loans?.length ?? 0} accounts`}
        />
        <StatCard label="Monthly EMI" value={formatINR(summary?.totalEmi)} icon={<CreditCard size={15} />} sub="per month" />
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      ) : !loans?.length ? (
        <EmptyState title="No loans or credit cards" hint="Track EMIs and card utilisation by adding them here." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AnimatedList>
            {otherLoans.map((loan) => {
              const repaidPct = loan.principal > 0 ? ((loan.principal - loan.outstanding) / loan.principal) * 100 : 0;
              return (
                <motion.div key={loan.id} variants={listItem}>
                  <Card className="flex h-full flex-col gap-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-sm font-semibold">{loan.lender}</h3>
                        <p className="text-xs text-muted-ink">
                          {LOAN_TYPE_LABELS[loan.type]}
                          {loan.user ? ` · ${loan.user.name}` : ''}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        <button onClick={() => openEdit(loan)} className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5" aria-label="Edit">
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Delete ${loan.lender} ${LOAN_TYPE_LABELS[loan.type].toLowerCase()}?`)) remove.mutate(loan.id);
                          }}
                          className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-status-critical"
                          aria-label="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <p className="text-2xl font-semibold tracking-tight">{formatINR(loan.outstanding)}</p>
                    <div>
                      <Progress value={repaidPct} color="var(--series-3)" />
                      <p className="mt-1 text-xs text-muted-ink">
                        {repaidPct.toFixed(0)}% repaid of {formatINRCompact(loan.principal)}
                      </p>
                    </div>
                    <div className="mt-auto flex flex-wrap gap-1.5">
                      <Badge variant="primary">{formatINR(loan.emi)}/mo EMI</Badge>
                      <Badge>{loan.interestRate}% p.a.</Badge>
                      {loan.endDate && <Badge variant="outline">Ends {formatDate(loan.endDate)}</Badge>}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
            {creditCards.map((card) => {
              const limit = card.creditLimit ?? 0;
              const utilization = limit > 0 ? (card.outstanding / limit) * 100 : 0;
              return (
                <motion.div key={card.id} variants={listItem}>
                  <Card className="flex h-full flex-col gap-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <CreditCard size={15} className="text-muted-ink" />
                          <h3 className="text-sm font-semibold">{card.lender}</h3>
                        </div>
                        <p className="text-xs text-muted-ink">
                          Credit card
                          {card.user ? ` · ${card.user.name}` : ''}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        <button onClick={() => openEdit(card)} className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5" aria-label="Edit">
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Delete ${card.lender} credit card?`)) remove.mutate(card.id);
                          }}
                          className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-status-critical"
                          aria-label="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <p className="text-2xl font-semibold tracking-tight">{formatINR(card.outstanding)}</p>
                    <div>
                      <Progress value={utilization} color={utilizationColor(utilization)} />
                      <p className="mt-1 text-xs text-muted-ink">
                        {utilization.toFixed(0)}% of {formatINRCompact(limit)} limit
                      </p>
                    </div>
                    <div className="mt-auto flex flex-wrap gap-1.5">
                      {utilization >= 30 && (
                        <Badge variant={utilization >= 60 ? 'critical' : 'warning'}>High utilisation</Badge>
                      )}
                      {card.dueDay != null && <Badge variant="outline">Due on {card.dueDay}th</Badge>}
                      {card.billDay != null && <Badge>Bill on {card.billDay}th</Badge>}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </AnimatedList>
        </div>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? 'Edit loan / card' : 'Add loan / card'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as LoanType })}>
                {LOAN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {LOAN_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Lender">
              <Input value={form.lender} onChange={(e) => setForm({ ...form, lender: e.target.value })} required placeholder="HDFC Bank" />
            </Field>
            <Field label={isCard ? 'Total spend limit sanctioned (₹)' : 'Principal (₹)'}>
              <Input type="number" min={0} value={form.principal} onChange={(e) => setForm({ ...form, principal: Number(e.target.value) })} required />
            </Field>
            <Field label="Outstanding (₹)">
              <Input type="number" min={0} value={form.outstanding} onChange={(e) => setForm({ ...form, outstanding: Number(e.target.value) })} required />
            </Field>
            <Field label="EMI (₹/month)">
              <Input type="number" min={0} value={form.emi} onChange={(e) => setForm({ ...form, emi: Number(e.target.value) })} />
            </Field>
            <Field label="Interest rate (% p.a.)">
              <Input type="number" step="0.01" min={0} value={form.interestRate} onChange={(e) => setForm({ ...form, interestRate: Number(e.target.value) })} required />
            </Field>
            <Field label="Start date">
              <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
            </Field>
            <Field label="End date">
              <Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </Field>
            {isCard && (
              <>
                <Field label="Credit limit (₹)">
                  <Input type="number" min={0} value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })} required />
                </Field>
                <Field label="Bill day">
                  <Input type="number" min={1} max={31} value={form.billDay} onChange={(e) => setForm({ ...form, billDay: Number(e.target.value) })} />
                </Field>
                <Field label="Due day">
                  <Input type="number" min={1} max={31} value={form.dueDay} onChange={(e) => setForm({ ...form, dueDay: Number(e.target.value) })} />
                </Field>
              </>
            )}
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
    </section>
  );
}
