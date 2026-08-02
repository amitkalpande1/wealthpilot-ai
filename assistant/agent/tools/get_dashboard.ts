import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    'Get the full dashboard snapshot: net worth, cash, assets/liabilities breakdown, insurance cover, monthly income/expenses/savings, health score, FIRE & retirement progress, goals, alerts. Use for any overview question ("how am I doing?").',
  inputSchema: z.object({ scope: scopeSchema }),
  execute: ({ scope }) => apiFetch(`/dashboard${qs({ scope })}`),
});
