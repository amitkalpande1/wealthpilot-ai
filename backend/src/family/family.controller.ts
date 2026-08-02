import { Body, Controller, Get, Post } from '@nestjs/common';
import { IsEmail, IsString, MinLength } from 'class-validator';
import { FamilyService } from './family.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';

class CreateFamilyDto {
  @IsString()
  @MinLength(2)
  name: string;
}

class AddMemberDto {
  @IsEmail()
  email: string;
}

@Controller('family')
export class FamilyController {
  constructor(private family: FamilyService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.family.get(user);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFamilyDto) {
    return this.family.create(user, dto.name);
  }

  @Post('members')
  addMember(@CurrentUser() user: AuthUser, @Body() dto: AddMemberDto) {
    return this.family.addMember(user, dto.email);
  }
}
