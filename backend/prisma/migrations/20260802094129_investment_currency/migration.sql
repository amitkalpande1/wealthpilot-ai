-- AlterTable
ALTER TABLE "Investment" ADD COLUMN     "currency" "Currency" NOT NULL DEFAULT 'INR';

-- AlterTable
ALTER TABLE "Sip" ADD COLUMN     "currency" "Currency" NOT NULL DEFAULT 'INR';
