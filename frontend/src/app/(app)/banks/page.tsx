'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Landmark, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useScopedQuery, useInvalidatingMutation } from '@/lib/hooks';
import { formatINR, formatINRCompact, formatMoney, CURRENCIES, type Currency } from '@/lib/format';
import { PageHeader, listItem, AnimatedList } from '@/components/layout/page-header';
import { StatCard, Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

interface BankAccount {
  id: string;
  bankName: string;
  accountType: string;
  accountNumber?: string;
  balance: number;
  currency: Currency;
  balanceInr: number;
  interestRate: number;
  isSalaryAccount: boolean;
  isPrimary: boolean;
  nominee?: string;
  minBalance: number;
  interestEarnedFy: number;
  monthlyInterest: number;
  monthlyInterestInr: number;
  belowMinBalance: boolean;
  user?: { id: string; name: string };
}

interface BankSummary {
  totalBalance: number;
  salaryAccountBalance: number;
  monthlyInterest: number;
  interestEarnedFy: number;
  taxableInterest: number;
  accounts: number;
  lowBalanceAccounts: Array<{ id: string; bankName: string }>;
}

const ACCOUNT_TYPES = ['SAVINGS', 'CURRENT', 'SALARY', 'NRE', 'NRO'];

const EMPTY_FORM = {
  bankName: '',
  accountType: 'SAVINGS',
  accountNumber: '',
  balance: 0,
  currency: 'INR' as Currency,
  interestRate: 3,
  isSalaryAccount: false,
  isPrimary: false,
  nominee: '',
  minBalance: 0,
  interestEarnedFy: 0,
};

export default function BanksPage() {
  const { data: accounts, isLoading } = useScopedQuery<BankAccount[]>(['banks'], '/banks');
  const { data: summary } = useScopedQuery<BankSummary>(['banks', 'summary'], '/banks/summary');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BankAccount | null>(null);
  const [form, setForm] = useState<typeof EMPTY_FORM>(EMPTY_FORM);

  const save = useInvalidatingMutation(
    (payload: typeof EMPTY_FORM) => {
      const body = {
        ...payload,
        balance: Number(payload.balance),
        interestRate: Number(payload.interestRate),
        minBalance: Number(payload.minBalance),
        interestEarnedFy: Number(payload.interestEarnedFy),
        accountNumber: payload.accountNumber || undefined,
        nominee: payload.nominee || undefined,
      };
      return editing ? api.patch(`/banks/${editing.id}`, body) : api.post('/banks', body);
    },
    [['banks']],
    () => setDialogOpen(false),
  );

  const remove = useInvalidatingMutation((id: string) => api.delete(`/banks/${id}`), [['banks']]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (account: BankAccount) => {
    setEditing(account);
    setForm({
      bankName: account.bankName,
      accountType: account.accountType,
      accountNumber: account.accountNumber ?? '',
      balance: account.balance,
      currency: account.currency ?? 'INR',
      interestRate: account.interestRate,
      isSalaryAccount: account.isSalaryAccount,
      isPrimary: account.isPrimary,
      nominee: account.nominee ?? '',
      minBalance: account.minBalance,
      interestEarnedFy: account.interestEarnedFy,
    });
    setDialogOpen(true);
  };

  if (isLoading) return <PageSkeleton />;

  return (
    <div>
      <PageHeader
        title="Bank Accounts"
        subtitle="Balances, interest and salary accounts across banks"
        actions={
          <Button onClick={openCreate}>
            <Plus size={15} /> Add account
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total balance (₹)" value={formatINRCompact(summary?.totalBalance)} icon={<Landmark size={15} />} sub={`${summary?.accounts ?? 0} accounts`} />
        <StatCard label="Salary account" value={formatINRCompact(summary?.salaryAccountBalance)} />
        <StatCard label="Monthly interest" value={formatINR(summary?.monthlyInterest)} sub="estimated" />
        <StatCard
          label="Interest earned (FY)"
          value={formatINR(summary?.interestEarnedFy)}
          sub={summary && summary.taxableInterest > 0 ? `${formatINR(summary.taxableInterest)} taxable` : 'within 80TTA limit'}
        />
      </div>

      {!accounts?.length ? (
        <EmptyState title="No bank accounts yet" hint="Add your first account to start tracking balances." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AnimatedList>
            {accounts.map((account) => (
              <motion.div key={account.id} variants={listItem}>
                <Card className="flex h-full flex-col gap-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold">{account.bankName}</h3>
                        {account.isPrimary && <Star size={13} className="fill-status-warning text-status-warning" />}
                      </div>
                      <p className="text-xs text-muted-ink">
                        {account.accountType}
                        {account.accountNumber ? ` · ••${account.accountNumber.slice(-4)}` : ''}
                        {account.user ? ` · ${account.user.name}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <button onClick={() => openEdit(account)} className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5" aria-label="Edit">
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Delete ${account.bankName} account?`)) remove.mutate(account.id);
                        }}
                        className="rounded-lg p-1.5 text-muted-ink hover:text-status-critical hover:bg-foreground/5"
                        aria-label="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="text-2xl font-semibold tracking-tight">{formatMoney(account.balance, account.currency)}</p>
                    {account.currency !== 'INR' && (
                      <p className="text-xs text-muted-ink">≈ {formatINRCompact(account.balanceInr)}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {account.currency !== 'INR' && <Badge variant="outline">{account.currency}</Badge>}
                    {account.isSalaryAccount && <Badge variant="primary">Salary</Badge>}
                    <Badge>{account.interestRate}% p.a.</Badge>
                    {account.nominee && <Badge variant="outline">Nominee: {account.nominee}</Badge>}
                    {account.belowMinBalance && <Badge variant="critical">Below min balance</Badge>}
                  </div>
                  <p className="mt-auto text-xs text-muted-ink">
                    ~{formatINR(account.monthlyInterestInr)}/month interest · {formatINR(account.interestEarnedFy)} this FY
                  </p>
                </Card>
              </motion.div>
            ))}
          </AnimatedList>
        </div>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? 'Edit account' : 'Add bank account'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bank name">
              <Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} required placeholder="HDFC" />
            </Field>
            <Field label="Account type">
              <Select value={form.accountType} onChange={(e) => setForm({ ...form, accountType: e.target.value })}>
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Balance">
              <Input type="number" min={0} value={form.balance} onChange={(e) => setForm({ ...form, balance: Number(e.target.value) })} required />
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
            <Field label="Interest rate (% p.a.)">
              <Input type="number" step="0.1" min={0} value={form.interestRate} onChange={(e) => setForm({ ...form, interestRate: Number(e.target.value) })} />
            </Field>
            <Field label="Account no. (last 4)">
              <Input value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} placeholder="1234" />
            </Field>
            <Field label="Nominee">
              <Input value={form.nominee} onChange={(e) => setForm({ ...form, nominee: e.target.value })} />
            </Field>
            <Field label="Min balance (₹)">
              <Input type="number" min={0} value={form.minBalance} onChange={(e) => setForm({ ...form, minBalance: Number(e.target.value) })} />
            </Field>
            <Field label="Interest earned FY (₹)">
              <Input type="number" min={0} value={form.interestEarnedFy} onChange={(e) => setForm({ ...form, interestEarnedFy: Number(e.target.value) })} />
            </Field>
          </div>
          <div className="flex gap-4 pt-1">
            <label className="flex items-center gap-2 text-xs font-medium text-secondary-ink">
              <input type="checkbox" checked={form.isSalaryAccount} onChange={(e) => setForm({ ...form, isSalaryAccount: e.target.checked })} />
              Salary account
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-secondary-ink">
              <input type="checkbox" checked={form.isPrimary} onChange={(e) => setForm({ ...form, isPrimary: e.target.checked })} />
              Primary account
            </label>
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
    </div>
  );
}
