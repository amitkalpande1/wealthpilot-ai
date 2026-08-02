import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateProfileDto } from './users.dto';

const SAFE_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  familyId: true,
  avatarUrl: true,
  phone: true,
  dateOfBirth: true,
  monthlySalary: true,
  salaryCurrency: true,
  annualBonus: true,
  incrementMonth: true,
  retirementAge: true,
  currentAge: true,
  monthlyExpenses: true,
  riskProfile: true,
  emergencyFundTarget: true,
  settings: true,
  twoFactorEnabled: true,
  createdAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: SAFE_SELECT });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  updateProfile(userId: string, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { ...dto, dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined },
      select: SAFE_SELECT,
    });
  }

  async getSettings(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { settings: true } });
    return user?.settings ?? {};
  }

  async updateSettings(userId: string, patch: Record<string, unknown>) {
    const current = (await this.getSettings(userId)) as Record<string, unknown>;
    const merged = { ...current, ...patch };
    await this.prisma.user.update({ where: { id: userId }, data: { settings: merged as any } });
    return merged;
  }
}
