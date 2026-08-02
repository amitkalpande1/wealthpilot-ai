import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs } from "../lib/api";

export default defineTool({
  description:
    "Get tax-saving suggestions (80C/80D gaps, NPS, regime switch, advance tax) with rupee impact for a financial year.",
  inputSchema: z.object({
    fy: z.string().optional().describe("Financial year like '2025-26'. Defaults to current FY."),
  }),
  execute: ({ fy }) => apiFetch(`/tax/suggestions${qs({ fy })}`),
});
