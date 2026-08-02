import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    "List investments with computed returns (absoluteReturn, xirr, allocationPct). Optionally filter by type (e.g. MUTUAL_FUND, STOCK, GOLD, FD, EPF, NPS, PPF, REAL_ESTATE). Use when the user asks about specific holdings or fund performance.",
  inputSchema: z.object({
    type: z
      .string()
      .optional()
      .describe("Investment type filter, e.g. MUTUAL_FUND, STOCK, FD, REAL_ESTATE"),
    scope: scopeSchema,
  }),
  execute: ({ type, scope }) => apiFetch(`/investments${qs({ type, scope })}`),
});
