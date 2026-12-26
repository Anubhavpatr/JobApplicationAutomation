import type { ModelEntry } from "@jobpilot/contracts";

const model = (provider: ModelEntry["provider"], name: string, inputPrice: number, cachedPrice: number, outputPrice: number): ModelEntry =>
  ({ provider, model: name, inputPrice, cachedPrice, outputPrice });

/**
 * The first order and prices, until the admin changes them. The most capable comes first.
 * Checked on 26 December 2026 against the providers' own price pages. Where a price is about to rise, the higher one is used.
 */
export const STARTING_MODELS: ModelEntry[] = [
  model("claude", "claude-opus-5-6", 4, 0.2, 20),
  model("gemini", "gemini-4-carbon", 4, 0.2, 20),
  model("claude", "claude-sonnet-5-6", 2, 0.1, 10),
  model("gemini", "gemini-4-neon", 3, 0.15, 15),
  model("gemini", "gemini-4-hydrogen", 1.5, 0.075, 7.5),
  model("groq", "openai/gpt-oss-120b", 0.33, 0.17, 0.71),
  model("claude", "claude-haiku-5-5", 0.1, 0.01, 0.5),
  model("gemini", "gemini-3.5-flash-lite", 0.3, 0.03, 2.5),
  model("groq", "openai/gpt-oss-20b", 0.17, 0.09, 0.36),
];
