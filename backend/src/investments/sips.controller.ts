import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { SipsService } from './sips.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { CreateSipDto, UpdateSipDto } from './investments.dto';

@Controller('sips')
export class SipsController {
  constructor(private sips: SipsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.sips.list(user, scope);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.sips.summary(user, scope);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateSipDto) {
    return this.sips.create(user, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateSipDto) {
    return this.sips.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.sips.remove(user, id);
  }
}
