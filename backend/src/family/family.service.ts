import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';

@Injectable()
export class FamilyService {
  constructor(private prisma: PrismaService) {}

  async get(user: AuthUser) {
    if (!user.familyId) return null;
    return this.prisma.family.findUnique({
      where: { id: user.familyId },
      include: {
        members: { select: { id: true, name: true, email: true, avatarUrl: true, role: true } },
      },
    });
  }

  async create(user: AuthUser, name: string) {
    if (user.familyId) throw new BadRequestException('You already belong to a family');
    const family = await this.prisma.family.create({ data: { name } });
    await this.prisma.user.update({ where: { id: user.id }, data: { familyId: family.id } });
    return this.prisma.family.findUnique({
      where: { id: family.id },
      include: { members: { select: { id: true, name: true, email: true, avatarUrl: true, role: true } } },
    });
  }

  async addMember(user: AuthUser, email: string) {
    if (!user.familyId) throw new BadRequestException('Create a family first');
    const member = await this.prisma.user.findUnique({ where: { email } });
    if (!member) throw new NotFoundException('No user with that email — ask them to sign up first');
    if (member.familyId && member.familyId !== user.familyId)
      throw new BadRequestException('That user already belongs to another family');
    await this.prisma.user.update({ where: { id: member.id }, data: { familyId: user.familyId } });
    return this.get(user);
  }
}
