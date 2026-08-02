import { Injectable } from '@nestjs/common';
import { InvestmentType, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import {
  num,
  futureValue,
  sipFutureValue,
  monthsBetween,
  nextOccurrence,
  computeTaxOldRegime,
  computeTaxNewRegime,
} from '../common/finance';
import { AdvisorService } from '../advisor/advisor.service';

const TYPE_LABELS: Record<InvestmentType, string> = {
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
export class DashboardService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
    private advisor: AdvisorService,
  ) {}

  async get(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const rates = await this.fx.getRates();
    const now = new Date();
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const currMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const fy = this.currentFy(now);
    const goalWhere =
      scope === 'family' && user.familyId
        ? { OR: [{ userId: { in: userIds } }, { familyId: user.familyId }] }
        : { userId: { in: userIds } };

    const [
      users,
      banks,
      investments,
      sips,
      goals,
      insurances,
      loans,
      snapshots,
      tasks,
      alerts,
      recentTxns,
      recentIncomes,
      completedTasks,
      prevMonthIncomes,
      prevMonthExpenses,
      taxProfiles,
      recommendations,
    ] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: userIds } } }),
      this.prisma.bankAccount.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.investment.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.sip.findMany({ where: { userId: { in: userIds }, active: true } }),
      this.prisma.goal.findMany({ where: goalWhere }),
      this.prisma.insurance.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.loan.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.netWorthSnapshot.findMany({
        where: { userId: { in: userIds } },
        orderBy: { date: 'asc' },
      }),
      this.prisma.task.findMany({ where: { userId: { in: userIds }, parentId: null } }),
      this.prisma.notification.findMany({
        where: { userId: user.id, read: false },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      this.prisma.investmentTxn.findMany({
        where: { investment: { userId: { in: userIds } } },
        orderBy: { date: 'desc' },
        take: 10,
        include: { investment: { select: { name: true } } },
      }),
      this.prisma.incomeRecord.findMany({
        where: { userId: { in: userIds } },
        orderBy: { date: 'desc' },
        take: 10,
      }),
      this.prisma.task.findMany({
        where: { userId: { in: userIds }, status: TaskStatus.COMPLETED, completedAt: { not: null } },
        orderBy: { completedAt: 'desc' },
        take: 10,
      }),
      this.prisma.incomeRecord.findMany({
        where: { userId: { in: userIds }, date: { gte: prevMonthStart, lt: currMonthStart } },
      }),
      this.prisma.expenseRecord.findMany({
        where: { userId: { in: userIds }, date: { gte: prevMonthStart, lt: currMonthStart } },
      }),
      this.prisma.taxProfile.findMany({ where: { userId: { in: userIds }, financialYear: fy } }),
      this.advisor.recommendations(user, scope),
    ]);

    const caller = users.find((u) => u.id === user.id) ?? users[0];

    // ── Cash, assets, liabilities (all INR; native balances converted) ──
    const cash = banks.reduce((s, b) => s + this.fx.toInr(num(b.balance), b.currency, rates), 0);
    const investTotal = investments.reduce(
      (s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates),
      0,
    );

    const sumTypes = (...types: InvestmentType[]) =>
      investments
        .filter((i) => types.includes(i.type))
        .reduce((s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates), 0);
    const assets = {
      mutualFunds: sumTypes('MUTUAL_FUND'),
      stocks: sumTypes('STOCK', 'ETF'),
      gold: sumTypes('GOLD'),
      fd: sumTypes('FIXED_DEPOSIT', 'RECURRING_DEPOSIT'),
      epf: sumTypes('EPF'),
      nps: sumTypes('NPS'),
      ppf: sumTypes('PPF'),
      realEstate: sumTypes('REAL_ESTATE'),
      other: sumTypes('BOND', 'LIQUID_FUND', 'DEBT_FUND'),
    };

    const loanOutstanding = loans
      .filter((l) => l.type !== 'CREDIT_CARD')
      .reduce((s, l) => s + num(l.outstanding), 0);
    const ccOutstanding = loans
      .filter((l) => l.type === 'CREDIT_CARD')
      .reduce((s, l) => s + num(l.outstanding), 0);
    const liabilities = { loans: loanOutstanding, creditCards: ccOutstanding };
    const netWorth = investTotal + cash - loanOutstanding - ccOutstanding;

    const insuranceCover = {
      life: insurances
        .filter((i) => i.type === 'LIFE' || i.type === 'TERM')
        .reduce((s, i) => s + num(i.coverageAmount), 0),
      health: insurances.filter((i) => i.type === 'HEALTH').reduce((s, i) => s + num(i.coverageAmount), 0),
    };

    // ── Monthly flows (INR) ──
    let monthlyIncome = users.reduce(
      (s, u) => s + this.fx.toInr(num(u.monthlySalary), u.salaryCurrency, rates),
      0,
    );
    if (monthlyIncome === 0)
      monthlyIncome = prevMonthIncomes.reduce((s, r) => s + this.fx.toInr(num(r.amount), r.currency, rates), 0);
    let monthlyExpenses = users.reduce((s, u) => s + num(u.monthlyExpenses), 0);
    if (monthlyExpenses === 0) monthlyExpenses = prevMonthExpenses.reduce((s, r) => s + num(r.amount), 0);
    const monthlySavings = monthlyIncome - monthlyExpenses;
    const monthlyInvestment = sips.reduce(
      (s, x) => s + this.fx.toInr(num(x.amount), x.currency, rates),
      0,
    );
    const savingsRate = monthlyIncome > 0 ? (monthlySavings / monthlyIncome) * 100 : 0;
    const annualIncome = users.reduce(
      (s, u) => s + this.fx.toInr(num(u.monthlySalary), u.salaryCurrency, rates) * 12 + num(u.annualBonus),
      0,
    );
    const annualExpenses = monthlyExpenses * 12;

    // ── Emergency fund ──
    const efTarget = users.reduce((s, u) => s + num(u.emergencyFundTarget), 0);
    const efGoals = goals.filter((g) => g.type === 'EMERGENCY_FUND');
    const efCurrent =
      efGoals.length > 0
        ? efGoals.reduce((s, g) => s + num(g.currentAmount), 0)
        : investments
            .filter((i) => i.type === 'LIQUID_FUND' || i.type === 'FIXED_DEPOSIT')
            .reduce((s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates), 0);
    const efMonths = monthlyExpenses > 0 ? efCurrent / monthlyExpenses : 0;
    const emergencyFund = { current: efCurrent, target: efTarget, months: efMonths };

    // ── Health score ──
    const savingsScore = Math.min(25, savingsRate > 0 ? (savingsRate / 30) * 25 : 0);
    const efScore = Math.min(20, (efMonths / 6) * 20);
    const lifeScore =
      annualIncome > 0 ? Math.min(10, (insuranceCover.life / (10 * annualIncome)) * 10) : 0;
    const healthScorePart = Math.min(10, (insuranceCover.health / 1000000) * 10);
    const distinctTypes = new Set(investments.map((i) => i.type)).size;
    const diversificationScore = Math.min(15, (distinctTypes / 4) * 15);
    const totalEmi = loans.reduce((s, l) => s + num(l.emi), 0);
    const emiRatio = monthlyIncome > 0 ? (totalEmi / monthlyIncome) * 100 : 0;
    const emiScore = emiRatio <= 30 ? 15 : Math.max(0, 15 * (1 - (emiRatio - 30) / 70));
    const highUtil = loans.some(
      (l) => l.type === 'CREDIT_CARD' && num(l.creditLimit) > 0 && num(l.outstanding) / num(l.creditLimit) > 0.3,
    );
    const utilScore = highUtil ? 0 : 5;
    const factors = [
      {
        name: 'Savings rate',
        score: Math.round(savingsScore),
        max: 25,
        note: `Saving ${savingsRate.toFixed(1)}% of income (30%+ scores full marks)`,
      },
      {
        name: 'Emergency fund',
        score: Math.round(efScore),
        max: 20,
        note: `${efMonths.toFixed(1)} months of expenses covered (6+ months scores full marks)`,
      },
      {
        name: 'Insurance adequacy',
        score: Math.round(lifeScore + healthScorePart),
        max: 20,
        note: 'Life cover vs 10x income and health cover vs ₹10L',
      },
      {
        name: 'Diversification',
        score: Math.round(diversificationScore),
        max: 15,
        note: `${distinctTypes} investment type${distinctTypes === 1 ? '' : 's'} held (4+ scores full marks)`,
      },
      {
        name: 'Debt management',
        score: Math.round(emiScore + utilScore),
        max: 20,
        note: `EMIs are ${emiRatio.toFixed(1)}% of income${highUtil ? '; credit card utilization above 30%' : ''}`,
      },
    ];
    const score = Math.round(Math.min(100, factors.reduce((s, f) => s + f.score, 0)));
    const grade = score >= 90 ? 'A+' : score >= 75 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : 'D';
    const healthScore = { score, grade, factors };

    // ── Tasks ──
    const isOpen = (s: TaskStatus) => s === 'PENDING' || s === 'IN_PROGRESS';
    const upcomingTasks = tasks
      .filter((t) => isOpen(t.status) && t.dueDate && t.dueDate >= now)
      .sort((a, b) => (a.dueDate as Date).getTime() - (b.dueDate as Date).getTime())
      .slice(0, 5)
      .map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, priority: t.priority, category: t.category }));
    const taskStats = {
      pending: tasks.filter((t) => t.status === 'PENDING').length,
      overdue: tasks.filter((t) => isOpen(t.status) && t.dueDate && t.dueDate < now).length,
      completed: tasks.filter((t) => t.status === 'COMPLETED').length,
      upcoming: upcomingTasks,
    };

    // ── Upcoming SIPs & renewals ──
    const upcomingSips = sips
      .map((s) => ({
        id: s.id,
        name: s.name,
        amount: num(s.amount),
        currency: s.currency,
        amountInr: this.fx.toInr(num(s.amount), s.currency, rates),
        nextDate: nextOccurrence(s.dayOfMonth, now),
      }))
      .sort((a, b) => a.nextDate.getTime() - b.nextDate.getTime())
      .slice(0, 5);
    const in60Days = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
    const upcomingRenewals = insurances
      .filter((i) => i.renewalDate >= now && i.renewalDate <= in60Days)
      .sort((a, b) => a.renewalDate.getTime() - b.renewalDate.getTime())
      .map((i) => ({ id: i.id, provider: i.provider, type: i.type, renewalDate: i.renewalDate, premium: num(i.premium) }));

    // ── Tax due (current FY, recommended regime) ──
    let taxDue = 0;
    for (const p of taxProfiles) {
      const gross =
        num(p.grossSalary) + num(p.otherIncome) + num(p.savingsInterest) + num(p.capitalGains) + num(p.dividendIncome);
      const deductionsTotal = Object.values((p.deductions ?? {}) as Record<string, unknown>).reduce<number>(
        (s, v) => s + num(v),
        0,
      );
      const oldRegime = computeTaxOldRegime(gross, deductionsTotal);
      const newRegime = computeTaxNewRegime(gross);
      const recommendedTotal = Math.min(oldRegime.total, newRegime.total);
      const paid = num(p.taxPaid) + num(p.advanceTaxPaid) + num(p.tdsDeducted);
      taxDue += Math.max(0, recommendedTotal - paid);
    }

    // ── Allocation (INR values) ──
    const byType = new Map<InvestmentType, number>();
    for (const inv of investments) {
      byType.set(
        inv.type,
        (byType.get(inv.type) ?? 0) + this.fx.toInr(num(inv.currentValue), inv.currency, rates),
      );
    }
    const allocation = [...byType.entries()]
      .map(([type, value]) => ({
        type,
        label: TYPE_LABELS[type],
        value,
        pct: investTotal > 0 ? (value / investTotal) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value);

    // ── Net worth history & growth ──
    const byDate = new Map<string, number>();
    for (const s of snapshots) {
      const key = s.date.toISOString().slice(0, 10);
      byDate.set(key, (byDate.get(key) ?? 0) + num(s.netWorth));
    }
    const fullHistory = [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, nw]) => ({ date, netWorth: nw }));
    const netWorthHistory = fullHistory.slice(-24);
    let yearlyGrowthPct = 0;
    const yearAgoKey = new Date(now.getFullYear(), now.getMonth() - 11, now.getDate())
      .toISOString()
      .slice(0, 10);
    const yearAgo = [...fullHistory].reverse().find((h) => h.date <= yearAgoKey);
    if (yearAgo && yearAgo.netWorth > 0) {
      yearlyGrowthPct = (netWorth / yearAgo.netWorth - 1) * 100;
    }

    // ── Projection, FIRE & retirement ──
    const corpus = investTotal + cash;
    const projectedWealth: Array<{ year: number; value: number }> = [];
    for (let i = 1; i <= 20; i++) {
      const m = i * 12;
      projectedWealth.push({
        year: now.getFullYear() + i,
        value: futureValue(corpus, 11, m) + sipFutureValue(monthlyInvestment, 11, m),
      });
    }

    const fireNumber = 25 * annualExpenses;
    const fire = { fireNumber, progressPct: fireNumber > 0 ? (netWorth / fireNumber) * 100 : 0 };

    const yearsToRetire = caller ? Math.max(0, caller.retirementAge - caller.currentAge) : 0;
    const retireMonths = yearsToRetire * 12;
    const targetCorpus = 25 * annualExpenses * Math.pow(1.06, yearsToRetire);
    const projectedCorpus =
      futureValue(corpus, 11, retireMonths) + sipFutureValue(monthlyInvestment, 11, retireMonths);
    const retirement = {
      targetCorpus,
      projectedCorpus,
      progressPct: targetCorpus > 0 ? (projectedCorpus / targetCorpus) * 100 : 0,
      onTrack: targetCorpus > 0 ? projectedCorpus >= targetCorpus : true,
    };

    // ── Goals ──
    const goalList = goals.map((g) => {
      const months = Math.max(0, monthsBetween(now, g.targetDate));
      const projected =
        futureValue(num(g.currentAmount), num(g.expectedReturnPct), months) +
        sipFutureValue(num(g.monthlyContribution), num(g.expectedReturnPct), months);
      return {
        id: g.id,
        name: g.name,
        completionPct: num(g.targetAmount) > 0 ? (num(g.currentAmount) / num(g.targetAmount)) * 100 : 0,
        onTrack: projected >= num(g.targetAmount),
      };
    });

    // ── AI suggestions & activity ──
    const aiSuggestions = recommendations.slice(0, 5).map((r) => ({
      id: r.id,
      title: r.title,
      detail: r.detail,
      severity: r.severity,
      category: r.category,
    }));

    const recentActivity = [
      ...recentTxns.map((t) => ({
        date: t.date,
        type: 'INVESTMENT',
        title: `${t.type} ₹${Math.round(num(t.amount)).toLocaleString('en-IN')} — ${t.investment.name}`,
      })),
      ...recentIncomes.map((r) => ({
        date: r.date,
        type: 'INCOME',
        title: `${r.type} ₹${Math.round(num(r.amount)).toLocaleString('en-IN')}${r.description ? ` — ${r.description}` : ''}`,
      })),
      ...completedTasks.map((t) => ({
        date: t.completedAt as Date,
        type: 'TASK',
        title: `Completed: ${t.title}`,
      })),
    ]
      .sort((a, b) => b.date.getTime() - a.date.getTime())
      .slice(0, 10);

    return {
      netWorth,
      cash,
      bankBalance: cash,
      emergencyFund,
      assets,
      liabilities,
      insuranceCover,
      monthlyIncome,
      monthlyExpenses,
      monthlySavings,
      monthlyInvestment,
      savingsRate,
      healthScore,
      tasks: taskStats,
      upcomingSips,
      upcomingRenewals,
      taxDue,
      allocation,
      netWorthHistory,
      yearlyGrowthPct,
      projectedWealth,
      fire,
      retirement,
      goals: goalList,
      aiSuggestions,
      recentActivity,
      alerts,
    };
  }

  /** Indian financial year, e.g. "2026-27" for Aug 2026. */
  private currentFy(now: Date): string {
    const y = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
    return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
  }
}
