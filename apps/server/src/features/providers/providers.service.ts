import { PROVIDER_IDS, SHARED_PROVIDER_IDS, type AdminProviders, type KeySource, type ModelEntry, type ProviderChoice, type ProviderId, type ProvidersView, type Settings, type SharedProviderId } from "@jobpilot/contracts";
import { decrypt, encrypt } from "../../config/encryption.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { AiError, type AiProvider } from "../../integrations/ai/ai-provider.ts";
import { aiProviders } from "../../integrations/ai/registry.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { log } from "../../tracing/logger.ts";
import { recordActivity } from "../activity/activity.service.ts";
import { hasAllowance } from "../plans/allowance.service.ts";
import { getSettings, saveSettings } from "../settings/settings.service.ts";
import { getSystemSettings } from "../settings/system-settings.service.ts";
import { checkAddress, fetchAnywhere, fetchOutside } from "./custom-address.ts";
import { checkSoon } from "./provider-health.ts";
import * as repository from "./providers.repository.ts";
import { afterFailure, inOrder, isResting, withSpareModels, type Candidate } from "./providers.rules.ts";

const ENVIRONMENT_KEYS: Record<SharedProviderId, string> = { claude: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY" };
const environmentKey = (provider: SharedProviderId) => process.env[ENVIRONMENT_KEYS[provider]] || undefined;

/** The admin's key, or else the one in `.env`. It never leaves the backend. */
async function sharedKeys(): Promise<Map<ProviderId, () => string>> {
  const saved = await repository.readSharedKeys();
  return new Map(SHARED_PROVIDER_IDS.flatMap((id): [ProviderId, () => string][] => {
    const [encrypted, plain] = [saved.get(id), environmentKey(id)];
    return encrypted ? [[id, () => open(encrypted, id)]] : plain ? [[id, () => plain]] : [];
  }));
}

function open(encrypted: string, provider: ProviderId): string {
  try {
    return decrypt(encrypted);
  } catch {
    throw new AiError(`The saved ${aiProviders[provider].name} key can no longer be read. Enter it again.`, "key");
  }
}

export interface Ways {
  /** Every way that is open to the user, the best first. */
  all: Candidate[];
  /** Whether more would be open with a plan. */
  unpaid: boolean;
  /** The same without those that failed a moment ago. */
  available: Candidate[];
  /** Those of `available`, with cheaper models between them for when little allowance is left. */
  withSpare: Candidate[];
  connect(candidate: Candidate): Promise<AiProvider>;
  priceOf(candidate: Candidate): ModelEntry | undefined;
  /** Differs whenever another AI would answer. */
  identityOf(candidate: Candidate): string[];
  fail(candidate: Candidate, error: AiError): Promise<void>;
}

/** Settings first, and the keys after them: whoever sees a new custom address then also sees that the key of the old one is gone. */
async function readOwn(userId: number) {
  const settings = await getSettings(userId);
  return { settings, own: await repository.readOwnKeys(userId) };
}

/** The providers for which the user has a key of their own. */
export async function getOwnProviders(userId: number): Promise<ProviderId[]> {
  const { settings, own } = await readOwn(userId);
  return ownProviders(settings, own);
}

/** How this user's AI requests can be sent right now. `choice` replaces the choice in their settings for one request. */
export async function getWays(userId: number, choice?: ProviderChoice): Promise<Ways> {
  const [{ settings, own }, shared, models, statuses, mayUseShared] = await Promise.all([readOwn(userId), sharedKeys(), repository.readModels(), repository.readStatuses(userId), hasAllowance(userId)]);
  const statusOf = ({ provider, ownKey }: Pick<Candidate, "provider" | "ownKey">) => statuses.find((status) => status.provider === provider && (status.userId !== null) === ownKey);
  const known = { settings: withChoice(settings, choice), sharedKeys: mayUseShared ? [...shared.keys()] : [], models };
  const all = inOrder({ ...known, ownKeys: ownProviders(settings, own) });
  const isReady = (candidate: Candidate) => !isResting(statusOf(candidate));
  return {
    all, unpaid: !mayUseShared && shared.size > 0, available: all.filter(isReady), withSpare: withSpareModels(all, known).filter(isReady),
    connect: ({ provider, ownKey }) => connectWith(provider, () => (ownKey ? own.has(provider) ? open(own.get(provider)!, provider) : undefined : shared.get(provider)!()), settings.customBaseUrl),
    priceOf: ({ provider, model }) => models.find((entry) => entry.provider === provider && entry.model === model),
    identityOf: ({ provider, model }) => [provider, provider === "custom" ? settings.customBaseUrl : "", model],
    async fail(candidate, error) {
      if (error.kind === "request") return; // says nothing about the provider's condition
      log.warn("An AI provider failed", { provider: candidate.provider, reason: error.kind, account: userId });
      const owner = candidate.ownKey ? userId : null;
      await repository.writeStatus(candidate.provider, owner, afterFailure(statusOf(candidate), error.kind), error.message);
      publish({ type: "changed", what: "providers" }, owner);
      checkSoon();
    },
  };
}

const withChoice = (settings: Settings, choice?: ProviderChoice): Settings =>
  (choice ? { ...settings, provider: choice.provider, models: choice.model && choice.provider !== "automatic" ? { ...settings.models, [choice.provider]: choice.model } : settings.models } : settings);

/** A custom provider needs an address, but not always a key. */
const ownProviders = (settings: Settings, keys: Map<ProviderId, string>) => PROVIDER_IDS.filter((id) => (id === "custom" ? settings.customBaseUrl !== "" : keys.has(id)));

async function connectWith(provider: ProviderId, readKey: () => string | undefined, customBaseUrl: string): Promise<AiProvider> {
  const apiKey = readKey();
  if (provider !== "custom") return aiProviders[provider].connect({ name: provider, apiKey });
  const { allowLocalAddresses } = await getSystemSettings();
  if (!allowLocalAddresses) checkAddress(customBaseUrl);
  return aiProviders.custom.connect({ name: provider, apiKey, baseUrl: customBaseUrl, fetch: allowLocalAddresses ? fetchAnywhere : fetchOutside });
}

export async function keySources(userId: number): Promise<Record<ProviderId, KeySource>> {
  const [own, shared] = await Promise.all([repository.readOwnKeys(userId), sharedKeys()]);
  return Object.fromEntries(PROVIDER_IDS.map((id) => [id, own.has(id) ? "own" : shared.has(id) ? "shared" : "none"])) as Record<ProviderId, KeySource>;
}

/** For choosing a model for one request in plain words. */
export async function getUsableModels(userId: number) {
  const [{ all }, models] = await Promise.all([getWays(userId), repository.readModels()]);
  return { candidates: all, models };
}

/** Explains at once that no request can be sent, instead of failing later. */
export async function requireAi(userId: number) {
  const { all, unpaid } = await getWays(userId);
  if (!all.length) throw noWay(unpaid);
}

/** Work that is already in the queue waits with this message, and continues after payment. */
export const noWay = (unpaid: boolean) => new UserFacingError(unpaid ? "Your AI allowance is used up or has ended. Choose a plan to continue." : "No AI provider is available to you. Check the choice of providers in Settings, or ask your admin.", 409);

/** The models a provider offers. Also serves as the connection test of an own key: it fails if the key or address is wrong. */
export async function listModels(userId: number, provider: ProviderId): Promise<string[]> {
  const [{ settings, own }, shared] = await Promise.all([readOwn(userId), sharedKeys()]);
  if (provider === "custom" && !settings.customBaseUrl) throw new UserFacingError("Enter the custom provider's address first.", 409);
  if (!ownProviders(settings, own).includes(provider)) {
    if (!shared.has(provider)) throw new UserFacingError(`No key is saved for ${aiProviders[provider].name}.`, 409);
    return (await repository.readModels()).filter((entry) => entry.provider === provider).map(({ model }) => model);
  }
  return (await connectWith(provider, () => (own.has(provider) ? open(own.get(provider)!, provider) : undefined), settings.customBaseUrl)).listModels();
}

export async function getProvidersView(userId: number): Promise<ProvidersView> {
  const [{ settings, own }, shared, models, statuses, ways] = await Promise.all([readOwn(userId), sharedKeys(), repository.readModels(), repository.readStatuses(userId), getWays(userId)]);
  const mine = ownProviders(settings, own);
  const [next] = ways.available;
  const model = settings.provider === "automatic" ? undefined : settings.models[settings.provider];
  return {
    choice: { provider: settings.provider, ...(model ? { model } : {}) },
    now: next ? { ...next, switched: next !== ways.all[0] } : null,
    providers: PROVIDER_IDS.map((id) => {
      const ownKey = mine.includes(id);
      const status = statuses.find((item) => item.provider === id && (item.userId !== null) === ownKey);
      const listed = models.filter(({ provider }) => provider === id).map((entry) => entry.model);
      return {
        id, ownKey, off: settings.providersOff.includes(id), ...conditionOf(ownKey || shared.has(id), status),
        models: [...new Set([...listed, ...(ownKey ? [settings.models[id] ?? "", ...(status?.offered ?? [])] : [])])].filter(Boolean),
      };
    }),
  };
}

function conditionOf(hasKey: boolean, status: repository.StoredStatus | undefined): Pick<ProvidersView["providers"][number], "state" | "reason" | "checkedAt"> {
  if (!hasKey) return { state: "no key", reason: null, checkedAt: null };
  if (!status) return { state: "working", reason: null, checkedAt: null };
  const over = status.state === "limited" && !isResting(status);
  return { state: over ? "working" : status.state, reason: over ? null : status.reason, checkedAt: status.checkedAt.toISOString() };
}

/** The quick switch. Changes only the choice, and leaves the other settings alone. */
export async function chooseProvider(userId: number, choice: ProviderChoice) {
  const [settings, view] = await Promise.all([getSettings(userId), getProvidersView(userId)]);
  if (choice.provider !== "automatic") {
    const provider = view.providers.find(({ id }) => id === choice.provider)!;
    const { name } = aiProviders[choice.provider];
    if (provider.off) throw new UserFacingError(`${name} is switched off in your settings.`, 409);
    if (provider.state === "no key") throw new UserFacingError(`No key is available for ${name}.`, 409);
    if (choice.model && !provider.ownKey && !provider.models.includes(choice.model)) throw new UserFacingError("This model is not offered here. Choose another one.");
  }
  await saveSettings(userId, withChoice(settings, choice));
}

export async function saveOwnKey(userId: number, provider: ProviderId, key: string) {
  if (provider === "custom" && !(await getSettings(userId)).customBaseUrl) throw new UserFacingError("Enter and save the custom provider's address first. The key is kept only for that address.", 409);
  await repository.writeOwnKey(userId, provider, encrypt(key));
  await changedOwnKey(userId, provider, "own key saved");
}
/** Changing the address of the custom provider asks for no password, so its saved key is removed and never sent to another address. */
export async function changeSettings(userId: number, settings: Settings) {
  const moved = await inTransaction(async () => {
    const { customBaseUrl } = await getSettings(userId);
    await saveSettings(userId, settings);
    if (settings.customBaseUrl === customBaseUrl) return false;
    if (await repository.deleteOwnKey(userId, "custom")) await recordActivity("own key removed", { by: userId, detail: "custom" });
    await repository.deleteStatus("custom", userId); // what failed at the earlier address says nothing about the new one
    return true;
  });
  if (moved) checkSoon({ provider: "custom", userId });
}
export async function removeOwnKey(userId: number, provider: ProviderId) {
  await repository.deleteOwnKey(userId, provider);
  await changedOwnKey(userId, provider, "own key removed");
}
async function changedOwnKey(userId: number, provider: ProviderId, kind: "own key saved" | "own key removed") {
  await repository.deleteStatus(provider, userId);
  await recordActivity(kind, { by: userId, detail: provider });
  for (const what of ["settings", "providers"] as const) publish({ type: "changed", what }, userId);
  checkSoon({ provider, userId });
}

export async function getAdminView(): Promise<AdminProviders> {
  const [saved, shared, statuses, models] = await Promise.all([repository.readSharedKeys(), sharedKeys(), repository.readStatuses(null), repository.readModels()]);
  return {
    models,
    providers: SHARED_PROVIDER_IDS.map((id) => {
      const status = statuses.find(({ provider }) => provider === id);
      return { id, key: saved.has(id) ? "saved" : shared.has(id) ? ".env" : "none", ...conditionOf(shared.has(id), status), offered: status?.offered ?? [] };
    }),
  };
}
export async function saveSharedKey(by: number, provider: SharedProviderId, key: string) {
  await repository.writeSharedKey(provider, encrypt(key));
  await changedSharedKey(by, provider, "shared key saved");
}
export async function removeSharedKey(by: number, provider: SharedProviderId) {
  await repository.deleteSharedKey(provider);
  await changedSharedKey(by, provider, "shared key removed");
}
async function changedSharedKey(by: number, provider: SharedProviderId, kind: "shared key saved" | "shared key removed") {
  await repository.deleteStatus(provider, null);
  await recordActivity(kind, { by, detail: provider });
  publish({ type: "changed", what: "providers" }, null);
  checkSoon({ provider, userId: null });
}
export async function saveModels(by: number, models: ModelEntry[]) {
  await repository.writeModels(models);
  await recordActivity("models changed", { by });
  publish({ type: "changed", what: "providers" }, null);
}

/** For the regular check: the provider of one key. Nothing if the key is gone by now. */
export async function connectFor(provider: ProviderId, userId: number | null): Promise<AiProvider | undefined> {
  if (userId === null) {
    const key = (await sharedKeys()).get(provider);
    return key && connectWith(provider, key, "");
  }
  const { settings, own } = await readOwn(userId);
  return ownProviders(settings, own).includes(provider) ? connectWith(provider, () => (own.has(provider) ? open(own.get(provider)!, provider) : undefined), settings.customBaseUrl) : undefined;
}
export const listSharedProviders = async () => [...(await sharedKeys()).keys()];
