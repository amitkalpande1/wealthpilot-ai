import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    "List financial goals with completionPct, requiredMonthlySip, projected completion and onTrack status. Use for goal progress questions.",
  inputSchema: z.object({ scope: scopeSchema }),
  execute: ({ scope }) => apiFetch(`/goals${qs({ scope })}`),
});
