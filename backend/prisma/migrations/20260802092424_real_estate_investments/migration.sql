-- AlterEnum
ALTER TYPE "InvestmentType" ADD VALUE 'REAL_ESTATE';

-- AlterTable
ALTER TABLE "Investment" ADD COLUMN     "areaSqft" DECIMAL(12,4),
ADD COLUMN     "rentalYieldPct" DECIMAL(5,2);
