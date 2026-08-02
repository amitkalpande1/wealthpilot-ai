import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    'Get rule-engine advisor recommendations over live data (idle cash, cover gaps, off-track goals, tax gaps, utilization). Use when asked for advice or "what should I do".',
  inputSchema: z.object({ scope: scopeSchema }),
  execute: ({ scope }) => apiFetch(`/advisor/recommendations${qs({ scope })}`),
});
