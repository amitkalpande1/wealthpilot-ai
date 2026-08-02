import { Controller, Get } from '@nestjs/common';
import { CommunityService } from './community.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';

@Controller('community')
export class CommunityController {
  constructor(private community: CommunityService) {}

  @Get('leaderboard')
  leaderboard(@CurrentUser() user: AuthUser) {
    return this.community.leaderboard(user);
  }

  @Get('benchmarks')
  benchmarks(@CurrentUser() user: AuthUser) {
    return this.community.benchmarks(user);
  }

  @Get('challenges')
  challenges(@CurrentUser() user: AuthUser) {
    return this.community.challenges(user);
  }
}
