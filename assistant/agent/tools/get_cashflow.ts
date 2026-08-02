import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    "Get monthly cashflow history (income, expenses, savings, savings rate per month). Use for spending / savings-rate questions.",
  inputSchema: z.object({
    months: z.number().optional().describe("Number of months of history (default 12)"),
    scope: scopeSchema,
  }),
  execute: ({ months, scope }) => apiFetch(`/analytics/cashflow${qs({ months, scope })}`),
});
