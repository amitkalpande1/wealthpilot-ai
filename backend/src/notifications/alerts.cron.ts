import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AlertType, GoalType, InvestmentType, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { nextOccurrence, num } from '../common/finance';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AlertsCron {
  private readonly logger = new Logger(AlertsCron.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  private inr(n: number): string {
    return `₹${Math.round(n).toLocaleString('en-IN')}`;
  }

  private fmtDate(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  /** Skip if an unread notification of the same type for the same user was created in the last 3 days. */
  private async alreadyNotified(userId: string, type: AlertType): Promise<boolean> {
    const recent = await this.prisma.notification.findFirst({
      where: {
        userId,
        type,
        read: false,
        createdAt: { gte: new Date(Date.now() - 3 * DAY_MS) },
      },
    });
    return !!recent;
  }

  private async notifyDeduped(userId: string, type: AlertType, title: string, message: string) {
    if (await this.alreadyNotified(userId, type)) return;
    await this.notifications.notify(userId, { type, title, message });
  }

  @Cron('0 8 * * *')
  async dailyChecks() {
    this.logger.log('Running daily alert checks');
    const now = new Date();
    try {
      // Upcoming SIPs within the next 3 days
      const sips = await this.prisma.sip.findMany({ where: { active: true } });
      for (const sip of sips) {
        const nextDate = nextOccurrence(sip.dayOfMonth, now);
        if (nextDate.getTime() - now.getTime() <= 3 * DAY_MS) {
          await this.notifyDeduped(
            sip.userId,
            AlertType.SIP_UPCOMING,
            'SIP due soon',
            `Your SIP "${sip.name}" of ${this.inr(num(sip.amount))} is due on ${this.fmtDate(nextDate)}. Keep sufficient balance in your account.`,
          );
        }
      }

      // Insurance renewals within each policy's reminderDays
      const insurances = await this.prisma.insurance.findMany();
      for (const policy of insurances) {
        const renewal = new Date(policy.renewalDate);
        const windowEnd = new Date(now.getTime() + policy.reminderDays * DAY_MS);
        if (renewal >= now && renewal <= windowEnd) {
          await this.notifyDeduped(
            policy.userId,
            AlertType.INSURANCE_RENEWAL,
            'Insurance renewal due',
            `Your ${policy.type} policy from ${policy.provider} (policy no. ${policy.policyNumber}) renews on ${this.fmtDate(renewal)}. Premium: ${this.inr(num(policy.premium))}.`,
          );
        }
      }

      // FD/RD maturities within 30 days
      const deposits = await this.prisma.investment.findMany({
        where: {
          type: { in: [InvestmentType.FIXED_DEPOSIT, InvestmentType.RECURRING_DEPOSIT] },
          maturityDate: { gte: now, lte: new Date(now.getTime() + 30 * DAY_MS) },
        },
      });
      for (const dep of deposits) {
        await this.notifyDeduped(
          dep.userId,
          AlertType.FD_MATURITY,
          'Deposit maturing soon',
          `Your ${dep.type === InvestmentType.FIXED_DEPOSIT ? 'FD' : 'RD'} "${dep.name}" matures on ${this.fmtDate(new Date(dep.maturityDate as Date))}. Current value: ${this.inr(num(dep.currentValue))}. Plan reinvestment to avoid idle cash.`,
        );
      }

      // Bank accounts below minimum balance (alerts enabled)
      const accounts = await this.prisma.bankAccount.findMany({ where: { alertsEnabled: true } });
      for (const account of accounts) {
        if (num(account.balance) < num(account.minBalance)) {
          await this.notifyDeduped(
            account.userId,
            AlertType.LOW_BALANCE,
            'Low bank balance',
            `Balance in ${account.bankName} (${this.inr(num(account.balance))}) is below the minimum balance of ${this.inr(num(account.minBalance))}.`,
          );
        }
      }

      // Tasks due within 24 hours, not completed/cancelled
      const dueTasks = await this.prisma.task.findMany({
        where: {
          dueDate: { gte: now, lte: new Date(now.getTime() + DAY_MS) },
          status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] },
        },
      });
      for (const task of dueTasks) {
        await this.notifyDeduped(
          task.userId,
          AlertType.TASK_DUE,
          'Task due soon',
          `Task "${task.title}" is due on ${this.fmtDate(new Date(task.dueDate as Date))}.`,
        );
      }

      // Emergency fund goals under 50% funded
      const emergencyGoals = await this.prisma.goal.findMany({
        where: { type: GoalType.EMERGENCY_FUND, userId: { not: null } },
      });
      for (const goal of emergencyGoals) {
        const target = num(goal.targetAmount);
        if (target > 0 && num(goal.currentAmount) < target * 0.5) {
          await this.notifyDeduped(
            goal.userId as string,
            AlertType.EMERGENCY_FUND_LOW,
            'Emergency fund is low',
            `Your emergency fund "${goal.name}" is at ${this.inr(num(goal.currentAmount))}, below 50% of the ${this.inr(target)} target. Top it up before investing elsewhere.`,
          );
        }
      }

      // Goals due within a year that are under 50% complete
      const nearGoals = await this.prisma.goal.findMany({
        where: { targetDate: { lte: new Date(now.getTime() + 365 * DAY_MS) }, userId: { not: null } },
      });
      for (const goal of nearGoals) {
        const target = num(goal.targetAmount);
        const completionPct = target > 0 ? (num(goal.currentAmount) / target) * 100 : 0;
        if (completionPct < 50) {
          await this.notifyDeduped(
            goal.userId as string,
            AlertType.GOAL_DELAYED,
            'Goal is falling behind',
            `Goal "${goal.name}" is only ${Math.round(completionPct)}% funded with the target date ${this.fmtDate(new Date(goal.targetDate))} less than a year away. Consider increasing contributions.`,
          );
        }
      }
    } catch (err) {
      this.logger.error(`Daily alert checks failed: ${(err as Error)?.message ?? err}`);
    }
  }

  @Cron('0 9 1 * *')
  async monthlyChecks() {
    this.logger.log('Running monthly alert checks');
    const now = new Date();
    try {
      const users = await this.prisma.user.findMany({
        select: { id: true, monthlySalary: true },
      });

      for (const user of users) {
        if (num(user.monthlySalary) > 0) {
          await this.notifyDeduped(
            user.id,
            AlertType.SALARY_CREDITED,
            'Salary credit reminder',
            `Your salary of ${this.inr(num(user.monthlySalary))} should be credited this month. Record it and review your budget for the month.`,
          );
        }
      }

      // Advance-tax instalment months: June, September, December, March
      if ([5, 8, 11, 2].includes(now.getMonth())) {
        for (const user of users) {
          await this.notifyDeduped(
            user.id,
            AlertType.TAX_DUE,
            'Advance tax instalment due',
            'An advance tax instalment is due on the 15th of this month. Review your tax computation and pay to avoid interest under Sections 234B/234C.',
          );
        }
      }
    } catch (err) {
      this.logger.error(`Monthly alert checks failed: ${(err as Error)?.message ?? err}`);
    }
  }
}
