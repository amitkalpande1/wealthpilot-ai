import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';

import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';

import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { FamilyModule } from './family/family.module';
import { BanksModule } from './banks/banks.module';
import { InvestmentsModule } from './investments/investments.module';
import { GoalsModule } from './goals/goals.module';
import { InsuranceModule } from './insurance/insurance.module';
import { LoansModule } from './loans/loans.module';
import { CashflowModule } from './cashflow/cashflow.module';
import { TaxModule } from './tax/tax.module';
import { TasksModule } from './tasks/tasks.module';
import { NotificationsModule } from './notifications/notifications.module';
import { DocumentsModule } from './documents/documents.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AdvisorModule } from './advisor/advisor.module';
import { ReportsModule } from './reports/reports.module';
import { CommunityModule } from './community/community.module';
import { AdminModule } from './admin/admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
    CommonModule,
    AuthModule,
    UsersModule,
    FamilyModule,
    BanksModule,
    InvestmentsModule,
    GoalsModule,
    InsuranceModule,
    LoansModule,
    CashflowModule,
    TaxModule,
    TasksModule,
    NotificationsModule,
    DocumentsModule,
    DashboardModule,
    AnalyticsModule,
    AdvisorModule,
    ReportsModule,
    CommunityModule,
    AdminModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
