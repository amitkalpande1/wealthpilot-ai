import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs } from "../lib/api";

export default defineTool({
  description:
    "Compute tax for a financial year under old vs new regime with recommendation and savings. Use for 'how much tax' / regime questions.",
  inputSchema: z.object({
    fy: z.string().optional().describe("Financial year like '2025-26'. Defaults to current FY."),
  }),
  execute: ({ fy }) => apiFetch(`/tax/computation${qs({ fy })}`),
});
