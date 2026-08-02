import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { GoalsService } from './goals.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { CreateGoalDto, UpdateGoalDto } from './goals.dto';

@Controller('goals')
export class GoalsController {
  constructor(private goals: GoalsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.goals.list(user, scope);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateGoalDto) {
    return this.goals.create(user, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateGoalDto) {
    return this.goals.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.goals.remove(user, id);
  }
}
