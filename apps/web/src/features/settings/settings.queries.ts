import { AiReuseSchema, ModelListSchema, ProvidersViewSchema, SettingsViewSchema, type ProviderChoice, type ProviderId, type Settings, type SettingsView } from "@jobpilot/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

const KEY = ["settings"];

export const useSettings = () => useQuery({ queryKey: KEY, queryFn: () => api("/settings", SettingsViewSchema) });

function useSettingsMutation<Input>(mutationFn: (input: Input) => Promise<SettingsView>) {
  const queries = useQueryClient();
  return useMutation({ mutationFn, onSuccess: (view) => queries.setQueryData(KEY, view) });
}

export const useSaveSettings = () =>
  useSettingsMutation((settings: Settings) => api("/settings", SettingsViewSchema, { method: "PUT", body: settings }));

export const useSaveKey = (provider: ProviderId) =>
  useSettingsMutation((body: { key: string; password: string }) => api(`/settings/keys/${provider}`, SettingsViewSchema, { method: "PUT", body }));

export const useRemoveKey = (provider: ProviderId) =>
  useSettingsMutation(() => api(`/settings/keys/${provider}`, SettingsViewSchema, { method: "DELETE" }));

/** Runs only when asked, because it contacts the provider. The list is also the proof that the key works. */
export const useModels = (provider: ProviderId) =>
  useQuery({ queryKey: ["models", provider], queryFn: () => api(`/settings/models/${provider}`, ModelListSchema), enabled: false, retry: false });

const PROVIDERS = ["providers"]; // the backend announces changes
export const useProviders = () => useQuery({ queryKey: PROVIDERS, queryFn: () => api("/providers", ProvidersViewSchema), refetchInterval: 60_000 });
export function useChooseProvider() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (body: ProviderChoice) => api("/providers/choice", ProvidersViewSchema, { method: "PUT", body }),
    onSuccess: (view) => { queries.setQueryData(PROVIDERS, view); return queries.invalidateQueries({ queryKey: KEY }); },
  });
}

const REUSE_KEY = ["ai-reuse"];

export const useAiReuse = () => useQuery({ queryKey: REUSE_KEY, queryFn: () => api("/ai/reuse", AiReuseSchema), refetchInterval: 10_000 });

export function useClearAiAnswers() {
  const queries = useQueryClient();
  return useMutation({ mutationFn: () => api("/ai/reuse", AiReuseSchema, { method: "DELETE" }), onSuccess: (reuse) => queries.setQueryData(REUSE_KEY, reuse) });
}
