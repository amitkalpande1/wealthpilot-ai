'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { api, getToken } from '@/lib/api';
import { Sidebar, MobileNav } from '@/components/layout/sidebar';
import { Topbar } from '@/components/layout/topbar';
import { PageSkeleton } from '@/components/ui/skeleton';
import { AssistantPanel } from '@/components/assistant/assistant-panel';

interface Me {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'MEMBER';
  familyId: string | null;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    if (!getToken()) router.replace('/login');
  }, [router]);

  const { data: me, isLoading } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => api.get<Me>('/auth/me'),
    enabled: typeof window !== 'undefined' && !!getToken(),
  });

  return (
    <div className="min-h-screen">
      <Sidebar isAdmin={me?.role === 'ADMIN'} />
      <div className="px-4 pb-24 pt-6 lg:pl-68 lg:pr-8 lg:pb-8">
        <div className="mx-auto max-w-7xl">
          {me && <Topbar user={me} />}
          {isLoading || !me ? <PageSkeleton /> : children}
        </div>
      </div>
      <MobileNav isAdmin={me?.role === 'ADMIN'} />
      {me && <AssistantPanel />}
    </div>
  );
}
