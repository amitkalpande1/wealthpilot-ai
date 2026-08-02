import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch, qs, scopeSchema } from "../lib/api";

export default defineTool({
  description: "List SIPs (systematic investment plans) with amounts, frequency and next dates.",
  inputSchema: z.object({ scope: scopeSchema }),
  execute: ({ scope }) => apiFetch(`/sips${qs({ scope })}`),
});
