import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { num } from '../common/finance';

/**
 * Records real net-worth snapshots: monthly via cron for every user,
 * and on demand via POST /analytics/snapshot. History charts read these rows.
 */
@Injectable()
export class SnapshotService {
  private readonly logger = new Logger(SnapshotService.name);

  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
  ) {}

  /** Computes and upserts today's snapshot for one user. Returns the snapshot row. */
  async snapshotUser(userId: string) {
    const [investments, banks, loans, rates] = await Promise.all([
      this.prisma.investment.findMany({ where: { userId } }),
      this.prisma.bankAccount.findMany({ where: { userId } }),
      this.prisma.loan.findMany({ where: { userId } }),
      this.fx.getRates(),
    ]);

    const inr = (amount: unknown, currency?: any) => this.fx.toInr(num(amount), currency, rates);
    const sumTypes = (...types: string[]) =>
      investments
        .filter((i) => types.includes(i.type))
        .reduce((s, i) => s + inr(i.currentValue, i.currency), 0);

    const cash = banks.reduce((s, b) => s + inr(b.balance, b.currency), 0);
    const investTotal = investments.reduce((s, i) => s + inr(i.currentValue, i.currency), 0);
    const loansOutstanding = loans.reduce((s, l) => s + num(l.outstanding), 0);
    const netWorth = cash + investTotal - loansOutstanding;

    const breakdown = {
      cash,
      mutualFunds: sumTypes('MUTUAL_FUND'),
      stocks: sumTypes('STOCK', 'ETF'),
      gold: sumTypes('GOLD'),
      fd: sumTypes('FIXED_DEPOSIT', 'RECURRING_DEPOSIT'),
      epf: sumTypes('EPF'),
      nps: sumTypes('NPS'),
      ppf: sumTypes('PPF'),
      realEstate: sumTypes('REAL_ESTATE'),
      other: sumTypes('BOND', 'LIQUID_FUND', 'DEBT_FUND'),
      loans: loansOutstanding,
    };

    const today = new Date();
    const date = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
    return this.prisma.netWorthSnapshot.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, netWorth, breakdown },
      update: { netWorth, breakdown },
    });
  }

  /** On-demand snapshot for the caller (scope=family snapshots every member). */
  async snapshotNow(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const snapshots: Awaited<ReturnType<SnapshotService['snapshotUser']>>[] = [];
    for (const id of userIds) snapshots.push(await this.snapshotUser(id));
    return { recorded: snapshots.length, snapshots };
  }

  /** Monthly history point for every user — 1st of the month, 07:00. */
  @Cron('0 7 1 * *')
  async monthlySnapshots() {
    const users = await this.prisma.user.findMany({ select: { id: true } });
    for (const u of users) {
      try {
        await this.snapshotUser(u.id);
      } catch (err) {
        this.logger.error(`snapshot failed for user ${u.id}: ${err}`);
      }
    }
    this.logger.log(`Recorded monthly net-worth snapshots for ${users.length} users`);
  }
}
