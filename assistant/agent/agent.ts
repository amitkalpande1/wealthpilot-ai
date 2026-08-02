import { createAnthropic } from "@ai-sdk/anthropic";
import { defineAgent } from "eve";

// Direct Anthropic provider (no Vercel AI Gateway). The SDK reads
// ANTHROPIC_API_KEY from the environment lazily, at request time —
// `eve dev` loads it from assistant/.env.local.
const anthropic = createAnthropic();

export default defineAgent({
  model: anthropic("claude-opus-5"),
});
