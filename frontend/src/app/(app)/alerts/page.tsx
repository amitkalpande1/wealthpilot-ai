'use client';

import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { format, formatDistanceToNow, isToday, isYesterday } from 'date-fns';
import {
  AlertTriangle,
  Banknote,
  Bell,
  BellPlus,
  Cake,
  CheckCheck,
  Clock,
  Receipt,
  Repeat,
  ShieldAlert,
  Target,
  type LucideIcon,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useApiQuery, useInvalidatingMutation } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { PageHeader, AnimatedList, listItem } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  channel: string;
  read: boolean;
  scheduledFor?: string | null;
  sentAt?: string | null;
  createdAt: string;
}

const TYPE_ICONS: Record<string, LucideIcon> = {
  SALARY_CREDITED: Banknote,
  SIP_UPCOMING: Repeat,
  SIP_FAILED: Repeat,
  LOW_BALANCE: AlertTriangle,
  EMERGENCY_FUND_LOW: AlertTriangle,
  INSURANCE_RENEWAL: ShieldAlert,
  POLICY_EXPIRY: ShieldAlert,
  TAX_DUE: Receipt,
  FD_MATURITY: Clock,
  GOAL_DELAYED: Target,
  BIRTHDAY: Cake,
};

function dayLabel(date: Date): string {
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  return format(date, 'd MMMM yyyy');
}

const EMPTY_REMINDER = { title: '', message: '', scheduledFor: '' };

export default function AlertsPage() {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reminder, setReminder] = useState<typeof EMPTY_REMINDER>(EMPTY_REMINDER);

  const { data: notifications, isLoading } = useApiQuery<AppNotification[]>(
    ['notifications', filter],
    filter === 'unread' ? '/notifications?unread=true' : '/notifications',
  );

  const markRead = useInvalidatingMutation((id: string) => api.patch(`/notifications/${id}/read`), [['notifications']]);
  const markAllRead = useInvalidatingMutation(() => api.post('/notifications/read-all'), [['notifications']]);

  const createReminder = useInvalidatingMutation(
    (payload: typeof EMPTY_REMINDER) =>
      api.post('/notifications', {
        title: payload.title,
        message: payload.message,
        scheduledFor: payload.scheduledFor ? new Date(payload.scheduledFor).toISOString() : undefined,
      }),
    [['notifications']],
    () => {
      setDialogOpen(false);
      setReminder(EMPTY_REMINDER);
    },
  );

  const groups = useMemo(() => {
    const sorted = [...(notifications ?? [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    const byDay = new Map<string, { label: string; items: AppNotification[] }>();
    for (const n of sorted) {
      const date = new Date(n.createdAt);
      const key = format(date, 'yyyy-MM-dd');
      const group = byDay.get(key) ?? { label: dayLabel(date), items: [] };
      group.items.push(n);
      byDay.set(key, group);
    }
    return [...byDay.values()];
  }, [notifications]);

  const unreadCount = notifications?.filter((n) => !n.read).length ?? 0;

  if (isLoading && !notifications) return <PageSkeleton />;

  return (
    <div>
      <PageHeader
        title="Alerts"
        subtitle="Notifications, reminders and money events"
        actions={
          <>
            <Button variant="secondary" onClick={() => markAllRead.mutate(undefined)} disabled={markAllRead.isPending || unreadCount === 0}>
              <CheckCheck size={15} /> Mark all read
            </Button>
            <Button onClick={() => setDialogOpen(true)}>
              <BellPlus size={15} /> New reminder
            </Button>
          </>
        }
      />

      <Tabs
        className="mb-4"
        tabs={[
          { value: 'all', label: 'All' },
          { value: 'unread', label: unreadCount > 0 ? `Unread (${unreadCount})` : 'Unread' },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {!groups.length ? (
        <EmptyState
          title={filter === 'unread' ? 'All caught up' : 'No notifications yet'}
          hint={filter === 'unread' ? 'No unread alerts right now.' : 'Money events and reminders will show up here.'}
        />
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.label}>
              <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted-ink">{group.label}</h2>
              <Card className="divide-y divide-hairline p-0">
                <AnimatedList>
                  {group.items.map((n) => {
                    const Icon = TYPE_ICONS[n.type] ?? Bell;
                    return (
                      <motion.button
                        key={n.id}
                        variants={listItem}
                        onClick={() => {
                          if (!n.read) markRead.mutate(n.id);
                        }}
                        className={cn(
                          'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-foreground/4',
                          !n.read && 'bg-primary/5',
                        )}
                      >
                        <span
                          className={cn(
                            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                            n.read ? 'bg-foreground/6 text-muted-ink' : 'bg-primary/12 text-primary',
                          )}
                        >
                          <Icon size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className={cn('text-sm', n.read ? 'font-medium text-secondary-ink' : 'font-semibold')}>{n.title}</span>
                            {!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-ink">{n.message}</span>
                        </span>
                        <span className="mt-0.5 shrink-0 text-[11px] text-muted-ink">
                          {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                        </span>
                      </motion.button>
                    );
                  })}
                </AnimatedList>
              </Card>
            </section>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title="New reminder">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createReminder.mutate(reminder);
          }}
          className="space-y-3"
        >
          <Field label="Title">
            <Input
              value={reminder.title}
              onChange={(e) => setReminder({ ...reminder, title: e.target.value })}
              required
              placeholder="Renew car insurance"
            />
          </Field>
          <Field label="Message">
            <Textarea
              value={reminder.message}
              onChange={(e) => setReminder({ ...reminder, message: e.target.value })}
              required
              placeholder="Policy expires on 15 Sep — compare quotes before renewing."
            />
          </Field>
          <Field label="Schedule for (optional)">
            <Input
              type="datetime-local"
              value={reminder.scheduledFor}
              onChange={(e) => setReminder({ ...reminder, scheduledFor: e.target.value })}
            />
          </Field>
          {createReminder.isError && <p className="text-xs text-status-critical">{(createReminder.error as Error).message}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createReminder.isPending}>
              {createReminder.isPending ? 'Creating…' : 'Create reminder'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
