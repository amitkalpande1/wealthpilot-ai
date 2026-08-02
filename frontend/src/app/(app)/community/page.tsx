'use client';

import { motion } from 'framer-motion';
import { BookOpen, Flame, Medal, TrendingUp, Trophy, Users } from 'lucide-react';
import { useApiQuery } from '@/lib/hooks';
import { formatPct, SERIES_COLORS } from '@/lib/format';
import { PageHeader, listItem, AnimatedList } from '@/components/layout/page-header';
import { Card, CardDescription, CardHeader, CardTitle, StatCard } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

interface LeaderboardRow {
  rank: number;
  alias: string;
  savingsRate: number;
  isYou: boolean;
}

interface AllocationSlice {
  type?: string;
  label?: string;
  pct: number;
}

interface Benchmarks {
  avgSavingsRate: number;
  avgAllocation: AllocationSlice[];
  yourSavingsRate: number;
  healthPercentile: number;
}

interface Challenge {
  challenge: string;
  streak: number;
  yourFamily: boolean;
  family?: string;
  alias?: string;
}

const LEARN_TOPICS: Array<{ title: string; body: string }> = [
  {
    title: 'Emergency funds first',
    body: 'Keep 6 months of expenses in a liquid fund or sweep-in FD before investing aggressively. It stops you from breaking long-term investments when life throws a surprise.',
  },
  {
    title: 'Why index funds win',
    body: 'Most active funds fail to beat their benchmark over 10 years after fees. A low-cost Nifty 50 or Sensex index fund captures market returns with expense ratios under 0.2%.',
  },
  {
    title: 'Term vs endowment insurance',
    body: 'Insurance and investment work best separately. A pure term plan buys 10-15x your annual income in cover for a fraction of an endowment premium; invest the difference.',
  },
  {
    title: 'Asset allocation beats stock picking',
    body: 'Your equity-debt-gold split explains most of your portfolio outcome. Set targets by goal horizon and rebalance yearly instead of chasing last year\'s winners.',
  },
  {
    title: 'Old vs new tax regime',
    body: 'The new regime has lower slab rates but drops most deductions. If your 80C, 80D and home-loan deductions exceed roughly 3.75 lakh, the old regime usually still wins.',
  },
];

function rankMedal(rank: number) {
  if (rank === 1) return <Trophy size={15} style={{ color: 'var(--status-warning)' }} aria-label="1st place" />;
  if (rank === 2) return <Medal size={15} style={{ color: 'var(--muted-ink)' }} aria-label="2nd place" />;
  if (rank === 3) return <Medal size={15} style={{ color: 'var(--series-2)' }} aria-label="3rd place" />;
  return <span className="text-xs font-medium text-muted-ink">#{rank}</span>;
}

function ordinal(n: number): string {
  const rem10 = n % 10;
  const rem100 = n % 100;
  if (rem10 === 1 && rem100 !== 11) return `${n}st`;
  if (rem10 === 2 && rem100 !== 12) return `${n}nd`;
  if (rem10 === 3 && rem100 !== 13) return `${n}rd`;
  return `${n}th`;
}

export default function CommunityPage() {
  const { data: leaderboard, isLoading } = useApiQuery<LeaderboardRow[]>(['community', 'leaderboard'], '/community/leaderboard');
  const { data: benchmarks } = useApiQuery<Benchmarks>(['community', 'benchmarks'], '/community/benchmarks');
  const { data: challenges } = useApiQuery<Challenge[]>(['community', 'challenges'], '/community/challenges');

  if (isLoading) return <PageSkeleton />;

  const savingsDelta = (benchmarks?.yourSavingsRate ?? 0) - (benchmarks?.avgSavingsRate ?? 0);
  const maxRate = Math.max(100, ...(leaderboard ?? []).map((r) => r.savingsRate));

  return (
    <div>
      <PageHeader
        title="Community"
        subtitle="See how your family compares — families are anonymized"
      />

      {/* Benchmarks */}
      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Community avg savings rate"
          value={formatPct(benchmarks?.avgSavingsRate)}
          icon={<Users size={15} />}
        />
        <StatCard
          label="Your savings rate"
          value={formatPct(benchmarks?.yourSavingsRate)}
          delta={`${savingsDelta >= 0 ? '+' : ''}${savingsDelta.toFixed(1)} pts vs avg`}
          deltaGood={savingsDelta >= 0}
        />
        <StatCard
          label="Financial health percentile"
          value={ordinal(Math.round(benchmarks?.healthPercentile ?? 0))}
          sub="of community health scores"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* Leaderboard */}
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Savings leaderboard</CardTitle>
              <CardDescription>Families ranked by savings rate. Families are anonymized.</CardDescription>
            </div>
          </CardHeader>
          {!leaderboard?.length ? (
            <EmptyState title="No leaderboard yet" hint="Rankings appear once families log some cashflow." />
          ) : (
            <div className="space-y-1">
              <AnimatedList>
                {leaderboard.map((row) => (
                  <motion.div
                    key={row.rank}
                    variants={listItem}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${row.isYou ? 'bg-primary/8' : ''}`}
                  >
                    <span className="flex w-7 shrink-0 justify-center">{rankMedal(row.rank)}</span>
                    <span className="w-40 shrink-0 truncate text-sm font-medium">
                      {row.alias}
                      {row.isYou && (
                        <Badge variant="primary" className="ml-2">
                          You
                        </Badge>
                      )}
                    </span>
                    <Progress
                      value={(row.savingsRate / maxRate) * 100}
                      className="flex-1"
                      color={row.isYou ? 'var(--primary)' : 'var(--series-3)'}
                    />
                    <span className="w-14 shrink-0 text-right text-sm font-semibold tabular-nums">
                      {formatPct(row.savingsRate)}
                    </span>
                  </motion.div>
                ))}
              </AnimatedList>
            </div>
          )}
        </Card>

        {/* Avg allocation */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Community avg allocation</CardTitle>
              <CardDescription>How families split their portfolios</CardDescription>
            </div>
          </CardHeader>
          {!benchmarks?.avgAllocation?.length ? (
            <EmptyState title="No allocation data yet" />
          ) : (
            <div className="space-y-3">
              {benchmarks.avgAllocation.map((slice, i) => (
                <div key={slice.label ?? slice.type ?? i}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-secondary-ink">{slice.label ?? slice.type ?? 'Other'}</span>
                    <span className="text-muted-ink tabular-nums">{formatPct(slice.pct)}</span>
                  </div>
                  <Progress value={slice.pct} color={SERIES_COLORS[i % SERIES_COLORS.length]} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Challenges */}
      <h3 className="mb-3 mt-8 text-sm font-semibold tracking-tight">Challenges</h3>
      {!challenges?.length ? (
        <EmptyState title="No active challenges" hint="Streaks start once families save or invest consistently." />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <AnimatedList>
            {challenges.map((ch, i) => (
              <motion.div key={`${ch.challenge}-${i}`} variants={listItem}>
                <Card className="flex h-full flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      {ch.challenge === 'SAVINGS_STREAK' ? <Flame size={16} /> : <TrendingUp size={16} />}
                    </span>
                    {ch.yourFamily && <Badge variant="primary">Your family</Badge>}
                  </div>
                  <div>
                    <p className="text-2xl font-semibold tracking-tight">
                      {ch.streak}
                      <span className="ml-1 text-sm font-normal text-muted-ink">month streak</span>
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-secondary-ink">
                      {ch.challenge === 'SAVINGS_STREAK' ? 'Savings streak' : 'Investment streak'}
                    </p>
                    <p className="text-xs text-muted-ink">{ch.family ?? ch.alias ?? 'Anonymous family'}</p>
                  </div>
                </Card>
              </motion.div>
            ))}
          </AnimatedList>
        </div>
      )}

      {/* Learn */}
      <h3 className="mb-3 mt-8 flex items-center gap-1.5 text-sm font-semibold tracking-tight">
        <BookOpen size={15} className="text-muted-ink" /> Learn
      </h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <AnimatedList>
          {LEARN_TOPICS.map((topic) => (
            <motion.div key={topic.title} variants={listItem}>
              <Card className="h-full">
                <h4 className="text-sm font-semibold">{topic.title}</h4>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-ink">{topic.body}</p>
              </Card>
            </motion.div>
          ))}
        </AnimatedList>
      </div>

      <p className="mt-6 text-center text-xs text-muted-ink">
        Families are anonymized — no names, balances or personal details are ever shared with the community.
      </p>
    </div>
  );
}
