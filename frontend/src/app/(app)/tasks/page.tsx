'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  CircleDot,
  ClipboardList,
  Link2,
  Pencil,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useScopedQuery, useInvalidatingMutation } from '@/lib/hooks';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageHeader, AnimatedList, listItem } from '@/components/layout/page-header';
import { StatCard, Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
type TaskCategory = 'INVESTMENT' | 'INSURANCE' | 'TAX' | 'BANKING' | 'GOAL' | 'DOCUMENT' | 'REVIEW' | 'GENERAL';
type Recurrence = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

interface Task {
  id: string;
  title: string;
  description?: string | null;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate?: string | null;
  reminderAt?: string | null;
  recurrence: Recurrence;
  notes?: string | null;
  aiGenerated: boolean;
  completedAt?: string | null;
  parentId?: string | null;
  dependsOnId?: string | null;
  dependsOn?: { id: string; title: string; status: TaskStatus } | null;
  subtasks?: Task[];
  user?: { id: string; name: string };
}

interface TaskSummary {
  pending: number;
  inProgress: number;
  completed: number;
  overdue: number;
  upcoming: Array<{ id: string; title: string; dueDate: string | null }>;
}

const CATEGORIES: TaskCategory[] = ['INVESTMENT', 'INSURANCE', 'TAX', 'BANKING', 'GOAL', 'DOCUMENT', 'REVIEW', 'GENERAL'];
const PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const RECURRENCES: Recurrence[] = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];

const PRIORITY_VARIANT: Record<TaskPriority, 'default' | 'primary' | 'warning' | 'critical'> = {
  LOW: 'default',
  MEDIUM: 'primary',
  HIGH: 'warning',
  CRITICAL: 'critical',
};

type StatusTab = 'ALL' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

const STATUS_TABS: Array<{ value: StatusTab; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'COMPLETED', label: 'Completed' },
];

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  PENDING: 'IN_PROGRESS',
  IN_PROGRESS: 'COMPLETED',
  COMPLETED: 'PENDING',
  CANCELLED: 'PENDING',
};

function StatusIcon({ status }: { status: TaskStatus }) {
  if (status === 'COMPLETED') return <CheckCircle2 size={20} className="text-status-good" />;
  if (status === 'IN_PROGRESS') return <CircleDot size={20} className="text-primary" />;
  return <Circle size={20} className="text-muted-ink" />;
}

function isOverdue(task: Task): boolean {
  return !!task.dueDate && task.status !== 'COMPLETED' && new Date(task.dueDate) < new Date();
}

const EMPTY_FORM = {
  title: '',
  description: '',
  category: 'GENERAL' as TaskCategory,
  priority: 'MEDIUM' as TaskPriority,
  dueDate: '',
  reminderAt: '',
  recurrence: 'NONE' as Recurrence,
  notes: '',
  dependsOnId: '',
};

export default function TasksPage() {
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [category, setCategory] = useState<'ALL' | TaskCategory>('ALL');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [form, setForm] = useState<typeof EMPTY_FORM>(EMPTY_FORM);
  const [subtaskTitle, setSubtaskTitle] = useState('');

  const params = new URLSearchParams();
  if (statusTab !== 'ALL') params.set('status', statusTab);
  if (category !== 'ALL') params.set('category', category);
  const qs = params.toString();

  const { data: tasks, isLoading } = useScopedQuery<Task[]>(['tasks', 'list', statusTab, category], `/tasks${qs ? `?${qs}` : ''}`);
  const { data: allTasks } = useScopedQuery<Task[]>(['tasks', 'options'], '/tasks');
  const { data: summary } = useScopedQuery<TaskSummary>(['tasks', 'summary'], '/tasks/summary');

  const setStatus = useInvalidatingMutation(
    ({ id, status }: { id: string; status: TaskStatus }) => api.patch(`/tasks/${id}/status`, { status }),
    [['tasks']],
  );

  const save = useInvalidatingMutation(
    (payload: typeof EMPTY_FORM) => {
      const body = {
        title: payload.title,
        description: payload.description || undefined,
        category: payload.category,
        priority: payload.priority,
        dueDate: payload.dueDate ? new Date(payload.dueDate).toISOString() : undefined,
        reminderAt: payload.reminderAt ? new Date(payload.reminderAt).toISOString() : undefined,
        recurrence: payload.recurrence,
        notes: payload.notes || undefined,
        dependsOnId: payload.dependsOnId || undefined,
      };
      return editing ? api.patch(`/tasks/${editing.id}`, body) : api.post('/tasks', body);
    },
    [['tasks']],
    () => setDialogOpen(false),
  );

  const addSubtask = useInvalidatingMutation(
    ({ parentId, title }: { parentId: string; title: string }) => api.post('/tasks', { title, parentId }),
    [['tasks']],
    () => setSubtaskTitle(''),
  );

  const remove = useInvalidatingMutation((id: string) => api.delete(`/tasks/${id}`), [['tasks']]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setSubtaskTitle('');
    setDialogOpen(true);
  };

  const openEdit = (task: Task) => {
    setEditing(task);
    setForm({
      title: task.title,
      description: task.description ?? '',
      category: task.category,
      priority: task.priority,
      dueDate: task.dueDate ? task.dueDate.slice(0, 10) : '',
      reminderAt: task.reminderAt ? task.reminderAt.slice(0, 16) : '',
      recurrence: task.recurrence,
      notes: task.notes ?? '',
      dependsOnId: task.dependsOnId ?? '',
    });
    setSubtaskTitle('');
    setDialogOpen(true);
  };

  const dependencyOf = (task: Task): { title: string; status: TaskStatus } | null => {
    if (!task.dependsOnId) return null;
    if (task.dependsOn) return task.dependsOn;
    const found = allTasks?.find((t) => t.id === task.dependsOnId);
    return found ? { title: found.title, status: found.status } : null;
  };

  if (isLoading && !tasks) return <PageSkeleton />;

  const nextUp = summary?.upcoming?.[0];
  const editingSubtasks = editing ? (allTasks?.find((t) => t.id === editing.id)?.subtasks ?? editing.subtasks ?? []) : [];

  return (
    <div>
      <PageHeader
        title="Tasks"
        subtitle="Your financial to-dos, reminders and AI-suggested actions"
        actions={
          <Button onClick={openCreate}>
            <Plus size={15} /> New task
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending" value={summary?.pending ?? 0} icon={<ClipboardList size={15} />} sub={`${summary?.inProgress ?? 0} in progress`} />
        <StatCard
          label="Overdue"
          value={<span className={cn((summary?.overdue ?? 0) > 0 && 'text-status-critical')}>{summary?.overdue ?? 0}</span>}
          icon={<CalendarClock size={15} />}
        />
        <StatCard label="Completed" value={summary?.completed ?? 0} icon={<CheckCircle2 size={15} />} />
        <StatCard label="Next due" value={nextUp ? formatDate(nextUp.dueDate) : '—'} sub={nextUp?.title ?? 'nothing scheduled'} />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={STATUS_TABS} value={statusTab} onChange={setStatusTab} />
        <Select value={category} onChange={(e) => setCategory(e.target.value as 'ALL' | TaskCategory)} className="w-44">
          <option value="ALL">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>

      {!tasks?.length ? (
        <EmptyState title="No tasks match these filters" hint="Create a task or let the AI advisor suggest one." />
      ) : (
        <div className="space-y-3">
          <AnimatedList>
            {tasks.map((task) => {
              const dependency = dependencyOf(task);
              const blocked = !!dependency && dependency.status !== 'COMPLETED';
              const overdue = isOverdue(task);
              return (
                <motion.div key={task.id} variants={listItem}>
                  <Card className={cn('flex gap-3 p-4', task.status === 'COMPLETED' && 'opacity-70')}>
                    <button
                      onClick={() => setStatus.mutate({ id: task.id, status: NEXT_STATUS[task.status] })}
                      className={cn('mt-0.5 h-fit shrink-0 rounded-full transition-opacity hover:opacity-70', blocked && 'opacity-40')}
                      title={blocked ? `Blocked by: ${dependency?.title}` : `Mark ${NEXT_STATUS[task.status].replace('_', ' ').toLowerCase()}`}
                      aria-label="Cycle status"
                    >
                      <StatusIcon status={task.status} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className={cn('text-sm font-semibold', task.status === 'COMPLETED' && 'line-through')}>{task.title}</h3>
                        <Badge>{task.category}</Badge>
                        <Badge variant={PRIORITY_VARIANT[task.priority]}>{task.priority}</Badge>
                        {task.recurrence !== 'NONE' && (
                          <Badge variant="outline">
                            <Repeat size={11} /> {task.recurrence}
                          </Badge>
                        )}
                        {task.aiGenerated && (
                          <Badge variant="primary">
                            <Sparkles size={11} /> AI
                          </Badge>
                        )}
                        {overdue && <Badge variant="critical">Overdue</Badge>}
                      </div>
                      {task.description && <p className="mt-1 text-xs text-secondary-ink">{task.description}</p>}
                      {blocked && dependency && (
                        <p className="mt-1 flex items-center gap-1 text-xs text-status-warning">
                          <Link2 size={12} /> Blocked by: {dependency.title}
                        </p>
                      )}
                      {!!task.subtasks?.length && (
                        <ul className="mt-2 space-y-1">
                          {task.subtasks.map((sub) => (
                            <li key={sub.id} className="flex items-center gap-2 text-xs">
                              <input
                                type="checkbox"
                                checked={sub.status === 'COMPLETED'}
                                onChange={(e) =>
                                  setStatus.mutate({ id: sub.id, status: e.target.checked ? 'COMPLETED' : 'PENDING' })
                                }
                              />
                              <span className={cn(sub.status === 'COMPLETED' && 'text-muted-ink line-through')}>{sub.title}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {task.notes && <p className="mt-2 rounded-lg bg-foreground/4 p-2 text-xs text-muted-ink">{task.notes}</p>}
                      <div className="mt-2 flex items-center gap-3 text-xs text-muted-ink">
                        {task.dueDate && (
                          <span className={cn('flex items-center gap-1', overdue && 'font-medium text-status-critical')}>
                            <CalendarClock size={12} /> Due {formatDate(task.dueDate)}
                          </span>
                        )}
                        {task.user && <span>{task.user.name}</span>}
                      </div>
                    </div>
                    <div className="flex h-fit gap-1">
                      <button onClick={() => openEdit(task)} className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5" aria-label="Edit">
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Delete task "${task.title}"?`)) remove.mutate(task.id);
                        }}
                        className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-status-critical"
                        aria-label="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </AnimatedList>
        </div>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? 'Edit task' : 'New task'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
          className="space-y-3"
        >
          <Field label="Title">
            <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required placeholder="File ITR before July 31" />
          </Field>
          <Field label="Description">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as TaskCategory })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Due date">
              <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </Field>
            <Field label="Reminder at">
              <Input type="datetime-local" value={form.reminderAt} onChange={(e) => setForm({ ...form, reminderAt: e.target.value })} />
            </Field>
            <Field label="Recurrence">
              <Select value={form.recurrence} onChange={(e) => setForm({ ...form, recurrence: e.target.value as Recurrence })}>
                {RECURRENCES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Depends on">
              <Select value={form.dependsOnId} onChange={(e) => setForm({ ...form, dependsOnId: e.target.value })}>
                <option value="">None</option>
                {allTasks
                  ?.filter((t) => t.id !== editing?.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
          <Field label="Notes">
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>

          {editing && (
            <div className="rounded-xl border border-border p-3">
              <p className="mb-2 text-xs font-medium text-secondary-ink">Subtasks</p>
              {!!editingSubtasks.length && (
                <ul className="mb-2 space-y-1">
                  {editingSubtasks.map((sub) => (
                    <li key={sub.id} className="flex items-center justify-between text-xs">
                      <span className={cn(sub.status === 'COMPLETED' && 'text-muted-ink line-through')}>{sub.title}</span>
                      <button
                        type="button"
                        onClick={() => remove.mutate(sub.id)}
                        className="rounded p-1 text-muted-ink hover:text-status-critical"
                        aria-label="Delete subtask"
                      >
                        <Trash2 size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2">
                <Input
                  value={subtaskTitle}
                  onChange={(e) => setSubtaskTitle(e.target.value)}
                  placeholder="Add subtask…"
                  className="h-9"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-9"
                  disabled={!subtaskTitle.trim() || addSubtask.isPending}
                  onClick={() => addSubtask.mutate({ parentId: editing.id, title: subtaskTitle.trim() })}
                >
                  <Plus size={14} /> Add
                </Button>
              </div>
            </div>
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
