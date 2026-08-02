import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPost } from "../lib/api";

export default defineTool({
  description: "Record an expense entry. Only call after user confirmation.",
  inputSchema: z.object({
    category: z.string().describe("e.g. RENT, GROCERIES, UTILITIES, TRAVEL, EDUCATION, OTHER"),
    amount: z.number(),
    date: z.string().describe("ISO date"),
    description: z.string().optional(),
  }),
  execute: (input) => apiPost("/cashflow/expenses", input),
});
