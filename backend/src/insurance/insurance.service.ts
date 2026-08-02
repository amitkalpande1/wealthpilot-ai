import { Injectable, NotFoundException } from '@nestjs/common';
import { InsuranceType, PremiumFrequency } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { num } from '../common/finance';
import { CreateInsuranceClaimDto, CreateInsuranceDto, UpdateInsuranceDto } from './insurance.dto';

const FREQUENCY_MULTIPLIER: Record<PremiumFrequency, number> = {
  MONTHLY: 12,
  QUARTERLY: 4,
  HALF_YEARLY: 2,
  YEARLY: 1,
  SINGLE: 0,
};

const INSURANCE_TYPE_LABELS: Record<InsuranceType, string> = {
  HEALTH: 'Health',
  LIFE: 'Life',
  TERM: 'Term',
  VEHICLE: 'Vehicle',
  HOME: 'Home',
  TRAVEL: 'Travel',
};

@Injectable()
export class InsuranceService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
  ) {}

  async list(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const policies = await this.prisma.insurance.findMany({
      where: { userId: { in: userIds } },
      orderBy: { renewalDate: 'asc' },
      include: { user: { select: { id: true, name: true } } },
    });
    return policies.map((p) => ({ ...p, annualPremium: this.annualPremium(p) }));
  }

  async findOne(user: AuthUser, id: string) {
    const policy = await this.prisma.insurance.findFirst({
      where: { id, userId: user.id },
      include: {
        claims: { orderBy: { date: 'desc' } },
        user: { select: { id: true, name: true } },
      },
    });
    if (!policy) throw new NotFoundException('Insurance policy not found');
    return { ...policy, annualPremium: this.annualPremium(policy) };
  }

  async create(user: AuthUser, dto: CreateInsuranceDto) {
    const { startDate, renewalDate, ...rest } = dto;
    return this.prisma.insurance.create({
      data: {
        ...rest,
        startDate: new Date(startDate),
        renewalDate: new Date(renewalDate),
        userId: user.id,
      },
    });
  }

  async update(user: AuthUser, id: string, dto: UpdateInsuranceDto) {
    await this.ensureOwned(user, id);
    const { startDate, renewalDate, ...rest } = dto;
    const data: any = { ...rest };
    if (startDate !== undefined) data.startDate = new Date(startDate);
    if (renewalDate !== undefined) data.renewalDate = new Date(renewalDate);
    return this.prisma.insurance.update({ where: { id }, data });
  }

  async remove(user: AuthUser, id: string) {
    await this.ensureOwned(user, id);
    await this.prisma.insurance.delete({ where: { id } });
    return { deleted: true };
  }

  async addClaim(user: AuthUser, id: string, dto: CreateInsuranceClaimDto) {
    await this.ensureOwned(user, id);
    await this.prisma.insuranceClaim.create({
      data: {
        insuranceId: id,
        date: new Date(dto.date),
        amount: dto.amount,
        status: dto.status ?? 'FILED',
        description: dto.description,
      },
    });
    return this.findOne(user, id);
  }

  async summary(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const policies = await this.prisma.insurance.findMany({
      where: { userId: { in: userIds } },
    });

    const totalCoverage = policies.reduce((s, p) => s + num(p.coverageAmount), 0);
    const annualPremium = policies.reduce((s, p) => s + this.annualPremium(p), 0);

    const byTypeMap = new Map<InsuranceType, { coverage: number; annualPremium: number; count: number }>();
    for (const p of policies) {
      const entry = byTypeMap.get(p.type) ?? { coverage: 0, annualPremium: 0, count: 0 };
      entry.coverage += num(p.coverageAmount);
      entry.annualPremium += this.annualPremium(p);
      entry.count += 1;
      byTypeMap.set(p.type, entry);
    }
    const byType = Array.from(byTypeMap.entries()).map(([type, entry]) => ({
      type,
      label: INSURANCE_TYPE_LABELS[type],
      ...entry,
    }));

    const now = new Date();
    const in60Days = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
    const upcomingRenewals = policies
      .filter((p) => p.renewalDate >= now && p.renewalDate <= in60Days)
      .sort((a, b) => a.renewalDate.getTime() - b.renewalDate.getTime())
      .map((p) => ({
        id: p.id,
        provider: p.provider,
        type: p.type,
        renewalDate: p.renewalDate,
        premium: num(p.premium),
      }));

    const lifeCoverGapNote = await this.lifeCoverGapNote(userIds, policies);

    return { totalCoverage, byType, annualPremium, upcomingRenewals, lifeCoverGapNote };
  }

  /** Compares LIFE + TERM cover against the 10x-annual-income thumb rule for the scoped users. */
  private async lifeCoverGapNote(userIds: string[], policies: any[]): Promise<string> {
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { monthlySalary: true, annualBonus: true },
    });
    const annualIncome = users.reduce(
      (s, u) => s + num(u.monthlySalary) * 12 + num(u.annualBonus),
      0,
    );
    const lifeCover = policies
      .filter((p) => p.type === InsuranceType.LIFE || p.type === InsuranceType.TERM)
      .reduce((s, p) => s + num(p.coverageAmount), 0);
    const recommended = annualIncome * 10;

    if (annualIncome <= 0) {
      return 'Add your income details to check whether your life cover meets the recommended 10x annual income.';
    }
    if (lifeCover >= recommended) {
      return `Your life cover of ${inr(lifeCover)} meets the recommended ${inr(recommended)} (10x annual income).`;
    }
    const gap = recommended - lifeCover;
    return `Your life cover of ${inr(lifeCover)} is ${inr(gap)} short of the recommended ${inr(
      recommended,
    )} (10x annual income) — consider additional term insurance.`;
  }

  private annualPremium(policy: { premium: unknown; premiumFrequency: PremiumFrequency }): number {
    return num(policy.premium) * FREQUENCY_MULTIPLIER[policy.premiumFrequency];
  }

  private async ensureOwned(user: AuthUser, id: string) {
    const policy = await this.prisma.insurance.findFirst({ where: { id, userId: user.id } });
    if (!policy) throw new NotFoundException('Insurance policy not found');
    return policy;
  }
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
