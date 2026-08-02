import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPost } from "../lib/api";

export default defineTool({
  description:
    "Create an insurance policy record (e.g. from an uploaded premium receipt). Only call after user confirmation.",
  inputSchema: z.object({
    type: z.string().describe("e.g. LIFE, HEALTH, TERM, MOTOR, TRAVEL"),
    provider: z.string(),
    policyNumber: z.string(),
    coverageAmount: z.number(),
    premium: z.number(),
    premiumFrequency: z.string().describe("e.g. MONTHLY, QUARTERLY, ANNUAL"),
    startDate: z.string().describe("ISO date"),
    renewalDate: z.string().describe("ISO date"),
    nominee: z.string().optional(),
    reminderDays: z.number().optional(),
  }),
  execute: (input) => apiPost("/insurance", input),
});
