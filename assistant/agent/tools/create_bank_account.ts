import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPost } from "../lib/api";

export default defineTool({
  description: "Create a bank account record. Only call after user confirmation.",
  inputSchema: z.object({
    bankName: z.string(),
    accountType: z.string().describe("e.g. SAVINGS, CURRENT, FD, NRE, NRO"),
    currency: z.enum(["INR", "AED", "USD"]).optional(),
    balance: z.number(),
    interestRate: z.number().optional(),
    isSalaryAccount: z.boolean().optional(),
    isPrimary: z.boolean().optional(),
    nominee: z.string().optional(),
    minBalance: z.number().optional(),
  }),
  execute: (input) => apiPost("/banks", input),
});
