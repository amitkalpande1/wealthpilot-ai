import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPatch } from "../lib/api";

export default defineTool({
  description:
    "Update the INR conversion rate for AED or USD (toInr = INR per 1 unit). Only call after user confirmation.",
  inputSchema: z.object({
    code: z.enum(["AED", "USD"]),
    toInr: z.number(),
  }),
  execute: ({ code, toInr }) => apiPatch(`/fx/${code}`, { toInr }),
});
