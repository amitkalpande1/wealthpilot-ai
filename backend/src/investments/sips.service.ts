import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { nextOccurrence, num } from '../common/finance';
import { CreateSipDto, UpdateSipDto } from './investments.dto';

@Injectable()
export class SipsService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
    private fx: FxService,
  ) {}

  async list(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const [sips, rates] = await Promise.all([
      this.prisma.sip.findMany({
        where: { userId: { in: userIds } },
        orderBy: [{ active: 'desc' }, { dayOfMonth: 'asc' }],
        include: {
          user: { select: { id: true, name: true } },
          investment: { select: { id: true, name: true, type: true } },
        },
      }),
      this.fx.getRates(),
    ]);
    return sips.map((s) => ({
      ...s,
      amountInr: this.fx.toInr(num(s.amount), s.currency, rates),
      nextDate: nextOccurrence(s.dayOfMonth),
    }));
  }

  async create(user: AuthUser, dto: CreateSipDto) {
    const { startDate, ...rest } = dto;
    return this.prisma.sip.create({
      data: {
        ...rest,
        startDate: startDate ? new Date(startDate) : undefined,
        userId: user.id,
      },
    });
  }

  async update(user: AuthUser, id: string, dto: UpdateSipDto) {
    await this.ensureOwned(user, id);
    const { startDate, ...rest } = dto;
    const data: any = { ...rest };
    if (startDate !== undefined) data.startDate = new Date(startDate);
    return this.prisma.sip.update({ where: { id }, data });
  }

  async remove(user: AuthUser, id: string) {
    await this.ensureOwned(user, id);
    await this.prisma.sip.delete({ where: { id } });
    return { deleted: true };
  }

  async summary(user: AuthUser, scope?: string) {
    const sips = await this.list(user, scope);
    const active = sips.filter((s) => s.active);
    return {
      monthlyTotal: active.reduce((s, sip) => s + sip.amountInr, 0),
      active: active.length,
      upcoming: active
        .slice()
        .sort((a, b) => a.nextDate.getTime() - b.nextDate.getTime())
        .slice(0, 5)
        .map((s) => ({
          id: s.id,
          name: s.name,
          amount: num(s.amount),
          currency: s.currency,
          amountInr: s.amountInr,
          nextDate: s.nextDate,
        })),
    };
  }

  private async ensureOwned(user: AuthUser, id: string) {
    const sip = await this.prisma.sip.findFirst({ where: { id, userId: user.id } });
    if (!sip) throw new NotFoundException('SIP not found');
    return sip;
  }
}
