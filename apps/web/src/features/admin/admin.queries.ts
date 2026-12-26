import { AccountListSchema, ActivityListSchema, AdminPlansSchema, AdminProvidersSchema, type ActivityKind, DoneSchema, EmailViewSchema, FailedStepListSchema, GivenAccessSchema, SystemSettingsSchema, UsageSchema, type AccessWay, type AdminProviders, type PlanInput, type EmailSettings, type ModelEntry, type NewAccount, type SharedProviderId, type SystemSettings } from "@jobpilot/contracts";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { api } from "../../lib/api.ts";

const KEY = ["users"];
type AccountList = z.infer<typeof AccountListSchema>;

export const useUsers = () => useQuery({ queryKey: KEY, queryFn: () => api("/admin/users", AccountListSchema), refetchOnWindowFocus: "always" });

function useListChange<Input>(mutationFn: (input: Input) => Promise<AccountList>) {
  const queries = useQueryClient();
  return useMutation({ mutationFn, onSuccess: (list) => queries.setQueryData(KEY, list) });
}
/** May give a password or link that is shown once, so the list is loaded again separately. */
function useAccessFor<Input>(path: (input: Input) => string, body: (input: Input) => unknown) {
  const queries = useQueryClient();
  return useMutation({ mutationFn: (input: Input) => api(path(input), GivenAccessSchema, { method: "POST", body: body(input) }), gcTime: 0, onSuccess: () => queries.invalidateQueries({ queryKey: KEY }) });
}

export const useAddUser = () => useAccessFor(() => "/admin/users", (input: NewAccount) => input);
export const useResetAccess = () => useAccessFor(({ id }: { id: number; way: AccessWay }) => `/admin/users/${id}/access`, ({ way }) => ({ way }));
export const useChangeUser = () => useListChange(({ id, name, email }: { id: number; name: string; email: string }) => api(`/admin/users/${id}`, AccountListSchema, { method: "PUT", body: { name, email } }));
export const useEnableUser = () => useListChange(({ id, enabled }: { id: number; enabled: boolean }) => api(`/admin/users/${id}/state`, AccountListSchema, { method: "PUT", body: { enabled } }));
export const useSetEmailCheck = () => useListChange(({ id, checksEmail }: { id: number; checksEmail: boolean }) => api(`/admin/users/${id}/email-check`, AccountListSchema, { method: "PUT", body: { checksEmail } }));
export const useDeleteUser = () => useListChange(({ id, password }: { id: number; password: string }) => api(`/admin/users/${id}/delete`, AccountListSchema, { method: "POST", body: { password } }));
export const useEndSessions = () => useListChange((id: number) => api(`/admin/users/${id}/sessions`, AccountListSchema, { method: "DELETE" }));

const FAILED = ["failed-steps"];
export const useFailedSteps = () => useQuery({ queryKey: FAILED, queryFn: () => api("/admin/steps/failed", FailedStepListSchema), refetchOnWindowFocus: "always" });
export function useRetryStep() {
  const queries = useQueryClient();
  return useMutation({ mutationFn: (id: number) => api(`/admin/steps/${id}/retry`, FailedStepListSchema, { method: "POST" }), onSuccess: (list) => queries.setQueryData(FAILED, list) });
}

const EMAIL = ["email"];
export const useEmail = () => useQuery({ queryKey: EMAIL, queryFn: () => api("/admin/email", EmailViewSchema) });
export function useSaveEmail() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (body: { settings: EmailSettings; password?: string } | null) => api("/admin/email", EmailViewSchema, body ? { method: "PUT", body } : { method: "DELETE" }),
    onSuccess: (view) => queries.setQueryData(EMAIL, view),
  });
}
export const useTestEmail = () => useMutation({ mutationFn: (to: string) => api("/admin/email/test", DoneSchema, { method: "POST", body: { to } }) });

const PROVIDERS = ["providers", "admin"]; // the backend announces changes of providers
export const useAdminProviders = () => useQuery({ queryKey: PROVIDERS, queryFn: () => api("/admin/providers", AdminProvidersSchema) });
function useProvidersChange<Input>(mutationFn: (input: Input) => Promise<AdminProviders>) {
  const queries = useQueryClient();
  return useMutation({ mutationFn, onSuccess: (view) => queries.setQueryData(PROVIDERS, view) });
}
/** Saves the key, or removes it if there is nothing to save. */
export const useSharedKey = (provider: SharedProviderId) => useProvidersChange((body: { key: string; password: string } | null) => api(`/admin/providers/keys/${provider}`, AdminProvidersSchema, body ? { method: "PUT", body } : { method: "DELETE" }));
export const useSaveModels = () => useProvidersChange((models: ModelEntry[]) => api("/admin/models", AdminProvidersSchema, { method: "PUT", body: { models } }));

export const useUsage = (days: number) => useQuery({ queryKey: ["usage", days], queryFn: () => api(`/admin/usage?days=${days}`, UsageSchema), placeholderData: keepPreviousData, refetchOnWindowFocus: "always" });

export const useActivity = (page: number, kind: ActivityKind | "") => useQuery({
  queryKey: ["activity", page, kind], queryFn: () => api(`/admin/activity?${new URLSearchParams({ page: String(page), ...(kind ? { kind } : {}) })}`, ActivityListSchema),
  placeholderData: keepPreviousData, refetchOnWindowFocus: "always",
});

const SYSTEM = ["settings", "system"]; // the backend announces changes of settings
export const useSystemSettings = () => useQuery({ queryKey: SYSTEM, queryFn: () => api("/admin/system", SystemSettingsSchema) });
export function useSaveSystemSettings() {
  const queries = useQueryClient();
  return useMutation({ mutationFn: (body: SystemSettings) => api("/admin/system", SystemSettingsSchema, { method: "PUT", body }), onSuccess: (saved) => queries.setQueryData(SYSTEM, saved) });
}

const PLANS = ["plan", "admin"];
export const useAdminPlans = () => useQuery({ queryKey: PLANS, queryFn: () => api("/admin/plans", AdminPlansSchema) });
function usePlansChange<Input>(path: (input: Input) => string, body: (input: Input) => object) {
  const queries = useQueryClient();
  return useMutation({ mutationFn: (input: Input) => api(path(input), AdminPlansSchema, { method: "PUT", body: body(input) }), onSuccess: (view) => queries.setQueryData(PLANS, view) });
}
export const useSavePlan = () => usePlansChange(({ id }: PlanInput & { id: number }) => `/admin/plans/${id}`, ({ id: _, ...plan }) => plan);
export const useGivePlan = () => usePlansChange(({ id }: { id: number; plan: number | null }) => `/admin/users/${id}/plan`, ({ plan }) => ({ plan }));
