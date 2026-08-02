import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { num } from '../common/finance';
import { CreateBankAccountDto, UpdateBankAccountDto } from './banks.dto';

@Injectable()
export class BanksService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
  ) {}

  async list(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const [accounts, rates] = await Promise.all([
      this.prisma.bankAccount.findMany({
        where: { userId: { in: userIds } },
        orderBy: [{ isPrimary: 'desc' }, { balance: 'desc' }],
        include: { user: { select: { id: true, name: true } } },
      }),
      this.fx.getRates(),
    ]);
    return accounts.map((a) => {
      const monthlyInterest = (num(a.balance) * num(a.interestRate)) / 100 / 12;
      return {
        ...a,
        monthlyInterest,
        balanceInr: this.fx.toInr(num(a.balance), a.currency, rates),
        monthlyInterestInr: this.fx.toInr(monthlyInterest, a.currency, rates),
        belowMinBalance: num(a.balance) < num(a.minBalance),
      };
    });
  }

  async create(user: AuthUser, dto: CreateBankAccountDto) {
    if (dto.isPrimary) {
      await this.prisma.bankAccount.updateMany({ where: { userId: user.id }, data: { isPrimary: false } });
    }
    return this.prisma.bankAccount.create({ data: { ...dto, userId: user.id } });
  }

  async update(user: AuthUser, id: string, dto: UpdateBankAccountDto) {
    await this.ensureOwned(user, id);
    if (dto.isPrimary) {
      await this.prisma.bankAccount.updateMany({ where: { userId: user.id }, data: { isPrimary: false } });
    }
    return this.prisma.bankAccount.update({ where: { id }, data: dto });
  }

  async remove(user: AuthUser, id: string) {
    await this.ensureOwned(user, id);
    await this.prisma.bankAccount.delete({ where: { id } });
    return { deleted: true };
  }

  async summary(user: AuthUser, scope?: string) {
    const [accounts, rates] = await Promise.all([this.list(user, scope), this.fx.getRates()]);
    const totalBalance = accounts.reduce((s, a) => s + a.balanceInr, 0);
    const salaryAccountBalance = accounts
      .filter((a) => a.isSalaryAccount)
      .reduce((s, a) => s + a.balanceInr, 0);
    const monthlyInterest = accounts.reduce((s, a) => s + a.monthlyInterestInr, 0);
    const interestEarnedFy = accounts.reduce(
      (s, a) => s + this.fx.toInr(num(a.interestEarnedFy), a.currency, rates),
      0,
    );
    return {
      totalBalance,
      salaryAccountBalance,
      monthlyInterest,
      interestEarnedFy,
      taxableInterest: Math.max(0, interestEarnedFy - 10000), // 80TTA
      accounts: accounts.length,
      lowBalanceAccounts: accounts
        .filter((a) => a.belowMinBalance)
        .map((a) => ({
          id: a.id,
          bankName: a.bankName,
          currency: a.currency,
          balance: num(a.balance),
          minBalance: num(a.minBalance),
        })),
    };
  }

  private async ensureOwned(user: AuthUser, id: string) {
    const account = await this.prisma.bankAccount.findFirst({ where: { id, userId: user.id } });
    if (!account) throw new NotFoundException('Bank account not found');
    return account;
  }
}
