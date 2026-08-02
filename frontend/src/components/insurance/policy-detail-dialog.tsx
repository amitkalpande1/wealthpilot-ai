'use client';

import { useState } from 'react';
import { FilePlus2, Pencil, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApiQuery, useInvalidatingMutation } from '@/lib/hooks';
import { formatINR, formatDate } from '@/lib/format';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

export type InsuranceType = 'HEALTH' | 'LIFE' | 'TERM' | 'VEHICLE' | 'HOME' | 'TRAVEL';
export type PremiumFrequency = 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'YEARLY' | 'SINGLE';

export interface InsurancePolicy {
  id: string;
  type: InsuranceType;
  provider: string;
  policyNumber: string;
  coverageAmount: number;
  premium: number;
  premiumFrequency: PremiumFrequency;
  startDate: string;
  renewalDate: string;
  nominee?: string | null;
  reminderDays: number;
  user?: { id: string; name: string };
}

export interface InsuranceClaim {
  id: string;
  date: string;
  amount: number;
  status: string;
  description?: string | null;
}

export const PREMIUM_FREQUENCY_LABELS: Record<PremiumFrequency, string> = {
  MONTHLY: '/month',
  QUARTERLY: '/quarter',
  HALF_YEARLY: '/half-year',
  YEARLY: '/year',
  SINGLE: 'single premium',
};

const CLAIM_STATUSES = ['FILED', 'APPROVED', 'SETTLED', 'REJECTED'] as const;

function claimVariant(status: string): 'good' | 'primary' | 'warning' | 'critical' | 'default' {
  switch (status) {
    case 'SETTLED':
      return 'good';
    case 'APPROVED':
      return 'primary';
    case 'FILED':
      return 'warning';
    case 'REJECTED':
      return 'critical';
    default:
      return 'default';
  }
}

const EMPTY_CLAIM = { date: '', amount: 0, status: 'FILED', description: '' };

export function PolicyDetailDialog({
  policyId,
  onClose,
  onEdit,
}: {
  policyId: string | null;
  onClose: () => void;
  onEdit: (policy: InsurancePolicy) => void;
}) {
  const { data: policy, isLoading } = useApiQuery<InsurancePolicy & { claims: InsuranceClaim[] }>(
    ['insurance', 'detail', policyId ?? 'none'],
    `/insurance/${policyId}`,
    !!policyId,
  );
  const [claimForm, setClaimForm] = useState<typeof EMPTY_CLAIM>(EMPTY_CLAIM);
  const [claimOpen, setClaimOpen] = useState(false);

  const addClaim = useInvalidatingMutation(
    (payload: typeof EMPTY_CLAIM) =>
      api.post(`/insurance/${policyId}/claims`, {
        date: new Date(payload.date).toISOString(),
        amount: Number(payload.amount),
        status: payload.status,
        description: payload.description || undefined,
      }),
    [['insurance']],
    () => {
      setClaimForm(EMPTY_CLAIM);
      setClaimOpen(false);
    },
  );

  const removePolicy = useInvalidatingMutation(
    (id: string) => api.delete(`/insurance/${id}`),
    [['insurance']],
    onClose,
  );

  return (
    <Dialog open={!!policyId} onClose={onClose} title={policy ? `${policy.provider} · ${policy.type}` : 'Policy details'}>
      {isLoading || !policy ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-32" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div>
              <p className="text-xs text-muted-ink">Policy number</p>
              <p className="font-medium">{policy.policyNumber}</p>
            </div>
            <div>
              <p className="text-xs text-muted-ink">Coverage</p>
              <p className="font-medium">{formatINR(policy.coverageAmount)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-ink">Premium</p>
              <p className="font-medium">
                {formatINR(policy.premium)}{' '}
                <span className="text-xs text-muted-ink">{PREMIUM_FREQUENCY_LABELS[policy.premiumFrequency]}</span>
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-ink">Renewal</p>
              <p className="font-medium">{formatDate(policy.renewalDate)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-ink">Start date</p>
              <p className="font-medium">{formatDate(policy.startDate)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-ink">Nominee</p>
              <p className="font-medium">{policy.nominee || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-ink">Reminder</p>
              <p className="font-medium">{policy.reminderDays} days before renewal</p>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-secondary-ink">
                Claims ({policy.claims?.length ?? 0})
              </h4>
              <Button variant="ghost" size="sm" onClick={() => setClaimOpen((o) => !o)}>
                <FilePlus2 size={14} /> Add claim
              </Button>
            </div>
            {!policy.claims?.length ? (
              <p className="rounded-xl border border-border p-3 text-xs text-muted-ink">No claims filed on this policy.</p>
            ) : (
              <ul className="space-y-2">
                {policy.claims.map((claim) => (
                  <li key={claim.id} className="flex items-start justify-between gap-3 rounded-xl border border-border p-3">
                    <div>
                      <p className="text-sm font-medium">{formatINR(claim.amount)}</p>
                      <p className="text-xs text-muted-ink">
                        {formatDate(claim.date)}
                        {claim.description ? ` · ${claim.description}` : ''}
                      </p>
                    </div>
                    <Badge variant={claimVariant(claim.status)}>{claim.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
            {claimOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addClaim.mutate(claimForm);
                }}
                className="mt-3 space-y-3 rounded-xl border border-border p-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Claim date">
                    <Input
                      type="date"
                      value={claimForm.date}
                      onChange={(e) => setClaimForm({ ...claimForm, date: e.target.value })}
                      required
                    />
                  </Field>
                  <Field label="Amount (₹)">
                    <Input
                      type="number"
                      min={0}
                      value={claimForm.amount}
                      onChange={(e) => setClaimForm({ ...claimForm, amount: Number(e.target.value) })}
                      required
                    />
                  </Field>
                  <Field label="Status" className="col-span-2">
                    <Select value={claimForm.status} onChange={(e) => setClaimForm({ ...claimForm, status: e.target.value })}>
                      {CLAIM_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Field label="Description">
                  <Textarea
                    value={claimForm.description}
                    onChange={(e) => setClaimForm({ ...claimForm, description: e.target.value })}
                    placeholder="Hospitalisation, accident repair…"
                  />
                </Field>
                {addClaim.isError && <p className="text-xs text-status-critical">{(addClaim.error as Error).message}</p>}
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setClaimOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={addClaim.isPending}>
                    {addClaim.isPending ? 'Saving…' : 'Save claim'}
                  </Button>
                </div>
              </form>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-hairline pt-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (window.confirm(`Delete ${policy.provider} ${policy.type} policy?`)) removePolicy.mutate(policy.id);
              }}
              className="text-status-critical"
            >
              <Trash2 size={14} /> Delete
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onEdit(policy)}>
              <Pencil size={14} /> Edit policy
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
