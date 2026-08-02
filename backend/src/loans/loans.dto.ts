import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { LoanType } from '@prisma/client';

export class CreateLoanDto {
  @IsEnum(LoanType)
  type: LoanType;

  @IsString()
  lender: string;

  @IsNumber()
  @Min(0)
  principal: number;

  @IsNumber()
  @Min(0)
  outstanding: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  emi?: number;

  @IsNumber()
  @Min(0)
  interestRate: number;

  @IsDateString()
  startDate: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  creditLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  billDay?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dueDay?: number;
}

export class UpdateLoanDto extends CreateLoanDto {
  @IsOptional()
  @IsEnum(LoanType)
  declare type: LoanType;

  @IsOptional()
  @IsString()
  declare lender: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  declare principal: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  declare outstanding: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  declare interestRate: number;

  @IsOptional()
  @IsDateString()
  declare startDate: string;
}
