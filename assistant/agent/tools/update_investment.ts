import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPatch } from "../lib/api";

export default defineTool({
  description:
    "Update fields of an existing investment by id (e.g. currentValue, currentNav, notes). Only call after user confirmation.",
  inputSchema: z.object({
    id: z.string(),
    type: z.string().optional(),
    name: z.string().optional(),
    currency: z.enum(["INR", "AED", "USD"]).optional(),
    fundHouse: z.string().optional(),
    category: z.string().optional(),
    investedAmount: z.number().optional(),
    currentValue: z.number().optional(),
    units: z.number().optional(),
    avgBuyPrice: z.number().optional(),
    currentNav: z.number().optional(),
    risk: z.string().optional(),
    interestRate: z.number().optional(),
    areaSqft: z.number().optional(),
    rentalYieldPct: z.number().optional(),
    startDate: z.string().optional(),
    maturityDate: z.string().optional(),
    notes: z.string().optional(),
  }),
  execute: ({ id, ...body }) => apiPatch(`/investments/${id}`, body),
});
