'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Landmark,
  TrendingUp,
  Target,
  ShieldCheck,
  Receipt,
  ListChecks,
  Bell,
  FolderLock,
  FileBarChart,
  Users,
  Settings,
  Shield,
  Compass,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/banks', label: 'Banks', icon: Landmark },
  { href: '/investments', label: 'Investments', icon: TrendingUp },
  { href: '/goals', label: 'Goals', icon: Target },
  { href: '/insurance', label: 'Insurance', icon: ShieldCheck },
  { href: '/tax', label: 'Tax', icon: Receipt },
  { href: '/tasks', label: 'Tasks', icon: ListChecks },
  { href: '/alerts', label: 'Alerts', icon: Bell },
  { href: '/documents', label: 'Documents', icon: FolderLock },
  { href: '/reports', label: 'Reports', icon: FileBarChart },
  { href: '/community', label: 'Community', icon: Users },
  { href: '/admin', label: 'Admin', icon: Shield, adminOnly: true },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();

  return (
    <aside className="glass fixed inset-y-4 left-4 z-40 hidden w-56 flex-col rounded-2xl p-4 lg:flex">
      <Link href="/dashboard" className="mb-6 flex items-center gap-2 px-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Compass size={18} />
        </span>
        <span className="text-sm font-semibold tracking-tight">WealthPilot AI</span>
      </Link>
      <nav className="flex-1 space-y-0.5 overflow-y-auto scrollbar-none">
        {NAV.filter((item) => !item.adminOnly || isAdmin).map((item) => {
          const active = pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                active
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-secondary-ink hover:bg-foreground/5 hover:text-foreground',
              )}
            >
              <Icon size={16} />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <p className="px-2 text-[10px] text-muted-ink">v1.0 · your financial OS</p>
    </aside>
  );
}

export function MobileNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const items = NAV.filter((i) => !i.adminOnly || isAdmin).slice(0, 5);
  return (
    <nav className="glass fixed inset-x-4 bottom-4 z-40 flex items-center justify-around rounded-2xl p-2 lg:hidden">
      {items.map((item) => {
        const active = pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-medium',
              active ? 'text-primary' : 'text-muted-ink',
            )}
          >
            <Icon size={18} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
