import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { futureValue, monthsBetween, num, requiredMonthlySip, sipFutureValue } from '../common/finance';
import { CreateGoalDto, UpdateGoalDto } from './goals.dto';

const MAX_PROJECTION_MONTHS = 600;

@Injectable()
export class GoalsService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
  ) {}

  async list(user: AuthUser, scope?: string) {
    const where = await this.scopedWhere(user, scope);
    const goals = await this.prisma.goal.findMany({
      where,
      orderBy: { targetDate: 'asc' },
      include: { user: { select: { id: true, name: true } } },
    });
    return goals.map((g) => this.augment(g));
  }

  async create(user: AuthUser, dto: CreateGoalDto) {
    const { targetDate, isFamilyGoal, ...rest } = dto;
    const goal = await this.prisma.goal.create({
      data: {
        ...rest,
        targetDate: new Date(targetDate),
        userId: user.id,
        familyId: isFamilyGoal && user.familyId ? user.familyId : undefined,
      },
      include: { user: { select: { id: true, name: true } } },
    });
    return this.augment(goal);
  }

  async update(user: AuthUser, id: string, dto: UpdateGoalDto) {
    await this.ensureOwned(user, id);
    const { targetDate, isFamilyGoal, ...rest } = dto;
    const data: any = { ...rest };
    if (targetDate !== undefined) data.targetDate = new Date(targetDate);
    if (isFamilyGoal !== undefined) {
      data.familyId = isFamilyGoal && user.familyId ? user.familyId : null;
    }
    const goal = await this.prisma.goal.update({
      where: { id },
      data,
      include: { user: { select: { id: true, name: true } } },
    });
    return this.augment(goal);
  }

  async remove(user: AuthUser, id: string) {
    await this.ensureOwned(user, id);
    await this.prisma.goal.delete({ where: { id } });
    return { deleted: true };
  }

  /** scope=me → own goals; scope=family → goals of any family member or attached to the family. */
  private async scopedWhere(user: AuthUser, scope?: string) {
    if (scope === 'family' && user.familyId) {
      const userIds = await this.scope.resolveUserIds(user, scope);
      return { OR: [{ userId: { in: userIds } }, { familyId: user.familyId }] };
    }
    return { userId: user.id };
  }

  private augment(goal: any) {
    const now = new Date();
    const target = num(goal.targetAmount);
    const current = num(goal.currentAmount);
    const monthly = num(goal.monthlyContribution);
    const ratePct = num(goal.expectedReturnPct);
    const months = Math.max(0, monthsBetween(now, goal.targetDate));

    const completionPct = target > 0 ? Math.min(100, (current / target) * 100) : 100;
    const neededSip = requiredMonthlySip(target, current, ratePct, months);
    const projectedAmountAtTarget =
      futureValue(current, ratePct, months) + sipFutureValue(monthly, ratePct, months);
    const projectedCompletionDate = this.projectCompletionDate(now, target, current, monthly, ratePct);
    const onTrack = projectedAmountAtTarget >= target;

    let recommendation: string;
    if (current >= target) {
      recommendation = `Target reached — you have saved ${inr(current)} of ${inr(target)}.`;
    } else if (onTrack) {
      recommendation = `On track — projected to reach ${inr(projectedAmountAtTarget)} by the target date.`;
    } else {
      const extra = Math.max(0, neededSip - monthly);
      recommendation = `Off track — increase your monthly contribution by ${inr(extra)} (to ${inr(
        neededSip,
      )}/month) to reach ${inr(target)} on time.`;
    }

    return {
      ...goal,
      completionPct,
      requiredMonthlySip: neededSip,
      projectedAmountAtTarget,
      projectedCompletionDate,
      onTrack,
      recommendation,
    };
  }

  /** Iterates month by month compounding corpus + contributions until target is met (cap 600 months). */
  private projectCompletionDate(
    now: Date,
    target: number,
    current: number,
    monthly: number,
    ratePct: number,
  ): Date | null {
    if (current >= target) return now;
    const r = ratePct / 100 / 12;
    let value = current;
    for (let m = 1; m <= MAX_PROJECTION_MONTHS; m++) {
      value = value * (1 + r) + monthly;
      if (value >= target) {
        return new Date(now.getFullYear(), now.getMonth() + m, now.getDate());
      }
    }
    return null;
  }

  private async ensureOwned(user: AuthUser, id: string) {
    const or: any[] = [{ userId: user.id }];
    if (user.familyId) or.push({ familyId: user.familyId });
    const goal = await this.prisma.goal.findFirst({ where: { id, OR: or } });
    if (!goal) throw new NotFoundException('Goal not found');
    return goal;
  }
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
