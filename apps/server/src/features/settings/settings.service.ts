import { PROVIDER_IDS, SettingsSchema, type KeySource, type ProviderId, type Settings, type SettingsView } from "@jobpilot/contracts";
import { decrypt, encrypt } from "../../config/encryption.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import type { AiProvider } from "../../integrations/ai/ai-provider.ts";
import { aiProviders } from "../../integrations/ai/registry.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { recordActivity } from "../activity/activity.service.ts";
import * as repository from "./settings.repository.ts";

/** The shared keys. */
const ENVIRONMENT_KEYS: Record<ProviderId, string> = {
  claude: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", custom: "CUSTOM_AI_API_KEY",
};

export async function getSettings(userId: number): Promise<Settings> {
  return SettingsSchema.parse((await repository.readSettings(userId)) ?? {});
}

export async function getSettingsView(userId: number): Promise<SettingsView> {
  const sources = await Promise.all(PROVIDER_IDS.map(async (id) => [id, await keySource(userId, id)] as const));
  return { settings: await getSettings(userId), keys: Object.fromEntries(sources) as Record<ProviderId, KeySource> };
}

export async function saveSettings(userId: number, settings: Settings) {
  await repository.writeSettings(userId, settings);
  publish({ type: "changed", what: "settings" }, userId);
}

export async function saveKey(userId: number, provider: ProviderId, key: string) {
  await repository.writeEncryptedKey(userId, provider, encrypt(key));
  await recordActivity("own key saved", { by: userId, detail: provider });
  publish({ type: "changed", what: "settings" }, userId);
}

export async function removeKey(userId: number, provider: ProviderId) {
  await repository.deleteKey(userId, provider);
  await recordActivity("own key removed", { by: userId, detail: provider });
  publish({ type: "changed", what: "settings" }, userId);
}

/** Also serves as the connection test: it fails if the key or address is wrong. */
export async function listModels(userId: number, provider: ProviderId): Promise<string[]> {
  return (await connect(userId, provider, await getSettings(userId))).listModels();
}

export interface SelectedAi { provider: AiProvider; model: string; reuseAnswers: boolean; /** Differs whenever another AI would answer. */ identity: string[] }

export async function getSelectedAi(userId: number): Promise<SelectedAi> {
  const settings = await getSettings(userId);
  const provider = await connect(userId, settings.provider, settings);
  const model = settings.models[settings.provider];
  if (!model) throw new UserFacingError(`Choose a ${aiProviders[settings.provider].name} model in Settings first.`, 409);
  const address = settings.provider === "custom" ? settings.customBaseUrl : "";
  return { provider, model, reuseAnswers: settings.reuseAiAnswers, identity: [settings.provider, address, model] };
}

async function connect(userId: number, id: ProviderId, settings: Settings): Promise<AiProvider> {
  const entry = aiProviders[id];
  const apiKey = await readKey(userId, id);
  if (entry.needsKey && !apiKey) throw new UserFacingError(`Add a ${entry.name} API key in Settings first.`, 409);
  if (id !== "custom") return entry.connect({ name: id, apiKey });
  if (!settings.customBaseUrl) throw new UserFacingError("Add the custom provider's address in Settings first.", 409);
  return entry.connect({ name: id, apiKey, baseUrl: settings.customBaseUrl });
}

async function readKey(userId: number, id: ProviderId): Promise<string | undefined> {
  const stored = await repository.readEncryptedKey(userId, id);
  if (!stored) return process.env[ENVIRONMENT_KEYS[id]] || undefined;
  try {
    return decrypt(stored);
  } catch {
    throw new UserFacingError(`The saved ${aiProviders[id].name} key can no longer be read. Enter it again in Settings.`, 409);
  }
}

async function keySource(userId: number, id: ProviderId): Promise<KeySource> {
  if (await repository.readEncryptedKey(userId, id)) return "own";
  return process.env[ENVIRONMENT_KEYS[id]] ? "shared" : "none";
}
