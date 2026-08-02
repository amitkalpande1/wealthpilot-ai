'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Armchair,
  Car,
  CheckCircle2,
  Gem,
  GraduationCap,
  Home,
  LifeBuoy,
  Pencil,
  PiggyBank,
  Plane,
  Plus,
  Target,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useApiQuery, useInvalidatingMutation, useScopedQuery } from '@/lib/hooks';
import { formatDate, formatINR, formatINRCompact, formatPct } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageHeader, AnimatedList, listItem } from '@/components/layout/page-header';
import { Card, StatCard } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Field, Input, Select } from '@/components/ui/input';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

// ─── Types (per docs/API-CONTRACT.md → /goals) ───

type GoalType =
  | 'HOME_PURCHASE'
  | 'CHILD_EDUCATION'
  | 'RETIREMENT'
  | 'VACATION'
  | 'EMERGENCY_FUND'
  | 'VEHICLE'
  | 'WEDDING'
  | 'CUSTOM';

interface Goal {
  id: string;
  type: GoalType;
  name: string;
  targetAmount: number;
  currentAmount: number;
  monthlyContribution: number;
  expectedReturnPct: number;
  targetDate: string;
  userId?: string | null;
  familyId?: string | null;
  // computed
  completionPct: number;
  requiredMonthlySip: number;
  projectedCompletionDate: string | null;
  projectedAmountAtTarget: number;
  onTrack: boolean;
  recommendation: string;
}

interface Me {
  id: string;
  name: string;
  email: string;
  familyId: string | null;
}

const GOAL_TYPES: Array<{ value: GoalType; label: string; icon: LucideIcon }> = [
  { value: 'HOME_PURCHASE', label: 'Home purchase', icon: Home },
  { value: 'CHILD_EDUCATION', label: 'Child education', icon: GraduationCap },
  { value: 'RETIREMENT', label: 'Retirement', icon: Armchair },
  { value: 'VACATION', label: 'Vacation', icon: Plane },
  { value: 'EMERGENCY_FUND', label: 'Emergency fund', icon: LifeBuoy },
  { value: 'VEHICLE', label: 'Vehicle', icon: Car },
  { value: 'WEDDING', label: 'Wedding', icon: Gem },
  { value: 'CUSTOM', label: 'Custom', icon: Target },
];

const GOAL_ICONS: Record<GoalType, LucideIcon> = Object.fromEntries(
  GOAL_TYPES.map((g) => [g.value, g.icon]),
) as Record<GoalType, LucideIcon>;

const EMPTY_FORM = {
  type: 'CUSTOM' as GoalType,
  name: '',
  targetAmount: '',
  currentAmount: '',
  monthlyContribution: '',
  expectedReturnPct: '10',
  targetDate: '',
  isFamilyGoal: false,
};

type GoalForm = typeof EMPTY_FORM;

export default function GoalsPage() {
  const { data: goals, isLoading } = useScopedQuery<Goal[]>(['goals'], '/goals');
  const { data: me } = useApiQuery<Me>(['auth', 'me'], '/auth/me');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [form, setForm] = useState<GoalForm>(EMPTY_FORM);

  const save = useInvalidatingMutation(
    (payload: GoalForm) => {
      const body = {
        type: payload.type,
        name: payload.name,
        targetAmount: Number(payload.targetAmount || 0),
        currentAmount: Number(payload.currentAmount || 0),
        monthlyContribution: Number(payload.monthlyContribution || 0),
        expectedReturnPct: Number(payload.expectedReturnPct || 0),
        targetDate: payload.targetDate,
        familyId: payload.isFamilyGoal && me?.familyId ? me.familyId : undefined,
      };
      return editing ? api.patch(`/goals/${editing.id}`, body) : api.post('/goals', body);
    },
    [['goals'], ['dashboard']],
    () => setDialogOpen(false),
  );

  const remove = useInvalidatingMutation((id: string) => api.delete(`/goals/${id}`), [['goals'], ['dashboard']]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (goal: Goal) => {
    setEditing(goal);
    setForm({
      type: goal.type,
      name: goal.name,
      targetAmount: String(goal.targetAmount),
      currentAmount: String(goal.currentAmount),
      monthlyContribution: String(goal.monthlyContribution),
      expectedReturnPct: String(goal.expectedReturnPct),
      targetDate: goal.targetDate ? goal.targetDate.slice(0, 10) : '',
      isFamilyGoal: !!goal.familyId,
    });
    setDialogOpen(true);
  };

  if (isLoading) return <PageSkeleton />;

  const totalTarget = goals?.reduce((s, g) => s + g.targetAmount, 0) ?? 0;
  const totalSaved = goals?.reduce((s, g) => s + g.currentAmount, 0) ?? 0;
  const overallPct = totalTarget > 0 ? (totalSaved / totalTarget) * 100 : 0;
  const onTrackCount = goals?.filter((g) => g.onTrack).length ?? 0;

  return (
    <div>
      <PageHeader
        title="Goals"
        subtitle="Every rupee with a purpose — track progress towards each milestone"
        actions={
          <Button onClick={openCreate}>
            <Plus size={15} /> Add goal
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total target" value={formatINRCompact(totalTarget)} icon={<Target size={15} />} sub={`${goals?.length ?? 0} goals`} />
        <StatCard label="Total saved" value={formatINRCompact(totalSaved)} icon={<PiggyBank size={15} />} />
        <StatCard label="Overall completion" value={formatPct(overallPct)} sub={`${formatINRCompact(totalTarget - totalSaved)} to go`} />
        <StatCard
          label="On track"
          value={`${onTrackCount}/${goals?.length ?? 0}`}
          icon={<CheckCircle2 size={15} />}
          sub={goals?.length ? `${(goals.length - onTrackCount)} need attention` : undefined}
        />
      </div>

      {!goals?.length ? (
        <EmptyState title="No goals yet" hint="Create your first goal and we'll compute the SIP needed to reach it." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AnimatedList>
            {goals.map((goal) => {
              const Icon = GOAL_ICONS[goal.type] ?? Target;
              const sipGap = goal.requiredMonthlySip > goal.monthlyContribution;
              return (
                <motion.div key={goal.id} variants={listItem}>
                  <Card className="flex h-full flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                          <Icon size={16} />
                        </span>
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold">{goal.name}</h3>
                          <p className="text-xs text-muted-ink">{GOAL_TYPES.find((t) => t.value === goal.type)?.label ?? goal.type}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button onClick={() => openEdit(goal)} className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5" aria-label="Edit">
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Delete goal "${goal.name}"?`)) remove.mutate(goal.id);
                          }}
                          className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-status-critical"
                          aria-label="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-baseline justify-between">
                        <span className="text-lg font-semibold tracking-tight">{formatINRCompact(goal.currentAmount)}</span>
                        <span className="text-xs text-muted-ink">of {formatINRCompact(goal.targetAmount)}</span>
                      </div>
                      <Progress value={goal.completionPct} color={goal.onTrack ? 'var(--primary)' : 'var(--status-serious)'} />
                      <div className="mt-1 flex items-center justify-between text-[11px] text-muted-ink">
                        <span>{formatPct(goal.completionPct)} complete</span>
                        {goal.onTrack ? <Badge variant="good">On track</Badge> : <Badge variant="serious">Off track</Badge>}
                      </div>
                    </div>

                    <div className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-muted-ink">Monthly contribution</span>
                        <span className="font-medium">{formatINR(goal.monthlyContribution)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-ink">Required SIP</span>
                        <span className={cn('font-medium', sipGap && 'text-status-serious')}>
                          {formatINR(goal.requiredMonthlySip)}
                          {sipGap && ` (+${formatINRCompact(goal.requiredMonthlySip - goal.monthlyContribution)})`}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-ink">Target date</span>
                        <span className="font-medium">{formatDate(goal.targetDate)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-ink">Projected finish</span>
                        <span
                          className={cn(
                            'font-medium',
                            goal.projectedCompletionDate &&
                              new Date(goal.projectedCompletionDate) > new Date(goal.targetDate) &&
                              'text-status-serious',
                          )}
                        >
                          {goal.projectedCompletionDate ? formatDate(goal.projectedCompletionDate) : '—'}
                        </span>
                      </div>
                    </div>

                    {goal.recommendation && (
                      <p className="rounded-xl bg-foreground/5 p-2.5 text-[11px] leading-snug text-secondary-ink">{goal.recommendation}</p>
                    )}

                    {goal.familyId && (
                      <div className="mt-auto">
                        <Badge variant="primary">
                          <Users size={11} /> Family goal
                        </Badge>
                      </div>
                    )}
                  </Card>
                </motion.div>
              );
            })}
          </AnimatedList>
        </div>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? 'Edit goal' : 'Add goal'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as GoalType })}>
                {GOAL_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Dream home" />
            </Field>
            <Field label="Target amount (₹)">
              <Input type="number" min={0} step="any" value={form.targetAmount} onChange={(e) => setForm({ ...form, targetAmount: e.target.value })} required />
            </Field>
            <Field label="Saved so far (₹)">
              <Input type="number" min={0} step="any" value={form.currentAmount} onChange={(e) => setForm({ ...form, currentAmount: e.target.value })} />
            </Field>
            <Field label="Monthly contribution (₹)">
              <Input type="number" min={0} step="any" value={form.monthlyContribution} onChange={(e) => setForm({ ...form, monthlyContribution: e.target.value })} />
            </Field>
            <Field label="Expected return (% p.a.)">
              <Input type="number" min={0} step="0.5" value={form.expectedReturnPct} onChange={(e) => setForm({ ...form, expectedReturnPct: e.target.value })} />
            </Field>
            <Field label="Target date" className="col-span-2">
              <Input type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} required />
            </Field>
          </div>
          {me?.familyId && (
            <label className="flex items-center gap-2 text-xs font-medium text-secondary-ink">
              <input type="checkbox" checked={form.isFamilyGoal} onChange={(e) => setForm({ ...form, isFamilyGoal: e.target.checked })} />
              Shared family goal
            </label>
          )}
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
