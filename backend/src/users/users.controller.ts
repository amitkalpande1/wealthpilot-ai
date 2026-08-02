import { Body, Controller, Get, Patch } from '@nestjs/common';
import { UsersService } from './users.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { UpdateProfileDto } from './users.dto';

@Controller('users')
export class UsersController {
  constructor(private users: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.users.me(user.id);
  }

  @Patch('me')
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(user.id, dto);
  }

  @Get('me/settings')
  settings(@CurrentUser() user: AuthUser) {
    return this.users.getSettings(user.id);
  }

  @Patch('me/settings')
  updateSettings(@CurrentUser() user: AuthUser, @Body() patch: Record<string, unknown>) {
    return this.users.updateSettings(user.id, patch);
  }
}
