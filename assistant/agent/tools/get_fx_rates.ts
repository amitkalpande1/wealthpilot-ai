import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiFetch } from "../lib/api";

export default defineTool({
  description:
    "Get the user-set FX conversion rates (INR per 1 AED / 1 USD). Use before converting or discussing AED/USD amounts.",
  inputSchema: z.object({}),
  execute: () => apiFetch("/fx"),
});
