import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPost } from "../lib/api";

export default defineTool({
  description:
    "Create a new investment record. Only call after the user has confirmed the proposed record in the conversation.",
  inputSchema: z.object({
    type: z
      .string()
      .describe("Investment type, e.g. MUTUAL_FUND, STOCK, GOLD, FD, EPF, NPS, PPF, REAL_ESTATE"),
    name: z.string(),
    currency: z.enum(["INR", "AED", "USD"]).optional(),
    fundHouse: z.string().optional(),
    category: z.string().optional(),
    investedAmount: z.number(),
    currentValue: z.number(),
    units: z.number().optional(),
    avgBuyPrice: z.number().optional(),
    currentNav: z.number().optional(),
    risk: z.string().optional(),
    interestRate: z.number().optional(),
    areaSqft: z.number().optional().describe("For REAL_ESTATE"),
    rentalYieldPct: z.number().optional().describe("For REAL_ESTATE"),
    startDate: z.string().optional().describe("ISO date"),
    maturityDate: z.string().optional().describe("ISO date"),
    notes: z.string().optional(),
  }),
  execute: (input) => apiPost("/investments", input),
});
