import { Injectable } from '@nestjs/common';
import { InvestmentType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { num, futureValue, sipFutureValue } from '../common/finance';

export const INVESTMENT_TYPE_LABELS: Record<InvestmentType, string> = {
  MUTUAL_FUND: 'Mutual Funds',
  STOCK: 'Stocks',
  ETF: 'ETFs',
  GOLD: 'Gold',
  BOND: 'Bonds',
  LIQUID_FUND: 'Liquid Funds',
  DEBT_FUND: 'Debt Funds',
  PPF: 'PPF',
  EPF: 'EPF',
  NPS: 'NPS',
  FIXED_DEPOSIT: 'Fixed Deposits',
  RECURRING_DEPOSIT: 'Recurring Deposits',
  REAL_ESTATE: 'Real Estate',
};

@Injectable()
export class AnalyticsService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
  ) {}

  /** Net worth snapshots, summed across scoped users per calendar day. */
  async netWorthHistory(user: AuthUser, scope?: string, months = 24) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - months, now.getDate());
    const snapshots = await this.prisma.netWorthSnapshot.findMany({
      where: { userId: { in: userIds }, date: { gte: since } },
      orderBy: { date: 'asc' },
    });
    const byDate = new Map<string, number>();
    for (const s of snapshots) {
      const key = s.date.toISOString().slice(0, 10);
      byDate.set(key, (byDate.get(key) ?? 0) + num(s.netWorth));
    }
    return [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, netWorth]) => ({ date, netWorth }));
  }

  /** Monthly income/expense grouping — same shape as the cashflow summary. */
  async cashflow(user: AuthUser, scope?: string, months = 12) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
    const [incomes, expenses, rates] = await Promise.all([
      this.prisma.incomeRecord.findMany({ where: { userId: { in: userIds }, date: { gte: start } } }),
      this.prisma.expenseRecord.findMany({ where: { userId: { in: userIds }, date: { gte: start } } }),
      this.fx.getRates(),
    ]);

    const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const incomeByMonth = new Map<string, number>();
    const expenseByMonth = new Map<string, number>();
    for (const r of incomes) {
      const k = monthKey(r.date);
      incomeByMonth.set(k, (incomeByMonth.get(k) ?? 0) + this.fx.toInr(num(r.amount), r.currency, rates));
    }
    for (const r of expenses) {
      const k = monthKey(r.date);
      expenseByMonth.set(k, (expenseByMonth.get(k) ?? 0) + num(r.amount));
    }

    const rows: Array<{ month: string; income: number; expenses: number; savings: number; savingsRate: number }> = [];
    for (let i = 0; i < months; i++) {
      const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
      if (d > now) break;
      const k = monthKey(d);
      const income = incomeByMonth.get(k) ?? 0;
      const exp = expenseByMonth.get(k) ?? 0;
      const savings = income - exp;
      rows.push({
        month: k,
        income,
        expenses: exp,
        savings,
        savingsRate: income > 0 ? (savings / income) * 100 : 0,
      });
    }

    const totalIncome = rows.reduce((s, m) => s + m.income, 0);
    const totalExpenses = rows.reduce((s, m) => s + m.expenses, 0);
    const withIncome = rows.filter((m) => m.income > 0);
    const avgSavingsRate =
      withIncome.length > 0 ? withIncome.reduce((s, m) => s + m.savingsRate, 0) / withIncome.length : 0;
    return { months: rows, avgSavingsRate, totalIncome, totalExpenses };
  }

  /** Current vs target allocation grouped by investment type. */
  async allocation(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const [investments, rates] = await Promise.all([
      this.prisma.investment.findMany({ where: { userId: { in: userIds } } }),
      this.fx.getRates(),
    ]);
    const total = investments.reduce(
      (s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates),
      0,
    );

    const byType = new Map<InvestmentType, { value: number; targets: number[] }>();
    for (const inv of investments) {
      const entry = byType.get(inv.type) ?? { value: 0, targets: [] };
      entry.value += this.fx.toInr(num(inv.currentValue), inv.currency, rates);
      if (inv.targetAllocationPct !== null && inv.targetAllocationPct !== undefined) {
        entry.targets.push(num(inv.targetAllocationPct));
      }
      byType.set(inv.type, entry);
    }

    return [...byType.entries()]
      .map(([type, { value, targets }]) => ({
        type,
        label: INVESTMENT_TYPE_LABELS[type],
        value,
        pct: total > 0 ? (value / total) * 100 : 0,
        targetPct: targets.length > 0 ? targets.reduce((s, t) => s + t, 0) / targets.length : null,
      }))
      .sort((a, b) => b.value - a.value);
  }

  /** Wealth projection: current corpus + active SIPs compounding monthly. */
  async projection(user: AuthUser, scope?: string, years = 20, returnPct = 11) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const [investments, banks, sips, rates] = await Promise.all([
      this.prisma.investment.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.bankAccount.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.sip.findMany({ where: { userId: { in: userIds }, active: true } }),
      this.fx.getRates(),
    ]);
    const corpus =
      investments.reduce((s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates), 0) +
      banks.reduce((s, b) => s + this.fx.toInr(num(b.balance), b.currency, rates), 0);
    const monthlySip = sips.reduce((s, x) => s + this.fx.toInr(num(x.amount), x.currency, rates), 0);

    const currentYear = new Date().getFullYear();
    const rows: Array<{ year: number; invested: number; value: number }> = [];
    for (let i = 1; i <= years; i++) {
      const m = i * 12;
      rows.push({
        year: currentYear + i,
        invested: corpus + monthlySip * m,
        value: futureValue(corpus, returnPct, m) + sipFutureValue(monthlySip, returnPct, m),
      });
    }
    return rows;
  }

  /** Total tax paid per financial year across scoped users. */
  async taxTrend(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const profiles = await this.prisma.taxProfile.findMany({ where: { userId: { in: userIds } } });
    const byFy = new Map<string, number>();
    for (const p of profiles) {
      const tax = num(p.taxPaid) + num(p.advanceTaxPaid) + num(p.tdsDeducted);
      byFy.set(p.financialYear, (byFy.get(p.financialYear) ?? 0) + tax);
    }
    return [...byFy.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([fy, tax]) => ({ fy, tax }));
  }
}
