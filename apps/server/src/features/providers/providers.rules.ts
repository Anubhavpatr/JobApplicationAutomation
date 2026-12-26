import type { ProviderId, Settings } from "@jobpilot/contracts";
import type { AiProblem } from "../../integrations/ai/ai-provider.ts";

/** One way to send a request: a provider, a model and whose key pays for it. */
export interface Candidate { provider: ProviderId; model: string; ownKey: boolean }
export interface Status { state: "working" | "limited" | "failing"; problem: AiProblem | null; failures: number; restUntil: Date | null }
type Choice = Pick<Settings, "provider" | "models" | "mayFollow" | "providersOff">;
export interface Known {
  settings: Choice;
  ownKeys: ProviderId[];
  /** Empty if the user may not use our keys. */
  sharedKeys: ProviderId[];
  /** The admin's order, the most capable first. */
  models: { provider: ProviderId; model: string }[];
}

/**
 * Every way that is open to this user, the best first. What the user chose by hand leads, with their own key before ours. Then
 * own keys come before shared ones, and within each the admin's order of models decides. A custom provider comes last.
 */
export function inOrder({ settings, ownKeys, sharedKeys, models }: Known): Candidate[] {
  const allowed = (provider: ProviderId) => !settings.providersOff.includes(provider);
  const best = (provider: ProviderId) => models.find((entry) => entry.provider === provider)?.model;
  const place = ({ provider, model }: Candidate) => {
    const index = models.findIndex((entry) => entry.provider === provider && entry.model === model);
    return index < 0 ? models.length : index;
  };
  const using = (providers: ProviderId[], ownKey: boolean) => providers.filter(allowed).flatMap((provider): Candidate[] => {
    const chosen = settings.provider === provider || provider === "custom" ? settings.models[provider] : undefined;
    // Only models of the admin's list have a price, so only those can be used with our keys.
    const usable = chosen && (ownKey || models.some((entry) => entry.provider === provider && entry.model === chosen)) ? chosen : undefined;
    const model = usable ?? best(provider) ?? (ownKey ? settings.models[provider] : undefined);
    return model ? [{ provider, model, ownKey }] : [];
  }).sort((a, b) => place(a) - place(b));

  const all = [...using(ownKeys, true), ...using(sharedKeys, false)];
  if (settings.provider === "automatic") return all;
  const chosen = all.filter(({ provider }) => provider === settings.provider);
  return settings.mayFollow ? [...chosen, ...all.filter((candidate) => !chosen.includes(candidate))] : chosen;
}

/**
 * The same order with the other models of our keys in it. Those are only for when a better one could cost more than what is left
 * of the allowance. Without them, a single key would offer nothing cheaper. Nothing is added if the user wants only their choice.
 */
export function withSpareModels(order: Candidate[], { settings, sharedKeys, models }: Omit<Known, "ownKeys">): Candidate[] {
  if (settings.provider !== "automatic" && !settings.mayFollow) return order;
  const spare = models.filter(({ provider, model }) => sharedKeys.includes(provider) && !settings.providersOff.includes(provider) && !order.some((known) => !known.ownKey && known.provider === provider && known.model === model))
    .map(({ provider, model }): Candidate => ({ provider, model, ownKey: false }));
  const place = (candidate: Candidate) => models.findIndex(({ provider, model }) => provider === candidate.provider && model === candidate.model);
  const isChosen = ({ provider }: Candidate) => provider === settings.provider;
  const others = order.filter((candidate) => !isChosen(candidate));
  return [
    ...order.filter(isChosen), ...spare.filter(isChosen), ...others.filter(({ ownKey }) => ownKey),
    ...[...others.filter(({ ownKey }) => !ownKey), ...spare.filter((candidate) => !isChosen(candidate))].sort((a, b) => place(a) - place(b)),
  ];
}

const MINUTE = 60_000;
const RESTS = [1, 2, 4, 15];
/** These do not pass within a minute, and the list of models still works while they last. */
const LASTING: AiProblem[] = ["credit", "key"];

export function afterFailure(earlier: Status | undefined, problem: AiProblem, now = Date.now()): Status {
  const failures = (earlier?.failures ?? 0) + 1;
  const minutes = LASTING.includes(problem) ? RESTS.at(-1)! : RESTS[Math.min(failures, RESTS.length) - 1];
  return { state: problem === "limit" || problem === "credit" ? "limited" : "failing", problem, failures, restUntil: new Date(now + minutes * MINUTE) };
}

/** After the list of models could be read. That proves the key and the connection, but says nothing about limits or credit. */
export function afterCheck(earlier: Status | undefined, now = Date.now()): Status {
  if (earlier?.state === "limited" && isResting(earlier, now)) return earlier;
  // The count is kept for a while longer: a provider that lists its models but fails each request would never rest otherwise.
  if (earlier?.problem === "provider" && isResting(earlier, now)) return earlier;
  return { state: "working", problem: null, failures: earlier?.problem === "provider" ? earlier.failures : 0, restUntil: null };
}

export const WORKING: Status = { state: "working", problem: null, failures: 0, restUntil: null };
export const isResting = (status: Status | undefined, now = Date.now()) => (status?.restUntil?.getTime() ?? 0) > now;
