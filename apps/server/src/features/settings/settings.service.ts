import { PROVIDER_IDS, SettingsSchema, type KeySource, type ProviderId, type Settings, type SettingsView } from "@jobpilot/contracts";
import { decrypt, encrypt } from "../../config/encryption.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import type { AiProvider } from "../../integrations/ai/ai-provider.ts";
import { aiProviders } from "../../integrations/ai/registry.ts";
import { publish } from "../../live-updates/live-updates.ts";
import * as repository from "./settings.repository.ts";

const ENVIRONMENT_KEYS: Record<ProviderId, string> = {
  claude: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", custom: "CUSTOM_AI_API_KEY",
};

export async function getSettings(): Promise<Settings> {
  return SettingsSchema.parse((await repository.readSettings()) ?? {});
}

export async function getSettingsView(): Promise<SettingsView> {
  const sources = await Promise.all(PROVIDER_IDS.map(async (id) => [id, await keySource(id)] as const));
  return { settings: await getSettings(), keys: Object.fromEntries(sources) as Record<ProviderId, KeySource> };
}

export async function saveSettings(settings: Settings) {
  await repository.writeSettings(settings);
  publish({ type: "changed", what: "settings" });
}

export async function saveKey(provider: ProviderId, key: string) {
  await repository.writeEncryptedKey(provider, encrypt(key));
  publish({ type: "changed", what: "settings" });
}

export async function removeKey(provider: ProviderId) {
  await repository.deleteKey(provider);
  publish({ type: "changed", what: "settings" });
}

/** Also serves as the connection test: it fails if the key or address is wrong. */
export async function listModels(provider: ProviderId): Promise<string[]> {
  return (await connect(provider, await getSettings())).listModels();
}

export interface SelectedAi { provider: AiProvider; model: string; reuseAnswers: boolean; /** Differs whenever another AI would answer. */ identity: string[] }

export async function getSelectedAi(): Promise<SelectedAi> {
  const settings = await getSettings();
  const provider = await connect(settings.provider, settings);
  const model = settings.models[settings.provider];
  if (!model) throw new UserFacingError(`Choose a ${aiProviders[settings.provider].name} model in Settings first.`, 409);
  const address = settings.provider === "custom" ? settings.customBaseUrl : "";
  return { provider, model, reuseAnswers: settings.reuseAiAnswers, identity: [settings.provider, address, model] };
}

async function connect(id: ProviderId, settings: Settings): Promise<AiProvider> {
  const entry = aiProviders[id];
  const apiKey = await readKey(id);
  if (entry.needsKey && !apiKey) throw new UserFacingError(`Add a ${entry.name} API key in Settings first.`, 409);
  if (id !== "custom") return entry.connect({ apiKey });
  if (!settings.customBaseUrl) throw new UserFacingError("Add the custom provider's address in Settings first.", 409);
  return entry.connect({ apiKey, baseUrl: settings.customBaseUrl });
}

async function readKey(id: ProviderId): Promise<string | undefined> {
  const stored = await repository.readEncryptedKey(id);
  if (!stored) return process.env[ENVIRONMENT_KEYS[id]] || undefined;
  try {
    return decrypt(stored);
  } catch {
    throw new UserFacingError(`The saved ${aiProviders[id].name} key can no longer be read. Enter it again in Settings.`, 409);
  }
}

async function keySource(id: ProviderId): Promise<KeySource> {
  if (await repository.readEncryptedKey(id)) return "dashboard";
  return process.env[ENVIRONMENT_KEYS[id]] ? "environment" : "none";
}
