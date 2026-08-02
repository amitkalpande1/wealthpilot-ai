import { BadRequestException, Injectable } from '@nestjs/common';
import { Response } from 'express';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { computeTaxNewRegime, computeTaxOldRegime, num } from '../common/finance';
import { formatDate, formatMoney, formatPct, PAGE_MARGIN, PdfLayout } from './pdf-layout';

const REPORT_TITLES: Record<string, string> = {
  monthly: 'Monthly Financial Report',
  annual: 'Annual Financial Report',
  investment: 'Investment Report',
  goal: 'Goals Report',
  tax: 'Tax Report',
  insurance: 'Insurance Report',
  networth: 'Net Worth Report',
  cashflow: 'Cashflow Report',
  portfolio: 'Portfolio Report',
  family: 'Family Report',
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Current Indian financial year, e.g. "2025-26" (April-March). */
function currentFy(): string {
  const now = new Date();
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

@Injectable()
export class ReportsService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
  ) {}

  private static readonly FX_NOTE = 'All amounts in INR (converted at configured FX rates)';

  async generate(user: AuthUser, type: string, scope: string | undefined, fy: string | undefined, res: Response) {
    if (!REPORT_TITLES[type]) {
      throw new BadRequestException(
        `Invalid report type "${type}". Valid types: ${Object.keys(REPORT_TITLES).join(', ')}`,
      );
    }

    const userIds = await this.scope.resolveUserIds(user, scope);
    const owner = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: { family: { select: { name: true } } },
    });
    const ownerName =
      scope === 'family' && owner?.family ? `${owner.family.name} (family)` : owner?.name ?? user.name;

    const today = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="wealthpilot-${type}-${today}.pdf"`);

    const doc = new PDFDocument({ size: 'A4', margin: PAGE_MARGIN });
    doc.pipe(res);
    const layout = new PdfLayout(doc);
    layout.header(REPORT_TITLES[type], ownerName);

    switch (type) {
      case 'monthly':
        await this.buildMonthly(layout, userIds);
        break;
      case 'annual':
        await this.buildAnnual(layout, userIds);
        break;
      case 'investment':
        await this.buildInvestment(layout, userIds, false);
        break;
      case 'portfolio':
        await this.buildInvestment(layout, userIds, true);
        break;
      case 'goal':
        await this.buildGoal(layout, user, userIds);
        break;
      case 'tax':
        await this.buildTax(layout, user, fy);
        break;
      case 'insurance':
        await this.buildInsurance(layout, userIds);
        break;
      case 'networth':
        await this.buildNetworth(layout, userIds);
        break;
      case 'cashflow':
        await this.buildCashflow(layout, userIds);
        break;
      case 'family':
        await this.buildFamily(layout, user);
        break;
    }

    doc.end();
  }

  // ─────────────────────────── monthly ───────────────────────────

  private async buildMonthly(layout: PdfLayout, userIds: string[]) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const where = { userId: { in: userIds } };

    const [rates, incomeRecords, expenseAgg, invRecords, bankRecords, loanAgg, tasksTotal, tasksCompleted, completedThisMonth] =
      await Promise.all([
        this.fx.getRates(),
        this.prisma.incomeRecord.findMany({
          where: { ...where, date: { gte: monthStart } },
          select: { amount: true, currency: true },
        }),
        this.prisma.expenseRecord.aggregate({ where: { ...where, date: { gte: monthStart } }, _sum: { amount: true } }),
        this.prisma.investment.findMany({ where, select: { currentValue: true, currency: true } }),
        this.prisma.bankAccount.findMany({ where, select: { balance: true, currency: true } }),
        this.prisma.loan.aggregate({ where, _sum: { outstanding: true } }),
        this.prisma.task.count({ where }),
        this.prisma.task.count({ where: { ...where, status: 'COMPLETED' } }),
        this.prisma.task.count({ where: { ...where, status: 'COMPLETED', completedAt: { gte: monthStart } } }),
      ]);

    const income = incomeRecords.reduce((s, r) => s + this.fx.toInr(num(r.amount), r.currency, rates), 0);
    const expenses = num(expenseAgg._sum.amount);
    const savings = income - expenses;
    const savingsRate = income > 0 ? (savings / income) * 100 : 0;
    const investments = invRecords.reduce(
      (s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates),
      0,
    );
    const bankBalance = bankRecords.reduce((s, b) => s + this.fx.toInr(num(b.balance), b.currency, rates), 0);
    const loans = num(loanAgg._sum.outstanding);

    layout.note(ReportsService.FX_NOTE);
    layout.sectionHeading(`This Month — ${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`);
    if (income === 0 && expenses === 0) layout.noRecords();
    layout.keyValue([
      ['Income', formatMoney(income)],
      ['Expenses', formatMoney(expenses)],
      ['Savings', formatMoney(savings)],
      ['Savings Rate', formatPct(savingsRate)],
    ]);

    layout.sectionHeading('Net Worth');
    layout.keyValue([
      ['Investments (current value)', formatMoney(investments)],
      ['Bank Balances', formatMoney(bankBalance)],
      ['Loans Outstanding', formatMoney(loans)],
      ['Net Worth', formatMoney(investments + bankBalance - loans)],
    ]);

    layout.sectionHeading('Task Completion');
    layout.keyValue([
      ['Total Tasks', String(tasksTotal)],
      ['Completed (all time)', String(tasksCompleted)],
      ['Completed This Month', String(completedThisMonth)],
      ['Completion Rate', formatPct(tasksTotal > 0 ? (tasksCompleted / tasksTotal) * 100 : 0)],
    ]);
  }

  // ─────────────────────────── annual ───────────────────────────

  private async buildAnnual(layout: PdfLayout, userIds: string[]) {
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    const where = { userId: { in: userIds } };

    const [rates, incomes, expenses, snapshots] = await Promise.all([
      this.fx.getRates(),
      this.prisma.incomeRecord.findMany({
        where: { ...where, date: { gte: since } },
        select: { amount: true, currency: true },
      }),
      this.prisma.expenseRecord.findMany({ where: { ...where, date: { gte: since } }, select: { amount: true } }),
      this.prisma.netWorthSnapshot.findMany({
        where: { ...where, date: { gte: since } },
        orderBy: { date: 'asc' },
        select: { date: true, netWorth: true },
      }),
    ]);

    const totalIncome = incomes.reduce((s, r) => s + this.fx.toInr(num(r.amount), r.currency, rates), 0);
    const totalExpenses = expenses.reduce((s, r) => s + num(r.amount), 0);
    const totalSavings = totalIncome - totalExpenses;

    layout.note(ReportsService.FX_NOTE);
    layout.sectionHeading('12-Month Cashflow Totals');
    if (incomes.length === 0 && expenses.length === 0) layout.noRecords();
    layout.keyValue([
      ['Total Income', formatMoney(totalIncome)],
      ['Total Expenses', formatMoney(totalExpenses)],
      ['Total Savings', formatMoney(totalSavings)],
      ['Savings Rate', formatPct(totalIncome > 0 ? (totalSavings / totalIncome) * 100 : 0)],
    ]);

    layout.sectionHeading('Net Worth Trend');
    if (snapshots.length === 0) {
      layout.noRecords();
      return;
    }
    // Bucket by month (summed across scoped users) and compare first vs last month.
    const byMonth = new Map<string, number>();
    for (const s of snapshots) {
      const key = monthKey(new Date(s.date));
      byMonth.set(key, (byMonth.get(key) ?? 0) + num(s.netWorth));
    }
    const months = Array.from(byMonth.keys()).sort();
    const first = byMonth.get(months[0]) ?? 0;
    const last = byMonth.get(months[months.length - 1]) ?? 0;
    const growthPct = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0;
    layout.keyValue([
      [`Net Worth (${months[0]})`, formatMoney(first)],
      [`Net Worth (${months[months.length - 1]})`, formatMoney(last)],
      ['Change', formatMoney(last - first)],
      ['Yearly Growth', formatPct(growthPct)],
    ]);
  }

  // ─────────────────────────── investment / portfolio ───────────────────────────

  private async buildInvestment(layout: PdfLayout, userIds: string[], withAllocation: boolean) {
    const [rates, investments] = await Promise.all([
      this.fx.getRates(),
      this.prisma.investment.findMany({
        where: { userId: { in: userIds } },
        orderBy: { currentValue: 'desc' },
      }),
    ]);

    const totalInvested = investments.reduce(
      (s, i) => s + this.fx.toInr(num(i.investedAmount), i.currency, rates),
      0,
    );
    const totalCurrent = investments.reduce(
      (s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates),
      0,
    );

    layout.note(ReportsService.FX_NOTE);
    layout.sectionHeading('Investments');
    layout.table(
      [
        { label: 'Name', x: 40, width: 175 },
        { label: 'Type', x: 220, width: 95 },
        { label: 'Invested', x: 320, width: 75, align: 'right' },
        { label: 'Current', x: 400, width: 75, align: 'right' },
        { label: 'Return %', x: 480, width: 75, align: 'right' },
      ],
      investments.map((i) => {
        const invested = num(i.investedAmount);
        const current = num(i.currentValue);
        const returnPct = invested > 0 ? ((current - invested) / invested) * 100 : 0;
        return [
          i.name,
          i.type,
          formatMoney(this.fx.toInr(invested, i.currency, rates)),
          formatMoney(this.fx.toInr(current, i.currency, rates)),
          formatPct(returnPct),
        ];
      }),
    );

    layout.sectionHeading('Totals');
    layout.keyValue([
      ['Total Invested', formatMoney(totalInvested)],
      ['Current Value', formatMoney(totalCurrent)],
      ['Absolute Return', formatMoney(totalCurrent - totalInvested)],
      ['Return %', formatPct(totalInvested > 0 ? ((totalCurrent - totalInvested) / totalInvested) * 100 : 0)],
    ]);

    if (!withAllocation) return;

    layout.sectionHeading('Allocation by Type');
    const byType = new Map<string, number>();
    for (const i of investments) {
      byType.set(
        i.type,
        (byType.get(i.type) ?? 0) + this.fx.toInr(num(i.currentValue), i.currency, rates),
      );
    }
    layout.table(
      [
        { label: 'Type', x: 40, width: 200 },
        { label: 'Value', x: 260, width: 130, align: 'right' },
        { label: 'Allocation %', x: 420, width: 135, align: 'right' },
      ],
      Array.from(byType.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([type, value]) => [
          type,
          formatMoney(value),
          formatPct(totalCurrent > 0 ? (value / totalCurrent) * 100 : 0),
        ]),
    );
  }

  // ─────────────────────────── goal ───────────────────────────

  private async buildGoal(layout: PdfLayout, user: AuthUser, userIds: string[]) {
    const goals = await this.prisma.goal.findMany({
      where: {
        OR: [
          { userId: { in: userIds } },
          ...(user.familyId ? [{ familyId: user.familyId }] : []),
        ],
      },
      orderBy: { targetDate: 'asc' },
    });

    layout.sectionHeading('Goals');
    layout.table(
      [
        { label: 'Goal', x: 40, width: 140 },
        { label: 'Target', x: 185, width: 80, align: 'right' },
        { label: 'Current', x: 270, width: 80, align: 'right' },
        { label: 'Monthly', x: 355, width: 70, align: 'right' },
        { label: 'Target Date', x: 430, width: 62 },
        { label: 'Done %', x: 497, width: 58, align: 'right' },
      ],
      goals.map((g) => {
        const target = num(g.targetAmount);
        const current = num(g.currentAmount);
        const completionPct = target > 0 ? Math.min(100, (current / target) * 100) : 0;
        return [
          g.name,
          formatMoney(target),
          formatMoney(current),
          formatMoney(num(g.monthlyContribution)),
          formatDate(g.targetDate),
          formatPct(completionPct, 0),
        ];
      }),
    );

    if (goals.length > 0) {
      const totalTarget = goals.reduce((s, g) => s + num(g.targetAmount), 0);
      const totalCurrent = goals.reduce((s, g) => s + num(g.currentAmount), 0);
      layout.sectionHeading('Summary');
      layout.keyValue([
        ['Goals', String(goals.length)],
        ['Combined Target', formatMoney(totalTarget)],
        ['Combined Saved', formatMoney(totalCurrent)],
        ['Overall Completion', formatPct(totalTarget > 0 ? (totalCurrent / totalTarget) * 100 : 0)],
      ]);
    }
  }

  // ─────────────────────────── tax ───────────────────────────

  private async buildTax(layout: PdfLayout, user: AuthUser, fy?: string) {
    const financialYear = fy || currentFy();
    const profile = await this.prisma.taxProfile.findUnique({
      where: { userId_financialYear: { userId: user.id, financialYear } },
    });

    layout.sectionHeading(`Tax Profile — FY ${financialYear}`);
    if (!profile) {
      layout.noRecords();
      return;
    }

    const gross =
      num(profile.grossSalary) +
      num(profile.otherIncome) +
      num(profile.savingsInterest) +
      num(profile.capitalGains) +
      num(profile.dividendIncome);
    const deductionsObj = (profile.deductions ?? {}) as Record<string, unknown>;
    const deductionsTotal = Object.values(deductionsObj).reduce<number>((s, v) => s + num(v), 0);

    layout.keyValue([
      ['Gross Salary', formatMoney(num(profile.grossSalary))],
      ['Other Income', formatMoney(num(profile.otherIncome))],
      ['Savings Interest', formatMoney(num(profile.savingsInterest))],
      ['Capital Gains', formatMoney(num(profile.capitalGains))],
      ['Dividend Income', formatMoney(num(profile.dividendIncome))],
      ['Gross Total Income', formatMoney(gross)],
      ['Total Deductions Claimed', formatMoney(deductionsTotal)],
      ['Chosen Regime', profile.regime],
    ]);

    const oldRegime = computeTaxOldRegime(gross, deductionsTotal);
    const newRegime = computeTaxNewRegime(gross);

    layout.sectionHeading('Old Regime');
    layout.keyValue([
      ['Taxable Income', formatMoney(oldRegime.taxableIncome)],
      ['Tax', formatMoney(oldRegime.tax)],
      ['Cess (4%)', formatMoney(oldRegime.cess)],
      ['Total Tax', formatMoney(oldRegime.total)],
    ]);

    layout.sectionHeading('New Regime');
    layout.keyValue([
      ['Taxable Income', formatMoney(newRegime.taxableIncome)],
      ['Tax', formatMoney(newRegime.tax)],
      ['Cess (4%)', formatMoney(newRegime.cess)],
      ['Total Tax', formatMoney(newRegime.total)],
    ]);

    const recommended = oldRegime.total <= newRegime.total ? 'OLD' : 'NEW';
    const savings = Math.abs(oldRegime.total - newRegime.total);
    const taxPayable = Math.min(oldRegime.total, newRegime.total);
    const paid = num(profile.taxPaid) + num(profile.advanceTaxPaid) + num(profile.tdsDeducted);

    layout.sectionHeading('Recommendation');
    layout.keyValue([
      ['Recommended Regime', recommended],
      ['Savings vs Other Regime', formatMoney(savings)],
      ['Tax Paid (incl. TDS / advance)', formatMoney(paid)],
      [paid >= taxPayable ? 'Refund Expected' : 'Tax Due', formatMoney(Math.abs(taxPayable - paid))],
    ]);
  }

  // ─────────────────────────── insurance ───────────────────────────

  private async buildInsurance(layout: PdfLayout, userIds: string[]) {
    const policies = await this.prisma.insurance.findMany({
      where: { userId: { in: userIds } },
      orderBy: { renewalDate: 'asc' },
    });

    layout.sectionHeading('Policies');
    layout.table(
      [
        { label: 'Provider', x: 40, width: 120 },
        { label: 'Type', x: 165, width: 65 },
        { label: 'Policy No.', x: 235, width: 95 },
        { label: 'Cover', x: 335, width: 80, align: 'right' },
        { label: 'Premium', x: 420, width: 70, align: 'right' },
        { label: 'Renewal', x: 495, width: 60 },
      ],
      policies.map((p) => [
        p.provider,
        p.type,
        p.policyNumber,
        formatMoney(num(p.coverageAmount)),
        formatMoney(num(p.premium)),
        formatDate(p.renewalDate),
      ]),
    );

    const freqPerYear: Record<string, number> = { MONTHLY: 12, QUARTERLY: 4, HALF_YEARLY: 2, YEARLY: 1, SINGLE: 0 };
    const totalCover = policies.reduce((s, p) => s + num(p.coverageAmount), 0);
    const annualPremium = policies.reduce((s, p) => s + num(p.premium) * (freqPerYear[p.premiumFrequency] ?? 1), 0);

    layout.sectionHeading('Totals');
    layout.keyValue([
      ['Policies', String(policies.length)],
      ['Total Cover', formatMoney(totalCover)],
      ['Annual Premium', formatMoney(annualPremium)],
    ]);
  }

  // ─────────────────────────── networth ───────────────────────────

  private async buildNetworth(layout: PdfLayout, userIds: string[]) {
    const where = { userId: { in: userIds } };
    const [rates, invRecords, bankRecords, loanAgg] = await Promise.all([
      this.fx.getRates(),
      this.prisma.investment.findMany({
        where,
        select: { type: true, currentValue: true, currency: true },
      }),
      this.prisma.bankAccount.findMany({ where, select: { balance: true, currency: true } }),
      this.prisma.loan.aggregate({ where, _sum: { outstanding: true } }),
    ]);

    const bankBalance = bankRecords.reduce((s, b) => s + this.fx.toInr(num(b.balance), b.currency, rates), 0);
    const loans = num(loanAgg._sum.outstanding);
    layout.note(ReportsService.FX_NOTE);
    const byTypeMap = new Map<string, number>();
    for (const i of invRecords) {
      byTypeMap.set(
        i.type,
        (byTypeMap.get(i.type) ?? 0) + this.fx.toInr(num(i.currentValue), i.currency, rates),
      );
    }
    const assetRows: Array<[string, number]> = [...byTypeMap.entries()].sort((a, b) => b[1] - a[1]);
    assetRows.push(['BANK BALANCES', bankBalance]);
    const totalAssets = assetRows.reduce((s, [, v]) => s + v, 0);

    layout.sectionHeading('Assets');
    layout.table(
      [
        { label: 'Asset', x: 40, width: 220 },
        { label: 'Value', x: 280, width: 130, align: 'right' },
        { label: 'Share %', x: 430, width: 125, align: 'right' },
      ],
      totalAssets === 0 && invRecords.length === 0
        ? []
        : assetRows.map(([label, value]) => [
            label,
            formatMoney(value),
            formatPct(totalAssets > 0 ? (value / totalAssets) * 100 : 0),
          ]),
    );

    layout.sectionHeading('Summary');
    layout.keyValue([
      ['Total Assets', formatMoney(totalAssets)],
      ['Loans Outstanding', formatMoney(loans)],
      ['Net Worth', formatMoney(totalAssets - loans)],
    ]);
  }

  // ─────────────────────────── cashflow ───────────────────────────

  private async buildCashflow(layout: PdfLayout, userIds: string[]) {
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    const where = { userId: { in: userIds }, date: { gte: since } };

    const [rates, incomes, expenses] = await Promise.all([
      this.fx.getRates(),
      this.prisma.incomeRecord.findMany({ where, select: { date: true, amount: true, currency: true } }),
      this.prisma.expenseRecord.findMany({ where, select: { date: true, amount: true } }),
    ]);

    const months: Array<{ key: string; income: number; expenses: number }> = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ key: monthKey(d), income: 0, expenses: 0 });
    }
    const index = new Map(months.map((m) => [m.key, m]));
    for (const r of incomes) {
      const m = index.get(monthKey(new Date(r.date)));
      if (m) m.income += this.fx.toInr(num(r.amount), r.currency, rates);
    }
    for (const r of expenses) {
      const m = index.get(monthKey(new Date(r.date)));
      if (m) m.expenses += num(r.amount);
    }

    layout.note(ReportsService.FX_NOTE);
    layout.sectionHeading('Monthly Cashflow (last 12 months)');
    if (incomes.length === 0 && expenses.length === 0) {
      layout.noRecords();
      return;
    }
    layout.table(
      [
        { label: 'Month', x: 40, width: 90 },
        { label: 'Income', x: 145, width: 95, align: 'right' },
        { label: 'Expenses', x: 250, width: 95, align: 'right' },
        { label: 'Savings', x: 355, width: 95, align: 'right' },
        { label: 'Rate %', x: 460, width: 95, align: 'right' },
      ],
      months.map((m) => {
        const savings = m.income - m.expenses;
        return [
          m.key,
          formatMoney(m.income),
          formatMoney(m.expenses),
          formatMoney(savings),
          formatPct(m.income > 0 ? (savings / m.income) * 100 : 0),
        ];
      }),
    );

    const totalIncome = months.reduce((s, m) => s + m.income, 0);
    const totalExpenses = months.reduce((s, m) => s + m.expenses, 0);
    layout.sectionHeading('Totals');
    layout.keyValue([
      ['Total Income', formatMoney(totalIncome)],
      ['Total Expenses', formatMoney(totalExpenses)],
      ['Total Savings', formatMoney(totalIncome - totalExpenses)],
      ['Avg Savings Rate', formatPct(totalIncome > 0 ? ((totalIncome - totalExpenses) / totalIncome) * 100 : 0)],
    ]);
  }

  // ─────────────────────────── family ───────────────────────────

  private async buildFamily(layout: PdfLayout, user: AuthUser) {
    layout.sectionHeading('Family Members');
    if (!user.familyId) {
      layout.noRecords();
      layout.note('You are not part of a family yet. Create one from the Family page.');
      return;
    }

    const members = await this.prisma.user.findMany({
      where: { familyId: user.familyId },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    });
    const memberIds = members.map((m) => m.id);

    const [rates, invRecords, bankRecords, loanByUser] = await Promise.all([
      this.fx.getRates(),
      this.prisma.investment.findMany({
        where: { userId: { in: memberIds } },
        select: { userId: true, currentValue: true, currency: true },
      }),
      this.prisma.bankAccount.findMany({
        where: { userId: { in: memberIds } },
        select: { userId: true, balance: true, currency: true },
      }),
      this.prisma.loan.groupBy({ by: ['userId'], where: { userId: { in: memberIds } }, _sum: { outstanding: true } }),
    ]);
    const sumFor = (rows: Array<{ userId: string; _sum: any }>, field: string, userId: string) =>
      num(rows.find((r) => r.userId === userId)?._sum?.[field]);

    const rows = members.map((m) => {
      const investments = invRecords
        .filter((i) => i.userId === m.id)
        .reduce((s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates), 0);
      const bank = bankRecords
        .filter((b) => b.userId === m.id)
        .reduce((s, b) => s + this.fx.toInr(num(b.balance), b.currency, rates), 0);
      const loans = sumFor(loanByUser, 'outstanding', m.id);
      return { name: m.name, investments, bank, loans, netWorth: investments + bank - loans };
    });

    layout.note(ReportsService.FX_NOTE);
    layout.table(
      [
        { label: 'Member', x: 40, width: 130 },
        { label: 'Investments', x: 175, width: 95, align: 'right' },
        { label: 'Bank', x: 275, width: 90, align: 'right' },
        { label: 'Loans', x: 370, width: 85, align: 'right' },
        { label: 'Net Worth', x: 460, width: 95, align: 'right' },
      ],
      rows.map((r) => [
        r.name,
        formatMoney(r.investments),
        formatMoney(r.bank),
        formatMoney(r.loans),
        formatMoney(r.netWorth),
      ]),
    );

    const totals = rows.reduce(
      (acc, r) => ({
        investments: acc.investments + r.investments,
        bank: acc.bank + r.bank,
        loans: acc.loans + r.loans,
        netWorth: acc.netWorth + r.netWorth,
      }),
      { investments: 0, bank: 0, loans: 0, netWorth: 0 },
    );

    layout.sectionHeading('Combined Totals');
    layout.keyValue([
      ['Members', String(members.length)],
      ['Total Investments', formatMoney(totals.investments)],
      ['Total Bank Balances', formatMoney(totals.bank)],
      ['Total Loans Outstanding', formatMoney(totals.loans)],
      ['Combined Net Worth', formatMoney(totals.netWorth)],
    ]);
  }
}
