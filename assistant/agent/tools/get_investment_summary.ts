import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description:
    "Get portfolio summary: total invested/current, return %, XIRR, allocation vs target, top and under performers. Use for portfolio-level questions.",
  inputSchema: z.object({ scope: scopeSchema }),
  execute: ({ scope }) => apiFetch(`/investments/summary${qs({ scope })}`),
});
