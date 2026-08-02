import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    "List insurance policies (type, provider, coverage, premium, renewal date, nominee). Use for insurance coverage or renewal questions.",
  inputSchema: z.object({ scope: scopeSchema }),
  execute: ({ scope }) => apiFetch(`/insurance${qs({ scope })}`),
});
