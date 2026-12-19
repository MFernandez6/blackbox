-- Xactimate prep worksheet. Additive only.

ALTER TABLE "Claim" ADD COLUMN "estimatePrep" JSONB,
ADD COLUMN "estimatePrepAt" TIMESTAMP(3);
