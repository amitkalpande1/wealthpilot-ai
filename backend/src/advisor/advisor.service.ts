import { Injectable, NotFoundException } from '@nestjs/common';
import {
  BankAccount,
  Goal,
  Insurance,
  Investment,
  InvestmentTxn,
  InvestmentType,
  Loan,
  Sip,
  TaskCategory,
  TaskPriority,
  TaxProfile,
  User,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxRates, FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { num, xirr, futureValue, sipFutureValue, monthsBetween, Cashflow } from '../common/finance';

export type Severity = 'info' | 'warning' | 'critical';

export interface Recommendation {
  id: string;
  title: string;
  detail: string;
  severity: Severity;
  category: TaskCategory;
  action: { taskTitle: string; taskCategory: TaskCategory; taskPriority: TaskPriority };
}

interface AdvisorData {
  users: User[];
  banks: BankAccount[];
  investments: Array<Investment & { transactions: InvestmentTxn[] }>;
  sips: Sip[];
  goals: Goal[];
  insurances: Insurance[];
  loans: Loan[];
  taxProfiles: TaxProfile[];
}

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

const SEVERITY_RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

@Injectable()
export class AdvisorService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
  ) {}

  async recommendations(user: AuthUser, scope?: string): Promise<Recommendation[]> {
    const data = await this.gather(user, scope);
    const rates = await this.fx.getRates();
    const recs: Recommendation[] = [];
    const caller = data.users.find((u) => u.id === user.id) ?? data.users[0];

    const bankTotal = data.banks.reduce((s, b) => s + this.fx.toInr(num(b.balance), b.currency, rates), 0);
    const monthlyExpenses = data.users.reduce((s, u) => s + num(u.monthlyExpenses), 0);
    const monthlyIncome = data.users.reduce(
      (s, u) => s + this.fx.toInr(num(u.monthlySalary), u.salaryCurrency, rates),
      0,
    );
    const annualIncome = data.users.reduce(
      (s, u) => s + this.fx.toInr(num(u.monthlySalary), u.salaryCurrency, rates) * 12 + num(u.annualBonus),
      0,
    );
    const investTotal = data.investments.reduce(
      (s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates),
      0,
    );
    const sipTotal = data.sips
      .filter((s) => s.active)
      .reduce((s, x) => s + this.fx.toInr(num(x.amount), x.currency, rates), 0);

    // 1. Idle cash: bank balance > 2x monthly expenses
    if (monthlyExpenses > 0 && bankTotal > 2 * monthlyExpenses) {
      const excess = bankTotal - 2 * monthlyExpenses;
      recs.push({
        id: 'idle-cash',
        title: 'Idle cash sitting in bank accounts',
        detail: `You hold ${inr(bankTotal)} across bank accounts against a comfortable buffer of ${inr(2 * monthlyExpenses)} (2× monthly expenses of ${inr(monthlyExpenses)}). Consider moving ${inr(excess)} into investments earning higher returns.`,
        severity: 'warning',
        category: TaskCategory.BANKING,
        action: {
          taskTitle: `Invest idle cash of ${inr(excess)} into mutual funds or FDs`,
          taskCategory: TaskCategory.INVESTMENT,
          taskPriority: TaskPriority.MEDIUM,
        },
      });
    }

    // 2. Emergency fund below target
    const efTarget = data.users.reduce((s, u) => s + num(u.emergencyFundTarget), 0);
    const efCurrent = this.emergencyFundCurrent(data, rates);
    if (efTarget > 0 && efCurrent < efTarget) {
      const gap = efTarget - efCurrent;
      recs.push({
        id: 'emergency-fund-low',
        title: 'Emergency fund below target',
        detail: `Your emergency fund stands at ${inr(efCurrent)} against a target of ${inr(efTarget)} — a shortfall of ${inr(gap)}. Park the gap in a liquid fund or sweep-in FD.`,
        severity: efCurrent < efTarget / 2 ? 'critical' : 'warning',
        category: TaskCategory.GOAL,
        action: {
          taskTitle: `Top up emergency fund by ${inr(gap)}`,
          taskCategory: TaskCategory.GOAL,
          taskPriority: efCurrent < efTarget / 2 ? TaskPriority.CRITICAL : TaskPriority.HIGH,
        },
      });
    }

    // 3. Life cover < 10x annual income
    const lifeCover = data.insurances
      .filter((i) => i.type === 'LIFE' || i.type === 'TERM')
      .reduce((s, i) => s + num(i.coverageAmount), 0);
    if (annualIncome > 0 && lifeCover < 10 * annualIncome) {
      const gap = 10 * annualIncome - lifeCover;
      recs.push({
        id: 'life-cover-low',
        title: 'Life cover below 10× annual income',
        detail: `Total life/term cover is ${inr(lifeCover)} against the recommended ${inr(10 * annualIncome)} (10× annual income of ${inr(annualIncome)}). You need additional cover of ${inr(gap)} — a term plan is the cheapest way to close this.`,
        severity: 'critical',
        category: TaskCategory.INSURANCE,
        action: {
          taskTitle: `Buy additional term cover of ${inr(gap)}`,
          taskCategory: TaskCategory.INSURANCE,
          taskPriority: TaskPriority.HIGH,
        },
      });
    }

    // 4. Health cover < 10L
    const healthCover = data.insurances
      .filter((i) => i.type === 'HEALTH')
      .reduce((s, i) => s + num(i.coverageAmount), 0);
    if (healthCover < 1000000) {
      recs.push({
        id: 'health-cover-low',
        title: 'Health cover below ₹10 lakh',
        detail: `Total health cover is ${inr(healthCover)}, below the recommended ${inr(1000000)}. Medical inflation makes a ${inr(1000000 - healthCover)} top-up (super top-up plans are cost-effective) important.`,
        severity: healthCover === 0 ? 'critical' : 'warning',
        category: TaskCategory.INSURANCE,
        action: {
          taskTitle: `Increase health cover by ${inr(1000000 - healthCover)} via a super top-up plan`,
          taskCategory: TaskCategory.INSURANCE,
          taskPriority: healthCover === 0 ? TaskPriority.CRITICAL : TaskPriority.HIGH,
        },
      });
    }

    // 5. Monthly SIP < 20% of monthly income
    if (monthlyIncome > 0 && sipTotal < 0.2 * monthlyIncome) {
      const target = 0.2 * monthlyIncome;
      recs.push({
        id: 'sip-low',
        title: 'Monthly SIP below 20% of income',
        detail: `Active SIPs total ${inr(sipTotal)}/month, which is ${((sipTotal / monthlyIncome) * 100).toFixed(1)}% of your monthly income of ${inr(monthlyIncome)}. Raising SIPs by ${inr(target - sipTotal)} would take you to the recommended 20%.`,
        severity: 'info',
        category: TaskCategory.INVESTMENT,
        action: {
          taskTitle: `Increase monthly SIPs by ${inr(target - sipTotal)}`,
          taskCategory: TaskCategory.INVESTMENT,
          taskPriority: TaskPriority.MEDIUM,
        },
      });
    }

    // 6. Portfolio imbalance vs target allocation
    if (investTotal > 0) {
      const byType = new Map<InvestmentType, { value: number; targets: number[] }>();
      for (const inv of data.investments) {
        const e = byType.get(inv.type) ?? { value: 0, targets: [] };
        e.value += this.fx.toInr(num(inv.currentValue), inv.currency, rates);
        if (inv.targetAllocationPct !== null && inv.targetAllocationPct !== undefined) {
          e.targets.push(num(inv.targetAllocationPct));
        }
        byType.set(inv.type, e);
      }
      const drifted: string[] = [];
      for (const [type, e] of byType.entries()) {
        if (e.targets.length === 0) continue;
        const pct = (e.value / investTotal) * 100;
        const target = e.targets.reduce((s, t) => s + t, 0) / e.targets.length;
        if (Math.abs(pct - target) > 10) {
          drifted.push(`${TYPE_LABELS[type]} at ${pct.toFixed(1)}% vs target ${target.toFixed(1)}%`);
        }
      }
      if (drifted.length > 0) {
        recs.push({
          id: 'portfolio-imbalance',
          title: 'Portfolio drifted from target allocation',
          detail: `Allocation is off target by more than 10 points: ${drifted.join('; ')}. Rebalance to bring the portfolio (${inr(investTotal)}) back in line.`,
          severity: 'warning',
          category: TaskCategory.INVESTMENT,
          action: {
            taskTitle: 'Rebalance portfolio to target allocation',
            taskCategory: TaskCategory.INVESTMENT,
            taskPriority: TaskPriority.MEDIUM,
          },
        });
      }
    }

    // 7. Underperforming mutual funds (XIRR < 6% with >= 2 transactions)
    const underperformers: string[] = [];
    for (const inv of data.investments) {
      if (inv.type !== 'MUTUAL_FUND' || inv.transactions.length < 2) continue;
      const flows: Cashflow[] = inv.transactions.map((t) => ({
        date: t.date,
        amount: t.type === 'BUY' ? -num(t.amount) : num(t.amount),
      }));
      flows.push({ date: new Date(), amount: num(inv.currentValue) });
      const rate = xirr(flows);
      if (rate !== null && rate < 6) {
        underperformers.push(
          `${inv.name} (XIRR ${rate.toFixed(1)}%, current value ${inr(this.fx.toInr(num(inv.currentValue), inv.currency, rates))})`,
        );
      }
    }
    if (underperformers.length > 0) {
      recs.push({
        id: 'underperforming-funds',
        title: `${underperformers.length} mutual fund${underperformers.length > 1 ? 's' : ''} underperforming`,
        detail: `These funds have returned less than 6% XIRR: ${underperformers.join('; ')}. Review and consider switching to consistent performers.`,
        severity: 'warning',
        category: TaskCategory.REVIEW,
        action: {
          taskTitle: 'Review and switch underperforming mutual funds',
          taskCategory: TaskCategory.REVIEW,
          taskPriority: TaskPriority.MEDIUM,
        },
      });
    }

    // 8. Goals off-track
    const now = new Date();
    const offTrack: string[] = [];
    for (const g of data.goals) {
      const months = Math.max(0, monthsBetween(now, g.targetDate));
      const projected =
        futureValue(num(g.currentAmount), num(g.expectedReturnPct), months) +
        sipFutureValue(num(g.monthlyContribution), num(g.expectedReturnPct), months);
      if (projected < num(g.targetAmount)) {
        offTrack.push(
          `${g.name} (projected ${inr(projected)} vs target ${inr(num(g.targetAmount))})`,
        );
      }
    }
    if (offTrack.length > 0) {
      recs.push({
        id: 'goal-off-track',
        title: `${offTrack.length} goal${offTrack.length > 1 ? 's' : ''} off track`,
        detail: `At current contributions these goals will fall short: ${offTrack.join('; ')}. Increase monthly contributions or extend timelines.`,
        severity: 'warning',
        category: TaskCategory.GOAL,
        action: {
          taskTitle: 'Increase contributions for off-track goals',
          taskCategory: TaskCategory.GOAL,
          taskPriority: TaskPriority.HIGH,
        },
      });
    }

    // 9. Tax deduction gap (80C < 1.5L under OLD regime, latest FY per user)
    const latestByUser = new Map<string, TaxProfile>();
    for (const p of data.taxProfiles) {
      const existing = latestByUser.get(p.userId);
      if (!existing || p.financialYear > existing.financialYear) latestByUser.set(p.userId, p);
    }
    let gap80c = 0;
    let fy80c = '';
    for (const p of latestByUser.values()) {
      if (p.regime !== 'OLD') continue;
      const deductions = (p.deductions ?? {}) as Record<string, unknown>;
      const used = num(deductions['80C']);
      if (used < 150000) {
        gap80c += 150000 - used;
        fy80c = p.financialYear;
      }
    }
    if (gap80c > 0) {
      recs.push({
        id: 'tax-deduction-gap',
        title: 'Section 80C limit not fully used',
        detail: `You have ${inr(gap80c)} of unused 80C deduction headroom for FY ${fy80c} under the old regime. Investing it in ELSS/PPF/EPF could save up to ${inr(gap80c * 0.312)} in tax.`,
        severity: 'warning',
        category: TaskCategory.TAX,
        action: {
          taskTitle: `Invest ${inr(gap80c)} to exhaust the 80C limit`,
          taskCategory: TaskCategory.TAX,
          taskPriority: TaskPriority.HIGH,
        },
      });
    }

    // 10. Savings account interest rate low (threshold compared on INR-converted balances)
    const lowRate = data.banks.filter(
      (b) => num(b.interestRate) < 4 && this.fx.toInr(num(b.balance), b.currency, rates) > 100000,
    );
    if (lowRate.length > 0) {
      const total = lowRate.reduce((s, b) => s + this.fx.toInr(num(b.balance), b.currency, rates), 0);
      recs.push({
        id: 'low-savings-interest',
        title: 'Large balances earning low interest',
        detail: `${inr(total)} sits in ${lowRate.length} account${lowRate.length > 1 ? 's' : ''} earning under 4% (${lowRate.map((b) => `${b.bankName} at ${num(b.interestRate)}%`).join(', ')}). A sweep-in FD or high-yield savings account could earn more.`,
        severity: 'info',
        category: TaskCategory.BANKING,
        action: {
          taskTitle: 'Move low-yield balances to a sweep-in FD or better savings account',
          taskCategory: TaskCategory.BANKING,
          taskPriority: TaskPriority.LOW,
        },
      });
    }

    // 11. Retirement off-track
    if (caller) {
      const yearsToRetire = caller.retirementAge - caller.currentAge;
      const annualExpenses = monthlyExpenses * 12;
      if (yearsToRetire > 0 && annualExpenses > 0) {
        const months = yearsToRetire * 12;
        const corpus = investTotal + bankTotal;
        const projected = futureValue(corpus, 11, months) + sipFutureValue(sipTotal, 11, months);
        const target = 25 * annualExpenses;
        if (projected < target) {
          recs.push({
            id: 'retirement-off-track',
            title: 'Retirement corpus off track',
            detail: `At 11% returns your corpus of ${inr(corpus)} plus SIPs of ${inr(sipTotal)}/month projects to ${inr(projected)} by age ${caller.retirementAge}, short of the ${inr(target)} needed (25× annual expenses of ${inr(annualExpenses)}).`,
            severity: projected < target / 2 ? 'critical' : 'warning',
            category: TaskCategory.GOAL,
            action: {
              taskTitle: 'Increase retirement investments to close the corpus gap',
              taskCategory: TaskCategory.GOAL,
              taskPriority: TaskPriority.HIGH,
            },
          });
        }
      }
    }

    // 12. Credit card utilization > 30%
    const hotCards = data.loans.filter(
      (l) => l.type === 'CREDIT_CARD' && num(l.creditLimit) > 0 && num(l.outstanding) / num(l.creditLimit) > 0.3,
    );
    if (hotCards.length > 0) {
      const details = hotCards
        .map((l) => `${l.lender} at ${((num(l.outstanding) / num(l.creditLimit)) * 100).toFixed(0)}% (${inr(num(l.outstanding))} of ${inr(num(l.creditLimit))})`)
        .join('; ');
      recs.push({
        id: 'credit-card-utilization',
        title: 'Credit card utilization above 30%',
        detail: `High utilization hurts your credit score and attracts steep interest: ${details}. Pay these down below 30%.`,
        severity: 'warning',
        category: TaskCategory.BANKING,
        action: {
          taskTitle: 'Pay down credit card balances below 30% utilization',
          taskCategory: TaskCategory.BANKING,
          taskPriority: TaskPriority.HIGH,
        },
      });
    }

    return recs.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  }

  /** Re-runs the engine, finds the recommendation and creates a Task from it. */
  async createTask(user: AuthUser, recId: string, scope?: string) {
    const recs = await this.recommendations(user, scope);
    const rec = recs.find((r) => r.id === recId);
    if (!rec) throw new NotFoundException('Recommendation no longer applies');
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 14);
    return this.prisma.task.create({
      data: {
        userId: user.id,
        title: rec.action.taskTitle,
        description: rec.detail,
        category: rec.action.taskCategory,
        priority: rec.action.taskPriority,
        aiGenerated: true,
        dueDate,
      },
    });
  }

  async monthlyInsights(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const [recs, users, investments, snapshots] = await Promise.all([
      this.recommendations(user, scope),
      this.prisma.user.findMany({ where: { id: { in: userIds } } }),
      this.prisma.investment.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.netWorthSnapshot.findMany({ where: { userId: { in: userIds } }, orderBy: { date: 'asc' } }),
    ]);

    const now = new Date();
    const highlights: string[] = [];

    const rates = await this.fx.getRates();
    const income = users.reduce((s, u) => s + this.fx.toInr(num(u.monthlySalary), u.salaryCurrency, rates), 0);
    const expenses = users.reduce((s, u) => s + num(u.monthlyExpenses), 0);
    if (income > 0) {
      const rate = ((income - expenses) / income) * 100;
      highlights.push(`You are saving ${rate.toFixed(1)}% of your monthly income (${inr(income - expenses)} of ${inr(income)}).`);
    }

    const performers = investments
      .filter((i) => num(i.investedAmount) > 0)
      .map((i) => ({
        name: i.name,
        pct: ((num(i.currentValue) - num(i.investedAmount)) / num(i.investedAmount)) * 100,
      }))
      .sort((a, b) => b.pct - a.pct);
    if (performers.length > 0) {
      const best = performers[0];
      highlights.push(`Best performing investment: ${best.name} (${best.pct >= 0 ? '+' : ''}${best.pct.toFixed(1)}% absolute return).`);
    }

    const byDate = new Map<string, number>();
    for (const s of snapshots) {
      const key = s.date.toISOString().slice(0, 10);
      byDate.set(key, (byDate.get(key) ?? 0) + num(s.netWorth));
    }
    const series = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b));
    if (series.length >= 2) {
      const [, prev] = series[series.length - 2];
      const [, latest] = series[series.length - 1];
      const delta = latest - prev;
      highlights.push(
        delta >= 0
          ? `Net worth grew by ${inr(delta)} since the last snapshot, to ${inr(latest)}.`
          : `Net worth dipped by ${inr(-delta)} since the last snapshot, to ${inr(latest)}.`,
      );
    }

    const concerns = recs
      .filter((r) => r.severity === 'critical' || r.severity === 'warning')
      .slice(0, 3)
      .map((r) => r.title);
    const actions = recs.slice(0, 3).map((r) => r.action.taskTitle);

    return {
      month: `${now.toLocaleString('en-US', { month: 'long' })} ${now.getFullYear()}`,
      highlights,
      concerns,
      actions,
    };
  }

  private emergencyFundCurrent(data: AdvisorData, rates: FxRates): number {
    const efGoals = data.goals.filter((g) => g.type === 'EMERGENCY_FUND');
    if (efGoals.length > 0) return efGoals.reduce((s, g) => s + num(g.currentAmount), 0);
    return data.investments
      .filter((i) => i.type === 'LIQUID_FUND' || i.type === 'FIXED_DEPOSIT')
      .reduce((s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates), 0);
  }

  private async gather(user: AuthUser, scope?: string): Promise<AdvisorData> {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const goalWhere =
      scope === 'family' && user.familyId
        ? { OR: [{ userId: { in: userIds } }, { familyId: user.familyId }] }
        : { userId: { in: userIds } };
    const [users, banks, investments, sips, goals, insurances, loans, taxProfiles] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: userIds } } }),
      this.prisma.bankAccount.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.investment.findMany({
        where: { userId: { in: userIds } },
        include: { transactions: true },
      }),
      this.prisma.sip.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.goal.findMany({ where: goalWhere }),
      this.prisma.insurance.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.loan.findMany({ where: { userId: { in: userIds } } }),
      this.prisma.taxProfile.findMany({ where: { userId: { in: userIds } } }),
    ]);
    return { users, banks, investments, sips, goals, insurances, loans, taxProfiles };
  }
}
