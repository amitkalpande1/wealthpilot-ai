import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPost, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    "Compute and store today's net-worth snapshot for trend history. Only call after user confirmation.",
  inputSchema: z.object({ scope: scopeSchema }),
  execute: ({ scope }) => apiPost(`/analytics/snapshot${qs({ scope })}`, {}),
});
