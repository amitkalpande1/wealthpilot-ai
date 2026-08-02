import { IsBoolean, IsDateString, IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { GoalType } from '@prisma/client';

export class CreateGoalDto {
  @IsOptional()
  @IsEnum(GoalType)
  type?: GoalType;

  @IsString()
  name: string;

  @IsNumber()
  @Min(0)
  targetAmount: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  currentAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlyContribution?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  expectedReturnPct?: number;

  @IsDateString()
  targetDate: string;

  /** When true the goal is attached to the caller's family instead of only the caller. */
  @IsOptional()
  @IsBoolean()
  isFamilyGoal?: boolean;
}

export class UpdateGoalDto extends CreateGoalDto {
  @IsOptional()
  @IsString()
  declare name: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  declare targetAmount: number;

  @IsOptional()
  @IsDateString()
  declare targetDate: string;
}
