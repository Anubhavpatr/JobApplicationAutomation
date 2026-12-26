import { AccountListSchema, TemporaryPasswordSchema, type NewAccount } from "@jobpilot/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { api } from "../../lib/api.ts";

const KEY = ["users"];
type AccountList = z.infer<typeof AccountListSchema>;

export const useUsers = () => useQuery({ queryKey: KEY, queryFn: () => api("/admin/users", AccountListSchema), refetchOnWindowFocus: "always" });

function useListChange<Input>(mutationFn: (input: Input) => Promise<AccountList>) {
  const queries = useQueryClient();
  return useMutation({ mutationFn, onSuccess: (list) => queries.setQueryData(KEY, list) });
}
/** Gives a password that is shown once, so the list is loaded again separately. */
function usePasswordFor<Input>(path: (input: Input) => string, body: (input: Input) => unknown) {
  const queries = useQueryClient();
  return useMutation({ mutationFn: (input: Input) => api(path(input), TemporaryPasswordSchema, { method: "POST", body: body(input) }), gcTime: 0, onSuccess: () => queries.invalidateQueries({ queryKey: KEY }) });
}

export const useAddUser = () => usePasswordFor(() => "/admin/users", (input: NewAccount) => input);
export const useResetAccess = () => usePasswordFor((id: number) => `/admin/users/${id}/access`, () => undefined);
export const useChangeUser = () => useListChange(({ id, name, email }: { id: number; name: string; email: string }) => api(`/admin/users/${id}`, AccountListSchema, { method: "PUT", body: { name, email } }));
export const useEnableUser = () => useListChange(({ id, enabled }: { id: number; enabled: boolean }) => api(`/admin/users/${id}/state`, AccountListSchema, { method: "PUT", body: { enabled } }));
export const useEndSessions = () => useListChange((id: number) => api(`/admin/users/${id}/sessions`, AccountListSchema, { method: "DELETE" }));
