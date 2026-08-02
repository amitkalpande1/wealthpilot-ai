import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    "List bank accounts with balances (native currency + INR), interest rates, salary/primary flags, min-balance status. Use for cash / idle money / account questions.",
  inputSchema: z.object({ scope: scopeSchema }),
  execute: ({ scope }) => apiFetch(`/banks${qs({ scope })}`),
});
