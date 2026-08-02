import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPost } from "../lib/api";

export default defineTool({
  description: "Create a financial goal. Only call after user confirmation.",
  inputSchema: z.object({
    type: z
      .string()
      .describe("e.g. RETIREMENT, EDUCATION, HOUSE, CAR, VACATION, EMERGENCY, OTHER"),
    name: z.string(),
    targetAmount: z.number(),
    currentAmount: z.number().optional(),
    monthlyContribution: z.number().optional(),
    expectedReturnPct: z.number().optional(),
    targetDate: z.string().describe("ISO date"),
  }),
  execute: (input) => apiPost("/goals", input),
});
