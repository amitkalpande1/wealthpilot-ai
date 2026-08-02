import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { AdvisorService } from './advisor.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';

@Controller('advisor')
export class AdvisorController {
  constructor(private advisor: AdvisorService) {}

  @Get('recommendations')
  recommendations(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.advisor.recommendations(user, scope);
  }

  @Post('recommendations/:id/task')
  createTask(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('scope') scope?: string,
  ) {
    return this.advisor.createTask(user, id, scope);
  }

  @Get('monthly-insights')
  monthlyInsights(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.advisor.monthlyInsights(user, scope);
  }
}
