-- DropForeignKey
ALTER TABLE "Sip" DROP CONSTRAINT "Sip_investmentId_fkey";

-- AddForeignKey
ALTER TABLE "Sip" ADD CONSTRAINT "Sip_investmentId_fkey" FOREIGN KEY ("investmentId") REFERENCES "Investment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
