import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { AdminService } from './admin.service';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { AdminUpdateUserDto, UpdateFeatureFlagDto } from './admin.dto';

@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private admin: AdminService) {}

  @Get('users')
  listUsers() {
    return this.admin.listUsers();
  }

  @Patch('users/:id')
  updateUser(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AdminUpdateUserDto) {
    return this.admin.updateUser(user, id, dto);
  }

  @Delete('users/:id')
  deleteUser(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.deleteUser(user, id);
  }

  @Get('audit-logs')
  auditLogs(@Query('limit') limit?: string) {
    return this.admin.auditLogs(limit);
  }

  @Get('feature-flags')
  featureFlags() {
    return this.admin.featureFlags();
  }

  @Patch('feature-flags/:key')
  updateFeatureFlag(@CurrentUser() user: AuthUser, @Param('key') key: string, @Body() dto: UpdateFeatureFlagDto) {
    return this.admin.updateFeatureFlag(user, key, dto);
  }

  @Post('backup')
  async backup(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="backup-${date}.json"`);
    res.setHeader('Content-Type', 'application/json');
    return this.admin.backup(user);
  }

  @Get('stats')
  stats() {
    return this.admin.stats();
  }
}
