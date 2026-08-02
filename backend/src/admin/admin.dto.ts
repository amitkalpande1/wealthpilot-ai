import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

export class AdminUpdateUserDto {
  @IsOptional()
  @IsIn(['ADMIN', 'MEMBER'])
  role?: 'ADMIN' | 'MEMBER';

  @IsOptional()
  @IsString()
  familyId?: string | null;
}

export class UpdateFeatureFlagDto {
  @IsBoolean()
  enabled: boolean;
}
