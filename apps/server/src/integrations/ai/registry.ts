import type { ProviderId } from "@jobpilot/contracts";
import type { AiConnection, AiProvider } from "./ai-provider.ts";
import { claude } from "./claude/claude.ts";
import { openAiCompatible } from "./openai-compatible/openai-compatible.ts";

interface ProviderEntry { name: string; needsKey: boolean; connect(connection: AiConnection): AiProvider }

export const aiProviders: Record<ProviderId, ProviderEntry> = {
  claude: { name: "Claude", needsKey: true, connect: claude },
  gemini: {
    name: "Gemini", needsKey: true,
    connect: (c) => openAiCompatible({ apiKey: c.apiKey, baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" }),
  },
  groq: {
    name: "Groq", needsKey: true,
    connect: (c) => openAiCompatible({ apiKey: c.apiKey, baseUrl: "https://api.groq.com/openai/v1" }),
  },
  custom: { name: "Custom", needsKey: false, connect: openAiCompatible },
};
