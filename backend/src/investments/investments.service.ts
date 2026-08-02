import { Injectable, NotFoundException } from '@nestjs/common';
import { InvestmentType, TxnType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxRates, FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Cashflow, num, xirr } from '../common/finance';
import { CreateInvestmentDto, CreateInvestmentTxnDto, UpdateInvestmentDto } from './investments.dto';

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
export class InvestmentsService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
  ) {}

  async list(user: AuthUser, scope?: string, type?: string) {
    const [investments, rates] = await Promise.all([
      this.fetchScoped(user, scope, type),
      this.fx.getRates(),
    ]);
    const totalCurrentInr = investments.reduce(
      (s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates),
      0,
    );
    return investments.map((inv) => {
      const { transactions, ...rest } = inv;
      return { ...rest, ...this.computedFields(inv, totalCurrentInr, rates) };
    });
  }

  async findOne(user: AuthUser, id: string) {
    const investment = await this.prisma.investment.findFirst({
      where: { id, userId: user.id },
      include: {
        transactions: { orderBy: { date: 'desc' } },
        user: { select: { id: true, name: true } },
      },
    });
    if (!investment) throw new NotFoundException('Investment not found');
    const [siblings, rates] = await Promise.all([
      this.prisma.investment.findMany({
        where: { userId: user.id },
        select: { currentValue: true, currency: true },
      }),
      this.fx.getRates(),
    ]);
    const totalCurrentInr = siblings.reduce(
      (s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates),
      0,
    );
    return { ...investment, ...this.computedFields(investment, totalCurrentInr, rates) };
  }

  async create(user: AuthUser, dto: CreateInvestmentDto) {
    const { startDate, maturityDate, ...rest } = dto;
    return this.prisma.investment.create({
      data: {
        ...rest,
        startDate: startDate ? new Date(startDate) : undefined,
        maturityDate: maturityDate ? new Date(maturityDate) : undefined,
        userId: user.id,
      },
    });
  }

  async update(user: AuthUser, id: string, dto: UpdateInvestmentDto) {
    await this.ensureOwned(user, id);
    const { startDate, maturityDate, ...rest } = dto;
    const data: any = { ...rest };
    if (startDate !== undefined) data.startDate = new Date(startDate);
    if (maturityDate !== undefined) data.maturityDate = new Date(maturityDate);
    return this.prisma.investment.update({ where: { id }, data });
  }

  async remove(user: AuthUser, id: string) {
    await this.ensureOwned(user, id);
    await this.prisma.investment.delete({ where: { id } });
    return { deleted: true };
  }

  async addTransaction(user: AuthUser, id: string, dto: CreateInvestmentTxnDto) {
    const investment = await this.ensureOwned(user, id);
    await this.prisma.investmentTxn.create({
      data: {
        investmentId: id,
        type: dto.type,
        date: new Date(dto.date),
        amount: dto.amount,
        units: dto.units,
        nav: dto.nav,
      },
    });
    if (dto.type === TxnType.BUY || dto.type === TxnType.SELL) {
      const sign = dto.type === TxnType.BUY ? 1 : -1;
      const data: any = {
        units: num(investment.units) + sign * num(dto.units),
        investedAmount: num(investment.investedAmount) + sign * dto.amount,
        currentValue: num(investment.currentValue) + sign * dto.amount,
      };
      if (dto.nav !== undefined) data.currentNav = dto.nav;
      await this.prisma.investment.update({ where: { id }, data });
    }
    return this.findOne(user, id);
  }

  /** Deletes a transaction and reverses the BUY/SELL adjustment it made to the investment. */
  async removeTransaction(user: AuthUser, id: string, txnId: string) {
    const investment = await this.ensureOwned(user, id);
    const txn = await this.prisma.investmentTxn.findFirst({ where: { id: txnId, investmentId: id } });
    if (!txn) throw new NotFoundException('Transaction not found');
    await this.prisma.investmentTxn.delete({ where: { id: txnId } });
    if (txn.type === TxnType.BUY || txn.type === TxnType.SELL) {
      const sign = txn.type === TxnType.BUY ? -1 : 1; // reverse of the original adjustment
      await this.prisma.investment.update({
        where: { id },
        data: {
          units: Math.max(0, num(investment.units) + sign * num(txn.units)),
          investedAmount: Math.max(0, num(investment.investedAmount) + sign * num(txn.amount)),
          currentValue: Math.max(0, num(investment.currentValue) + sign * num(txn.amount)),
        },
      });
    }
    return this.findOne(user, id);
  }

  async summary(user: AuthUser, scope?: string) {
    const [investments, rates] = await Promise.all([this.fetchScoped(user, scope), this.fx.getRates()]);
    // Totals in INR (each investment converted from its native currency).
    const totalInvested = investments.reduce(
      (s, i) => s + this.fx.toInr(num(i.investedAmount), i.currency, rates),
      0,
    );
    const totalCurrent = investments.reduce(
      (s, i) => s + this.fx.toInr(num(i.currentValue), i.currency, rates),
      0,
    );
    const totalReturnPct = totalInvested > 0 ? ((totalCurrent - totalInvested) / totalInvested) * 100 : 0;

    // Portfolio-level XIRR: all transactions across investments + total current value today.
    // Cashflows are converted to INR before merging — mixed currencies can't share an NPV.
    const now = new Date();
    const flows: Cashflow[] = [];
    for (const inv of investments) {
      for (const t of inv.transactions) {
        const amount = this.fx.toInr(num(t.amount), inv.currency, rates);
        flows.push({ date: t.date, amount: t.type === TxnType.BUY ? -amount : amount });
      }
    }
    if (totalCurrent > 0 && flows.length > 0) flows.push({ date: now, amount: totalCurrent });
    flows.sort((a, b) => a.date.getTime() - b.date.getTime());
    const portfolioXirr = xirr(flows);

    // Allocation grouped by type (INR values).
    const byType = new Map<InvestmentType, { value: number; targets: number[] }>();
    for (const inv of investments) {
      const entry = byType.get(inv.type) ?? { value: 0, targets: [] };
      entry.value += this.fx.toInr(num(inv.currentValue), inv.currency, rates);
      if (inv.targetAllocationPct !== null && inv.targetAllocationPct !== undefined) {
        entry.targets.push(num(inv.targetAllocationPct));
      }
      byType.set(inv.type, entry);
    }
    const allocation = Array.from(byType.entries()).map(([type, entry]) => ({
      type,
      label: INVESTMENT_TYPE_LABELS[type],
      value: entry.value,
      pct: totalCurrent > 0 ? (entry.value / totalCurrent) * 100 : 0,
      targetPct:
        entry.targets.length > 0
          ? entry.targets.reduce((s, t) => s + t, 0) / entry.targets.length
          : null,
    }));
    allocation.sort((a, b) => b.value - a.value);

    // Top / bottom performers by absolute return % (min ₹1000 invested, INR-converted).
    const performers = investments
      .map((inv) => {
        const invested = num(inv.investedAmount);
        const current = num(inv.currentValue);
        return {
          id: inv.id,
          name: inv.name,
          type: inv.type,
          currency: inv.currency,
          investedAmount: invested,
          currentValue: current,
          investedAmountInr: this.fx.toInr(invested, inv.currency, rates),
          currentValueInr: this.fx.toInr(current, inv.currency, rates),
          absoluteReturn: current - invested,
          absoluteReturnPct: invested > 0 ? ((current - invested) / invested) * 100 : 0,
        };
      })
      .filter((p) => p.investedAmountInr >= 1000)
      .sort((a, b) => b.absoluteReturnPct - a.absoluteReturnPct);

    return {
      totalInvested,
      totalCurrent,
      totalReturnPct,
      xirr: portfolioXirr,
      allocation,
      topPerformers: performers.slice(0, 3),
      underperformers: performers.slice(-3).reverse(),
    };
  }

  private async fetchScoped(user: AuthUser, scope?: string, type?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const where: any = { userId: { in: userIds } };
    if (type && type in InvestmentType) where.type = type;
    return this.prisma.investment.findMany({
      where,
      orderBy: { currentValue: 'desc' },
      include: {
        transactions: { orderBy: { date: 'asc' } },
        user: { select: { id: true, name: true } },
      },
    });
  }

  private computedFields(inv: any, totalCurrentInr: number, rates: FxRates) {
    const invested = num(inv.investedAmount);
    const current = num(inv.currentValue);
    const investedAmountInr = this.fx.toInr(invested, inv.currency, rates);
    const currentValueInr = this.fx.toInr(current, inv.currency, rates);
    const absoluteReturn = current - invested;
    return {
      investedAmountInr,
      currentValueInr,
      absoluteReturn,
      absoluteReturnInr: currentValueInr - investedAmountInr,
      absoluteReturnPct: invested > 0 ? (absoluteReturn / invested) * 100 : 0,
      xirr: this.computeXirr(inv),
      allocationPct: totalCurrentInr > 0 ? (currentValueInr / totalCurrentInr) * 100 : 0,
    };
  }

  private computeXirr(inv: any): number | null {
    const flows: Cashflow[] = [];
    for (const t of inv.transactions ?? []) {
      const amount = num(t.amount);
      flows.push({ date: t.date, amount: t.type === TxnType.BUY ? -amount : amount });
    }
    if (flows.length === 0) return null;
    const current = num(inv.currentValue);
    if (current > 0) flows.push({ date: new Date(), amount: current });
    flows.sort((a, b) => a.date.getTime() - b.date.getTime());
    return xirr(flows);
  }

  private async ensureOwned(user: AuthUser, id: string) {
    const investment = await this.prisma.investment.findFirst({ where: { id, userId: user.id } });
    if (!investment) throw new NotFoundException('Investment not found');
    return investment;
  }
}
