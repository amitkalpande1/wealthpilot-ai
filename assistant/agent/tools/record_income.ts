import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPost } from "../lib/api";

export default defineTool({
  description:
    "Record an income entry (salary, bonus, rental, interest…). Only call after user confirmation.",
  inputSchema: z.object({
    type: z.string().optional().describe("e.g. SALARY, BONUS, RENTAL, INTEREST, OTHER"),
    amount: z.number(),
    currency: z.enum(["INR", "AED", "USD"]).optional(),
    date: z.string().describe("ISO date"),
    description: z.string().optional(),
  }),
  execute: (input) => apiPost("/cashflow/income", input),
});
