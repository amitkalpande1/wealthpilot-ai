import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    "List loans and credit cards (outstanding, EMI, rates, credit utilization). Use for debt / liability questions.",
  inputSchema: z.object({ scope: scopeSchema }),
  execute: ({ scope }) => apiFetch(`/loans${qs({ scope })}`),
});
