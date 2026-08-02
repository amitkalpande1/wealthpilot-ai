import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { Currency } from '@prisma/client';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlySalary?: number;

  @IsOptional()
  @IsEnum(Currency)
  salaryCurrency?: Currency;

  @IsOptional()
  @IsNumber()
  @Min(0)
  annualBonus?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  incrementMonth?: number;

  @IsOptional()
  @IsInt()
  @Min(40)
  @Max(80)
  retirementAge?: number;

  @IsOptional()
  @IsInt()
  @Min(18)
  @Max(100)
  currentAge?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlyExpenses?: number;

  @IsOptional()
  @IsEnum(['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'])
  riskProfile?: 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH';

  @IsOptional()
  @IsNumber()
  @Min(0)
  emergencyFundTarget?: number;
}
