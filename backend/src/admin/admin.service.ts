import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { AdminUpdateUserDto, UpdateFeatureFlagDto } from './admin.dto';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  familyId: true,
  avatarUrl: true,
  phone: true,
  twoFactorEnabled: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
  ) {}

  listUsers() {
    return this.prisma.user.findMany({
      select: {
        ...SAFE_USER_SELECT,
        family: { select: { id: true, name: true } },
        _count: { select: { investments: true, tasks: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async updateUser(admin: AuthUser, id: string, dto: AdminUpdateUserDto) {
    const existing = await this.prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException('User not found');

    const data: Record<string, unknown> = {};
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.familyId !== undefined) data.familyId = dto.familyId;

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      select: { ...SAFE_USER_SELECT, family: { select: { id: true, name: true } } },
    });
    await this.audit(admin, 'admin.user.update', 'User', id, { changes: data });
    return updated;
  }

  async deleteUser(admin: AuthUser, id: string) {
    if (id === admin.id) throw new BadRequestException('You cannot delete your own account');
    const existing = await this.prisma.user.findUnique({ where: { id }, select: { id: true, email: true } });
    if (!existing) throw new NotFoundException('User not found');

    await this.prisma.user.delete({ where: { id } });
    await this.audit(admin, 'admin.user.delete', 'User', id, { email: existing.email });
    return { deleted: true };
  }

  auditLogs(limit?: string) {
    const take = Math.min(Math.max(parseInt(limit ?? '', 10) || 100, 1), 500);
    return this.prisma.auditLog.findMany({
      take,
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
  }

  featureFlags() {
    return this.prisma.featureFlag.findMany({ orderBy: { key: 'asc' } });
  }

  async updateFeatureFlag(admin: AuthUser, key: string, dto: UpdateFeatureFlagDto) {
    const flag = await this.prisma.featureFlag.upsert({
      where: { key },
      update: { enabled: dto.enabled },
      create: { key, enabled: dto.enabled },
    });
    await this.audit(admin, 'admin.flag.update', 'FeatureFlag', key, { enabled: dto.enabled });
    return flag;
  }

  async backup(admin: AuthUser) {
    const [
      users,
      families,
      bankAccounts,
      investments,
      investmentTxns,
      sips,
      goals,
      insurances,
      loans,
      incomeRecords,
      expenseRecords,
      taxProfiles,
      tasks,
      notifications,
      documents,
      netWorthSnapshots,
    ] = await Promise.all([
      this.prisma.user.findMany(),
      this.prisma.family.findMany(),
      this.prisma.bankAccount.findMany(),
      this.prisma.investment.findMany(),
      this.prisma.investmentTxn.findMany(),
      this.prisma.sip.findMany(),
      this.prisma.goal.findMany(),
      this.prisma.insurance.findMany(),
      this.prisma.loan.findMany(),
      this.prisma.incomeRecord.findMany(),
      this.prisma.expenseRecord.findMany(),
      this.prisma.taxProfile.findMany(),
      this.prisma.task.findMany(),
      this.prisma.notification.findMany(),
      this.prisma.document.findMany(),
      this.prisma.netWorthSnapshot.findMany(),
    ]);

    await this.audit(admin, 'admin.backup', 'Backup', null, { tables: 16 });

    return {
      users: users.map(({ passwordHash, ...safe }) => safe),
      families,
      bankAccounts,
      investments,
      investmentTxns,
      sips,
      goals,
      insurances,
      loans,
      incomeRecords,
      expenseRecords,
      taxProfiles,
      tasks,
      notifications,
      documents,
      netWorthSnapshots,
    };
  }

  async stats() {
    const [users, families, investments, tasksCompleted] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.family.count(),
      this.prisma.investment.count(),
      this.prisma.task.count({ where: { status: 'COMPLETED' } }),
    ]);
    return { users, families, investments, tasksCompleted };
  }

  private audit(admin: AuthUser, action: string, entity: string, entityId: string | null, meta: object = {}) {
    return this.prisma.auditLog.create({
      data: { userId: admin.id, action, entity, entityId, meta: meta as any },
    });
  }
}
