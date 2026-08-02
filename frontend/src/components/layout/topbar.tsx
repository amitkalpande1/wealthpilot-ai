'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Bell, LogOut, Moon, Sun, User as UserIcon, Users } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { api, setToken } from '@/lib/api';
import { useScope } from '@/lib/scope';
import { cn } from '@/lib/utils';

export function Topbar({ user }: { user: { name: string; familyId: string | null } }) {
  const { scope, setScope } = useScope();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const router = useRouter();

  useEffect(() => setMounted(true), []);

  const { data: unread } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => api.get<Array<unknown>>('/notifications?unread=true'),
    refetchInterval: 60_000,
  });

  const logout = () => {
    setToken(null);
    router.push('/login');
  };

  return (
    <header className="mb-6 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <h1 className="hidden text-lg font-semibold tracking-tight sm:block">
          Hello, {user.name.split(' ')[0]}
        </h1>
        {user.familyId && (
          <div className="glass inline-flex items-center gap-1 rounded-xl p-1">
            {(['me', 'family'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                  scope === s ? 'bg-primary text-primary-foreground' : 'text-secondary-ink hover:bg-foreground/5',
                )}
              >
                {s === 'me' ? <UserIcon size={13} /> : <Users size={13} />}
                {s === 'me' ? 'Me' : 'Family'}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Link
          href="/alerts"
          className="glass relative flex h-9 w-9 items-center justify-center rounded-xl text-secondary-ink hover:text-foreground"
          aria-label="Alerts"
        >
          <Bell size={16} />
          {!!unread?.length && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-critical px-1 text-[9px] font-bold text-white">
              {unread.length}
            </span>
          )}
        </Link>
        <button
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
          className="glass flex h-9 w-9 items-center justify-center rounded-xl text-secondary-ink hover:text-foreground"
          aria-label="Toggle theme"
        >
          {mounted && (resolvedTheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />)}
        </button>
        <button
          onClick={logout}
          className="glass flex h-9 w-9 items-center justify-center rounded-xl text-secondary-ink hover:text-status-critical"
          aria-label="Log out"
        >
          <LogOut size={16} />
        </button>
      </div>
    </header>
  );
}
