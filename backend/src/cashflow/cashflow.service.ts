import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { num } from '../common/finance';
import { CreateExpenseDto, CreateIncomeDto } from './cashflow.dto';

@Injectable()
export class CashflowService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
  ) {}

  private parseMonths(months?: string): number {
    const n = parseInt(months ?? '', 10);
    return Number.isFinite(n) && n > 0 ? n : 12;
  }

  private sinceDate(months: number): Date {
    const now = new Date();
    const d = new Date(now);
    d.setMonth(d.getMonth() - months);
    return d;
  }

  async listIncome(user: AuthUser, scope?: string, months?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const since = this.sinceDate(this.parseMonths(months));
    return this.prisma.incomeRecord.findMany({
      where: { userId: { in: userIds }, date: { gte: since } },
      orderBy: { date: 'desc' },
      include: { user: { select: { id: true, name: true } } },
    });
  }

  async createIncome(user: AuthUser, dto: CreateIncomeDto) {
    return this.prisma.incomeRecord.create({
      data: {
        userId: user.id,
        type: dto.type,
        amount: dto.amount,
        currency: dto.currency,
        date: new Date(dto.date),
        description: dto.description,
        taxable: dto.taxable,
      },
    });
  }

  async listExpenses(user: AuthUser, scope?: string, months?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const since = this.sinceDate(this.parseMonths(months));
    return this.prisma.expenseRecord.findMany({
      where: { userId: { in: userIds }, date: { gte: since } },
      orderBy: { date: 'desc' },
      include: { user: { select: { id: true, name: true } } },
    });
  }

  async createExpense(user: AuthUser, dto: CreateExpenseDto) {
    return this.prisma.expenseRecord.create({
      data: {
        userId: user.id,
        category: dto.category,
        amount: dto.amount,
        date: new Date(dto.date),
        description: dto.description,
      },
    });
  }

  async summary(user: AuthUser, scope?: string, months?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const n = this.parseMonths(months);
    const now = new Date();
    // First day of the oldest month in the window (window = last n calendar months incl. current).
    const windowStart = new Date(now.getFullYear(), now.getMonth() - (n - 1), 1);

    const [incomes, expenses, rates] = await Promise.all([
      this.prisma.incomeRecord.findMany({
        where: { userId: { in: userIds }, date: { gte: windowStart } },
        select: { amount: true, currency: true, date: true },
      }),
      this.prisma.expenseRecord.findMany({
        where: { userId: { in: userIds }, date: { gte: windowStart } },
        select: { amount: true, date: true },
      }),
      this.fx.getRates(),
    ]);

    const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

    const incomeByMonth: Record<string, number> = {};
    for (const rec of incomes) {
      const key = monthKey(rec.date);
      incomeByMonth[key] = (incomeByMonth[key] ?? 0) + this.fx.toInr(num(rec.amount), rec.currency, rates);
    }
    const expensesByMonth: Record<string, number> = {};
    for (const rec of expenses) {
      const key = monthKey(rec.date);
      expensesByMonth[key] = (expensesByMonth[key] ?? 0) + num(rec.amount);
    }

    const monthsOut: Array<{
      month: string;
      income: number;
      expenses: number;
      savings: number;
      savingsRate: number;
    }> = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = monthKey(d);
      const income = incomeByMonth[key] ?? 0;
      const exp = expensesByMonth[key] ?? 0;
      const savings = income - exp;
      const savingsRate = income > 0 ? (savings / income) * 100 : 0;
      monthsOut.push({ month: key, income, expenses: exp, savings, savingsRate });
    }

    const totalIncome = monthsOut.reduce((s, m) => s + m.income, 0);
    const totalExpenses = monthsOut.reduce((s, m) => s + m.expenses, 0);
    const withIncome = monthsOut.filter((m) => m.income > 0);
    const avgSavingsRate =
      withIncome.length > 0
        ? withIncome.reduce((s, m) => s + m.savingsRate, 0) / withIncome.length
        : 0;

    return { months: monthsOut, avgSavingsRate, totalIncome, totalExpenses };
  }
}
