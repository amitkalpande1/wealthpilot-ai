import { Injectable, NotFoundException } from '@nestjs/common';
import { Recurrence, TaskCategory, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { CreateTaskDto, UpdateTaskDto } from './tasks.dto';

@Injectable()
export class TasksService {
  constructor(
    private prisma: PrismaService,
    private scope: ScopeService,
  ) {}

  async list(user: AuthUser, scope?: string, status?: string, category?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    return this.prisma.task.findMany({
      where: {
        userId: { in: userIds },
        parentId: null,
        ...(status ? { status: status as TaskStatus } : {}),
        ...(category ? { category: category as TaskCategory } : {}),
      },
      include: {
        subtasks: { orderBy: { createdAt: 'asc' } },
        dependsOn: { select: { id: true, title: true, status: true } },
        user: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async create(user: AuthUser, dto: CreateTaskDto) {
    if (dto.parentId) await this.ensureOwned(user, dto.parentId);
    if (dto.dependsOnId) await this.ensureOwned(user, dto.dependsOnId);
    const { dueDate, reminderAt, ...rest } = dto;
    return this.prisma.task.create({
      data: {
        ...rest,
        userId: user.id,
        dueDate: dueDate ? new Date(dueDate) : undefined,
        reminderAt: reminderAt ? new Date(reminderAt) : undefined,
      },
      include: {
        subtasks: true,
        dependsOn: { select: { id: true, title: true, status: true } },
      },
    });
  }

  async update(user: AuthUser, id: string, dto: UpdateTaskDto) {
    await this.ensureOwned(user, id);
    if (dto.parentId) await this.ensureOwned(user, dto.parentId);
    if (dto.dependsOnId) await this.ensureOwned(user, dto.dependsOnId);
    const { dueDate, reminderAt, ...rest } = dto;
    return this.prisma.task.update({
      where: { id },
      data: {
        ...rest,
        ...(dueDate !== undefined ? { dueDate: new Date(dueDate) } : {}),
        ...(reminderAt !== undefined ? { reminderAt: new Date(reminderAt) } : {}),
      },
      include: {
        subtasks: true,
        dependsOn: { select: { id: true, title: true, status: true } },
      },
    });
  }

  async remove(user: AuthUser, id: string) {
    await this.ensureOwned(user, id);
    await this.prisma.task.delete({ where: { id } });
    return { deleted: true };
  }

  async setStatus(user: AuthUser, id: string, status: TaskStatus) {
    const task = await this.ensureOwned(user, id);
    const completing = status === TaskStatus.COMPLETED;
    const updated = await this.prisma.task.update({
      where: { id },
      data: { status, completedAt: completing ? new Date() : null },
      include: {
        subtasks: true,
        dependsOn: { select: { id: true, title: true, status: true } },
      },
    });

    // Completing a recurring task spawns the next occurrence.
    if (completing && task.recurrence !== Recurrence.NONE) {
      await this.prisma.task.create({
        data: {
          userId: task.userId,
          title: task.title,
          description: task.description,
          category: task.category,
          priority: task.priority,
          status: TaskStatus.PENDING,
          dueDate: this.advance(task.dueDate, task.recurrence),
          reminderAt: this.advance(task.reminderAt, task.recurrence),
          recurrence: task.recurrence,
          notes: task.notes,
          aiGenerated: task.aiGenerated,
          parentId: task.parentId,
          dependsOnId: task.dependsOnId,
          completedAt: null,
        },
      });
    }
    return updated;
  }

  async summary(user: AuthUser, scope?: string) {
    const userIds = await this.scope.resolveUserIds(user, scope);
    const now = new Date();
    const [pending, inProgress, completed, overdue, upcoming] = await Promise.all([
      this.prisma.task.count({ where: { userId: { in: userIds }, status: TaskStatus.PENDING } }),
      this.prisma.task.count({ where: { userId: { in: userIds }, status: TaskStatus.IN_PROGRESS } }),
      this.prisma.task.count({ where: { userId: { in: userIds }, status: TaskStatus.COMPLETED } }),
      this.prisma.task.count({
        where: {
          userId: { in: userIds },
          dueDate: { lt: now },
          status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] },
        },
      }),
      this.prisma.task.findMany({
        where: {
          userId: { in: userIds },
          status: { in: [TaskStatus.PENDING, TaskStatus.IN_PROGRESS] },
          dueDate: { not: null },
        },
        orderBy: { dueDate: 'asc' },
        take: 5,
        select: {
          id: true,
          title: true,
          category: true,
          priority: true,
          status: true,
          dueDate: true,
        },
      }),
    ]);
    return { pending, inProgress, completed, overdue, upcoming };
  }

  private advance(date: Date | null, recurrence: Recurrence): Date | null {
    if (!date) return null;
    const d = new Date(date);
    switch (recurrence) {
      case Recurrence.DAILY:
        d.setDate(d.getDate() + 1);
        break;
      case Recurrence.WEEKLY:
        d.setDate(d.getDate() + 7);
        break;
      case Recurrence.MONTHLY:
        d.setMonth(d.getMonth() + 1);
        break;
      case Recurrence.QUARTERLY:
        d.setMonth(d.getMonth() + 3);
        break;
      case Recurrence.YEARLY:
        d.setFullYear(d.getFullYear() + 1);
        break;
      default:
        return d;
    }
    return d;
  }

  private async ensureOwned(user: AuthUser, id: string) {
    const task = await this.prisma.task.findFirst({ where: { id, userId: user.id } });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }
}
