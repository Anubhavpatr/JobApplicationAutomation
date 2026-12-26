import { AiReuseSchema, ModelListSchema, SettingsViewSchema, type ProviderId, type Settings, type SettingsView } from "@jobpilot/contracts";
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

const REUSE_KEY = ["ai-reuse"];

export const useAiReuse = () => useQuery({ queryKey: REUSE_KEY, queryFn: () => api("/ai/reuse", AiReuseSchema), refetchInterval: 10_000 });

export function useClearAiAnswers() {
  const queries = useQueryClient();
  return useMutation({ mutationFn: () => api("/ai/reuse", AiReuseSchema, { method: "DELETE" }), onSuccess: (reuse) => queries.setQueryData(REUSE_KEY, reuse) });
}
