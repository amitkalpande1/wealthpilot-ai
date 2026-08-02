import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPost } from "../lib/api";

export default defineTool({
  description:
    "Record a BUY/SELL/DIVIDEND/INTEREST transaction on an investment (BUY/SELL adjust units and value). Only call after user confirmation.",
  inputSchema: z.object({
    investmentId: z.string(),
    type: z.enum(["BUY", "SELL", "DIVIDEND", "INTEREST"]),
    date: z.string().describe("ISO date"),
    amount: z.number(),
    units: z.number().optional(),
    nav: z.number().optional(),
  }),
  execute: ({ investmentId, ...body }) =>
    apiPost(`/investments/${investmentId}/transactions`, body),
});
