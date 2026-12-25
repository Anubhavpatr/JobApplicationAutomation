import type { ProviderId } from "@jobpilot/contracts";

export const PROVIDER_NAMES: Record<ProviderId, string> = { claude: "Claude", gemini: "Gemini", groq: "Groq", custom: "Custom (OpenAI-compatible)" };
