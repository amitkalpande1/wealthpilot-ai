-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('INR', 'AED', 'USD');

-- AlterTable
ALTER TABLE "BankAccount" ADD COLUMN     "currency" "Currency" NOT NULL DEFAULT 'INR';

-- AlterTable
ALTER TABLE "IncomeRecord" ADD COLUMN     "currency" "Currency" NOT NULL DEFAULT 'INR';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "salaryCurrency" "Currency" NOT NULL DEFAULT 'INR';

-- CreateTable
CREATE TABLE "FxRate" (
    "code" "Currency" NOT NULL,
    "toInr" DECIMAL(12,4) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FxRate_pkey" PRIMARY KEY ("code")
);
