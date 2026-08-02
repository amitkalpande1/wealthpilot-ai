import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ReportsService } from './reports.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';

@Controller('reports')
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Get(':type')
  generate(
    @CurrentUser() user: AuthUser,
    @Param('type') type: string,
    @Res() res: Response,
    @Query('scope') scope?: string,
    @Query('fy') fy?: string,
  ) {
    return this.reports.generate(user, type, scope, fy, res);
  }
}
