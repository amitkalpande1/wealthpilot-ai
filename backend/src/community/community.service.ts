import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { num } from '../common/finance';

interface FamilyRate {
  familyId: string;
  name: string;
  savingsRate: number;
}

/** Excel-style letter for index 0 → A, 1 → B, ..., 26 → AA. */
function alphaLabel(index: number): string {
  let s = '';
  let i = index + 1;
  while (i > 0) {
    i--;
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26);
  }
  return s;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

@Injectable()
export class CommunityService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
  ) {}

  async leaderboard(user: AuthUser) {
    const rates = await this.familySavingsRates();
    return rates.map((r, i) => ({
      rank: i + 1,
      alias: `Family ${alphaLabel(i)}`,
      savingsRate: round1(r.savingsRate),
      isYou: r.familyId === user.familyId,
    }));
  }

  async benchmarks(user: AuthUser) {
    const [rates, investments] = await Promise.all([
      this.familySavingsRates(),
      this.prisma.investment.findMany({ select: { userId: true, type: true, currentValue: true } }),
    ]);

    const avgSavingsRate = rates.length
      ? rates.reduce((s, r) => s + r.savingsRate, 0) / rates.length
      : 0;

    // Per-user allocation percentages, averaged across users with holdings.
    const perUser = new Map<string, Map<string, number>>();
    for (const inv of investments) {
      const byType = perUser.get(inv.userId) ?? new Map<string, number>();
      byType.set(inv.type, (byType.get(inv.type) ?? 0) + num(inv.currentValue));
      perUser.set(inv.userId, byType);
    }
    const pctSums = new Map<string, number>();
    let usersWithHoldings = 0;
    for (const byType of perUser.values()) {
      const total = Array.from(byType.values()).reduce((s, v) => s + v, 0);
      if (total <= 0) continue;
      usersWithHoldings++;
      for (const [type, value] of byType.entries()) {
        pctSums.set(type, (pctSums.get(type) ?? 0) + (value / total) * 100);
      }
    }
    const avgAllocation = Array.from(pctSums.entries())
      .map(([type, sum]) => ({ type, avgPct: round1(sum / usersWithHoldings) }))
      .sort((a, b) => b.avgPct - a.avgPct);

    const yours = rates.find((r) => r.familyId === user.familyId);
    const yourSavingsRate = yours ? yours.savingsRate : await this.callerSavingsRate(user);

    const below = rates.filter((r) => r.savingsRate < yourSavingsRate).length;
    const healthPercentile = rates.length ? round1((below / rates.length) * 100) : 0;

    return {
      avgSavingsRate: round1(avgSavingsRate),
      avgAllocation,
      yourSavingsRate: round1(yourSavingsRate),
      healthPercentile,
    };
  }

  async challenges(user: AuthUser) {
    const entries = await this.prisma.challengeEntry.findMany({
      include: { family: { select: { name: true } } },
      orderBy: { streak: 'desc' },
    });

    const yourStreak = await this.savingsStreak(user);
    const result = entries.map((e) => {
      const yourFamily = e.familyId === user.familyId;
      return {
        challenge: e.challenge,
        streak: yourFamily && e.challenge === 'SAVINGS_STREAK' ? yourStreak : e.streak,
        family: e.family.name,
        yourFamily,
        updatedAt: e.updatedAt,
      };
    });

    // Ensure the caller's family always has a live SAVINGS_STREAK entry.
    if (user.familyId && !entries.some((e) => e.familyId === user.familyId && e.challenge === 'SAVINGS_STREAK')) {
      const family = await this.prisma.family.findUnique({
        where: { id: user.familyId },
        select: { name: true },
      });
      result.push({
        challenge: 'SAVINGS_STREAK',
        streak: yourStreak,
        family: family?.name ?? 'Your family',
        yourFamily: true,
        updatedAt: new Date(),
      });
    }

    return result.sort((a, b) => b.streak - a.streak);
  }

  // ─────────────────────────── helpers ───────────────────────────

  /** Savings rate per family over the last 3 months, ranked descending. */
  private async familySavingsRates(): Promise<FamilyRate[]> {
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 3, 1);

    const [families, incomes, expenses, rates] = await Promise.all([
      this.prisma.family.findMany({ include: { members: { select: { id: true } } } }),
      this.prisma.incomeRecord.findMany({
        where: { date: { gte: since } },
        select: { userId: true, amount: true, currency: true },
      }),
      this.prisma.expenseRecord.groupBy({
        by: ['userId'],
        where: { date: { gte: since } },
        _sum: { amount: true },
      }),
      this.fx.getRates(),
    ]);

    const incomeByUser = new Map<string, number>();
    for (const r of incomes) {
      incomeByUser.set(r.userId, (incomeByUser.get(r.userId) ?? 0) + this.fx.toInr(num(r.amount), r.currency, rates));
    }
    const expenseByUser = new Map(expenses.map((r) => [r.userId, num(r._sum.amount)]));

    return families
      .map((f) => {
        const income = f.members.reduce((s, m) => s + (incomeByUser.get(m.id) ?? 0), 0);
        const spent = f.members.reduce((s, m) => s + (expenseByUser.get(m.id) ?? 0), 0);
        const savingsRate = income > 0 ? ((income - spent) / income) * 100 : 0;
        return { familyId: f.id, name: f.name, savingsRate };
      })
      .sort((a, b) => b.savingsRate - a.savingsRate);
  }

  /** Fallback personal savings rate for callers without a family. */
  private async callerSavingsRate(user: AuthUser): Promise<number> {
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    const [incomes, expenseAgg, rates] = await Promise.all([
      this.prisma.incomeRecord.findMany({
        where: { userId: user.id, date: { gte: since } },
        select: { amount: true, currency: true },
      }),
      this.prisma.expenseRecord.aggregate({ where: { userId: user.id, date: { gte: since } }, _sum: { amount: true } }),
      this.fx.getRates(),
    ]);
    const income = incomes.reduce((s, r) => s + this.fx.toInr(num(r.amount), r.currency, rates), 0);
    const spent = num(expenseAgg._sum.amount);
    return income > 0 ? ((income - spent) / income) * 100 : 0;
  }

  /**
   * Consecutive recent months (walking backwards from last month) in which the
   * caller's family saved money (income > expenses).
   */
  private async savingsStreak(user: AuthUser): Promise<number> {
    const userIds = await this.scope.resolveUserIds(user, 'family');
    const now = new Date();
    const maxMonths = 24;
    const since = new Date(now.getFullYear(), now.getMonth() - maxMonths, 1);

    const [incomes, expenses, rates] = await Promise.all([
      this.prisma.incomeRecord.findMany({
        where: { userId: { in: userIds }, date: { gte: since } },
        select: { date: true, amount: true, currency: true },
      }),
      this.prisma.expenseRecord.findMany({
        where: { userId: { in: userIds }, date: { gte: since } },
        select: { date: true, amount: true },
      }),
      this.fx.getRates(),
    ]);

    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const incomeByMonth = new Map<string, number>();
    const expenseByMonth = new Map<string, number>();
    for (const r of incomes) {
      const k = key(new Date(r.date));
      incomeByMonth.set(k, (incomeByMonth.get(k) ?? 0) + this.fx.toInr(num(r.amount), r.currency, rates));
    }
    for (const r of expenses) {
      const k = key(new Date(r.date));
      expenseByMonth.set(k, (expenseByMonth.get(k) ?? 0) + num(r.amount));
    }

    let streak = 0;
    for (let i = 1; i <= maxMonths; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const k = key(d);
      const income = incomeByMonth.get(k) ?? 0;
      const spent = expenseByMonth.get(k) ?? 0;
      if (income > 0 && income > spent) streak++;
      else break;
    }
    return streak;
  }
}
