'use client';

import { useState } from 'react';
import {
  Database,
  Flag,
  Loader2,
  ScrollText,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useApiQuery, useInvalidatingMutation } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/format';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardDescription, CardHeader, CardTitle, StatCard } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/input';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

interface Me {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'MEMBER';
  familyId: string | null;
}

interface AdminStats {
  users: number;
  families: number;
  investments: number;
  tasksCompleted: number;
}

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'MEMBER';
  familyId: string | null;
  family?: { id?: string; name: string } | null;
  _count?: Record<string, number>;
}

interface FeatureFlag {
  key: string;
  enabled: boolean;
  description?: string | null;
}

type FlagsResponse = FeatureFlag[] | Record<string, boolean>;

interface AuditLog {
  id: string;
  createdAt: string;
  action: string;
  entity: string;
  entityId?: string | null;
  user?: { name?: string; email?: string } | null;
  userEmail?: string | null;
  userId?: string | null;
}

function normalizeFlags(data: FlagsResponse | undefined): FeatureFlag[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  return Object.entries(data).map(([key, enabled]) => ({ key, enabled }));
}

function formatTime(value: string): string {
  return `${formatDate(value)} ${new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200',
        checked ? 'bg-primary' : 'bg-foreground/15',
        disabled && 'opacity-50',
      )}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200',
          checked && 'translate-x-5',
        )}
      />
    </button>
  );
}

export default function AdminPage() {
  const { data: me, isLoading: meLoading } = useApiQuery<Me>(['auth', 'me'], '/auth/me');
  const isAdmin = me?.role === 'ADMIN';

  const { data: stats } = useApiQuery<AdminStats>(['admin', 'stats'], '/admin/stats', isAdmin);
  const { data: users, isLoading: usersLoading } = useApiQuery<AdminUser[]>(['admin', 'users'], '/admin/users', isAdmin);
  const { data: flagsData } = useApiQuery<FlagsResponse>(['admin', 'feature-flags'], '/admin/feature-flags', isAdmin);
  const { data: logs } = useApiQuery<AuditLog[]>(['admin', 'audit-logs'], '/admin/audit-logs?limit=50', isAdmin);

  const [backupPending, setBackupPending] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);

  const updateRole = useInvalidatingMutation(
    (args: { id: string; role: 'ADMIN' | 'MEMBER' }) => api.patch(`/admin/users/${args.id}`, { role: args.role }),
    [['admin', 'users'], ['admin', 'audit-logs']],
  );

  const deleteUser = useInvalidatingMutation(
    (id: string) => api.delete(`/admin/users/${id}`),
    [['admin', 'users'], ['admin', 'stats'], ['admin', 'audit-logs']],
  );

  const toggleFlag = useInvalidatingMutation(
    (args: { key: string; enabled: boolean }) => api.patch(`/admin/feature-flags/${args.key}`, { enabled: args.enabled }),
    [['admin', 'feature-flags'], ['admin', 'audit-logs']],
  );

  const runBackup = async () => {
    setBackupPending(true);
    setBackupError(null);
    try {
      const data = await api.post<unknown>('/admin/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setBackupError((e as Error).message);
    } finally {
      setBackupPending(false);
    }
  };

  if (meLoading) return <PageSkeleton />;

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="Admin" />
        <EmptyState title="Admin access required" hint="This area is only available to administrators." />
      </div>
    );
  }

  const flags = normalizeFlags(flagsData);

  return (
    <div>
      <PageHeader
        title="Admin"
        subtitle="Users, feature flags, audit trail and backups"
        actions={
          <Button variant="secondary" onClick={runBackup} disabled={backupPending}>
            {backupPending ? <Loader2 size={15} className="animate-spin" /> : <Database size={15} />}
            Download backup
          </Button>
        }
      />

      {backupError && <p className="mb-3 text-xs text-status-critical">Backup failed: {backupError}</p>}

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Users" value={stats?.users ?? '—'} icon={<Users size={15} />} />
        <StatCard label="Families" value={stats?.families ?? '—'} icon={<UserCheck size={15} />} />
        <StatCard label="Investments tracked" value={stats?.investments ?? '—'} icon={<TrendingUp size={15} />} />
        <StatCard label="Tasks completed" value={stats?.tasksCompleted ?? '—'} />
      </div>

      {/* Users */}
      <Card className="mb-5">
        <CardHeader>
          <div>
            <CardTitle>Users</CardTitle>
            <CardDescription>Change roles inline. You cannot delete your own account.</CardDescription>
          </div>
        </CardHeader>
        {usersLoading ? (
          <PageSkeleton />
        ) : !users?.length ? (
          <EmptyState title="No users found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hairline text-xs text-muted-ink">
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 pr-3 font-medium">Email</th>
                  <th className="py-2 pr-3 font-medium">Role</th>
                  <th className="py-2 pr-3 font-medium">Family</th>
                  <th className="py-2 pr-3 font-medium">Records</th>
                  <th className="py-2 font-medium" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const counts = u._count
                    ? Object.entries(u._count)
                        .map(([k, v]) => `${v} ${k}`)
                        .join(' · ')
                    : '—';
                  return (
                    <tr key={u.id} className="border-b border-hairline/60 last:border-0">
                      <td className="py-2.5 pr-3 font-medium">
                        {u.name}
                        {u.id === me?.id && (
                          <Badge variant="primary" className="ml-2">
                            You
                          </Badge>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-secondary-ink">{u.email}</td>
                      <td className="py-2.5 pr-3">
                        <Select
                          value={u.role}
                          onChange={(e) => updateRole.mutate({ id: u.id, role: e.target.value as 'ADMIN' | 'MEMBER' })}
                          disabled={updateRole.isPending}
                          className="h-8 w-28 text-xs"
                          aria-label={`Role for ${u.name}`}
                        >
                          <option value="MEMBER">MEMBER</option>
                          <option value="ADMIN">ADMIN</option>
                        </Select>
                      </td>
                      <td className="py-2.5 pr-3 text-secondary-ink">{u.family?.name ?? '—'}</td>
                      <td className="py-2.5 pr-3 text-xs text-muted-ink">{counts}</td>
                      <td className="py-2.5 text-right">
                        <button
                          onClick={() => {
                            if (window.confirm(`Delete user ${u.email}? All their data will be removed.`)) deleteUser.mutate(u.id);
                          }}
                          disabled={u.id === me?.id || deleteUser.isPending}
                          className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-status-critical disabled:pointer-events-none disabled:opacity-40"
                          aria-label={`Delete ${u.name}`}
                          title={u.id === me?.id ? 'You cannot delete yourself' : 'Delete user'}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {(updateRole.isError || deleteUser.isError) && (
          <p className="mt-2 text-xs text-status-critical">
            {((updateRole.error ?? deleteUser.error) as Error).message}
          </p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Feature flags */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <Flag size={14} className="text-muted-ink" /> Feature flags
              </CardTitle>
              <CardDescription>Toggle features on or off for all users</CardDescription>
            </div>
          </CardHeader>
          {!flags.length ? (
            <EmptyState title="No feature flags" />
          ) : (
            <div className="space-y-1">
              {flags.map((flag) => (
                <div key={flag.key} className="flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-foreground/3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{flag.key}</p>
                    {flag.description && <p className="text-xs text-muted-ink">{flag.description}</p>}
                  </div>
                  <Toggle
                    checked={flag.enabled}
                    disabled={toggleFlag.isPending}
                    onChange={(enabled) => toggleFlag.mutate({ key: flag.key, enabled })}
                    label={`Toggle ${flag.key}`}
                  />
                </div>
              ))}
            </div>
          )}
          {toggleFlag.isError && <p className="mt-2 text-xs text-status-critical">{(toggleFlag.error as Error).message}</p>}
        </Card>

        {/* Audit log */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <ScrollText size={14} className="text-muted-ink" /> Audit log
              </CardTitle>
              <CardDescription>Last 50 recorded actions</CardDescription>
            </div>
          </CardHeader>
          {!logs?.length ? (
            <EmptyState title="No audit entries yet" />
          ) : (
            <div className="max-h-96 overflow-y-auto overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-surface/80 backdrop-blur">
                  <tr className="border-b border-hairline text-muted-ink">
                    <th className="py-2 pr-3 font-medium">Time</th>
                    <th className="py-2 pr-3 font-medium">User</th>
                    <th className="py-2 pr-3 font-medium">Action</th>
                    <th className="py-2 font-medium">Entity</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-b border-hairline/60 last:border-0">
                      <td className="whitespace-nowrap py-2 pr-3 text-muted-ink">{formatTime(log.createdAt)}</td>
                      <td className="py-2 pr-3">{log.user?.name ?? log.user?.email ?? log.userEmail ?? log.userId ?? '—'}</td>
                      <td className="py-2 pr-3">
                        <Badge variant="outline">{log.action}</Badge>
                      </td>
                      <td className="py-2 text-secondary-ink">
                        {log.entity}
                        {log.entityId ? ` · ${log.entityId.slice(0, 8)}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
