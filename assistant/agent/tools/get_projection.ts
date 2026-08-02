import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    "Project wealth growth: current corpus + SIP compounding at a given annual return %. Call multiple times with different returnPct to compare scenarios (e.g. 8 vs 11).",
  inputSchema: z.object({
    years: z.number().optional().describe("Projection horizon in years (default 20)"),
    returnPct: z.number().optional().describe("Assumed annual return % (default 11)"),
    scope: scopeSchema,
  }),
  execute: ({ years, returnPct, scope }) =>
    apiFetch(`/analytics/projection${qs({ years, returnPct, scope })}`),
});
