import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { InsuranceType, PremiumFrequency } from '@prisma/client';

export class CreateInsuranceDto {
  @IsEnum(InsuranceType)
  type: InsuranceType;

  @IsString()
  provider: string;

  @IsString()
  policyNumber: string;

  @IsNumber()
  @Min(0)
  coverageAmount: number;

  @IsNumber()
  @Min(0)
  premium: number;

  @IsOptional()
  @IsEnum(PremiumFrequency)
  premiumFrequency?: PremiumFrequency;

  @IsDateString()
  startDate: string;

  @IsDateString()
  renewalDate: string;

  @IsOptional()
  @IsString()
  nominee?: string;

  @IsOptional()
  @IsString()
  documentId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  reminderDays?: number;
}

export class UpdateInsuranceDto extends CreateInsuranceDto {
  @IsOptional()
  @IsEnum(InsuranceType)
  declare type: InsuranceType;

  @IsOptional()
  @IsString()
  declare provider: string;

  @IsOptional()
  @IsString()
  declare policyNumber: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  declare coverageAmount: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  declare premium: number;

  @IsOptional()
  @IsDateString()
  declare startDate: string;

  @IsOptional()
  @IsDateString()
  declare renewalDate: string;
}

export class CreateInsuranceClaimDto {
  @IsDateString()
  date: string;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsString()
  status?: string; // FILED | APPROVED | SETTLED | REJECTED

  @IsOptional()
  @IsString()
  description?: string;
}
