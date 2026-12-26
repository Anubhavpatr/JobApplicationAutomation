import { startFakeAi } from "./fake-ai.ts";

/** An imitated Claude, Gemini and Groq, so that switching between them can be tested without contacting anyone. */
export const claude = await startFakeAi();
export const gemini = await startFakeAi();
export const groq = await startFakeAi();
const urls: Record<string, string> = { claude: claude.url, gemini: gemini.url, groq: groq.url };

/** Takes the place of the real list of providers, which then lead to the imitated ones. */
export async function pointToFakes(original: () => Promise<typeof import("../../src/integrations/ai/registry.ts")>) {
  const { aiProviders } = await original();
  const { claude: connectClaude } = await import("../../src/integrations/ai/claude/claude.ts");
  const { openAiCompatible } = await import("../../src/integrations/ai/openai-compatible/openai-compatible.ts");
  return {
    aiProviders: Object.fromEntries(Object.entries(aiProviders).map(([id, entry]) => [id, id in urls
      ? { ...entry, connect: (connection: object) => (id === "claude" ? connectClaude : openAiCompatible)({ name: id, ...connection, baseUrl: urls[id] }) }
      : entry])),
  };
}
export const all = [claude, gemini, groq];
export const stopAll = () => Promise.all(all.map((provider) => provider.stop()));
