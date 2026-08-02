import { Controller, Get, Post, Query } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { SnapshotService } from './snapshot.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';

@Controller('analytics')
export class AnalyticsController {
  constructor(
    private analytics: AnalyticsService,
    private snapshots: SnapshotService,
  ) {}

  @Post('snapshot')
  snapshotNow(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.snapshots.snapshotNow(user, scope);
  }

  @Get('net-worth-history')
  netWorthHistory(
    @CurrentUser() user: AuthUser,
    @Query('scope') scope?: string,
    @Query('months') months?: string,
  ) {
    return this.analytics.netWorthHistory(user, scope, this.int(months, 24));
  }

  @Get('cashflow')
  cashflow(
    @CurrentUser() user: AuthUser,
    @Query('scope') scope?: string,
    @Query('months') months?: string,
  ) {
    return this.analytics.cashflow(user, scope, this.int(months, 12));
  }

  @Get('allocation')
  allocation(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.analytics.allocation(user, scope);
  }

  @Get('projection')
  projection(
    @CurrentUser() user: AuthUser,
    @Query('scope') scope?: string,
    @Query('years') years?: string,
    @Query('returnPct') returnPct?: string,
  ) {
    return this.analytics.projection(user, scope, this.int(years, 20), this.int(returnPct, 11));
  }

  @Get('tax-trend')
  taxTrend(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.analytics.taxTrend(user, scope);
  }

  private int(value: string | undefined, fallback: number): number {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
  }
}
