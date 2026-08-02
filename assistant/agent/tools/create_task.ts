import { defineTool } from "eve/tools";
import { z } from "zod";
import { apiPost } from "../lib/api";

export default defineTool({
  description:
    'Create a to-do task (e.g. "review term cover", "pay advance tax"). Only call after user confirmation.',
  inputSchema: z.object({
    title: z.string(),
    description: z.string().optional(),
    category: z.string().optional(),
    priority: z.string().optional().describe("e.g. LOW, MEDIUM, HIGH"),
    dueDate: z.string().optional().describe("ISO date"),
  }),
  execute: (input) => apiPost("/tasks", input),
});
