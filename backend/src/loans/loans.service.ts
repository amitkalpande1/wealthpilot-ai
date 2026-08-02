import { Injectable, NotFoundException } from '@nestjs/common';
import { LoanType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { num } from '../common/finance';
import { CreateLoanDto, UpdateLoanDto } from './loans.dto';

const LOAN_TYPE_LABELS: Record<LoanType, string> = {
  HOME: 'Home Loan',
  VEHICLE: 'Vehicle Loan',
  PERSONAL: 'Personal Loan',
  EDUCATION: 'Education Loan',
  GOLD_LOAN: 'Gold Loan',
  CREDIT_CARD: 'Credit Card',
};

@Injectable()
export class LoansService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
  ) {}

  async list(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    return this.prisma.loan.findMany({
      where: { userId: { in: userIds } },
      orderBy: { outstanding: 'desc' },
      include: { user: { select: { id: true, name: true } } },
    });
  }

  async create(user: AuthUser, dto: CreateLoanDto) {
    const { startDate, endDate, ...rest } = dto;
    return this.prisma.loan.create({
      data: {
        ...rest,
        startDate: new Date(startDate),
        endDate: endDate ? new Date(endDate) : undefined,
        userId: user.id,
      },
    });
  }

  async update(user: AuthUser, id: string, dto: UpdateLoanDto) {
    await this.ensureOwned(user, id);
    const { startDate, endDate, ...rest } = dto;
    const data: any = { ...rest };
    if (startDate !== undefined) data.startDate = new Date(startDate);
    if (endDate !== undefined) data.endDate = new Date(endDate);
    return this.prisma.loan.update({ where: { id }, data });
  }

  async remove(user: AuthUser, id: string) {
    await this.ensureOwned(user, id);
    await this.prisma.loan.delete({ where: { id } });
    return { deleted: true };
  }

  async summary(user: AuthUser, scope?: string) {
    const loans = await this.list(user, scope);
    const totalOutstanding = loans.reduce((s, l) => s + num(l.outstanding), 0);
    const totalEmi = loans.reduce((s, l) => s + num(l.emi), 0);

    const byTypeMap = new Map<LoanType, { outstanding: number; emi: number; count: number }>();
    for (const l of loans) {
      const entry = byTypeMap.get(l.type) ?? { outstanding: 0, emi: 0, count: 0 };
      entry.outstanding += num(l.outstanding);
      entry.emi += num(l.emi);
      entry.count += 1;
      byTypeMap.set(l.type, entry);
    }
    const byType = Array.from(byTypeMap.entries()).map(([type, entry]) => ({
      type,
      label: LOAN_TYPE_LABELS[type],
      ...entry,
    }));

    const creditCards = loans
      .filter((l) => l.type === LoanType.CREDIT_CARD)
      .map((l) => ({
        id: l.id,
        lender: l.lender,
        outstanding: num(l.outstanding),
        creditLimit: num(l.creditLimit),
        utilizationPct: num(l.creditLimit) > 0 ? (num(l.outstanding) / num(l.creditLimit)) * 100 : 0,
        dueDay: l.dueDay,
      }));

    return { totalOutstanding, totalEmi, byType, creditCards };
  }

  private async ensureOwned(user: AuthUser, id: string) {
    const loan = await this.prisma.loan.findFirst({ where: { id, userId: user.id } });
    if (!loan) throw new NotFoundException('Loan not found');
    return loan;
  }
}
