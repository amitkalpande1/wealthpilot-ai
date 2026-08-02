import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from './decorators/current-user.decorator';

export type Scope = 'me' | 'family';

@Injectable()
export class ScopeService {
  constructor(private prisma: PrismaService) {}

  /** Resolves the set of user ids covered by the requested scope. */
  async resolveUserIds(user: AuthUser, scope?: string): Promise<string[]> {
    if (scope === 'family' && user.familyId) {
      const members = await this.prisma.user.findMany({
        where: { familyId: user.familyId },
        select: { id: true },
      });
      return members.map((m) => m.id);
    }
    return [user.id];
  }
}
