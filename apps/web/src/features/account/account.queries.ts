import { AuthenticatorSetupSchema, ConnectionListSchema, DoneSchema, ExtensionCodeSchema, MeSchema, type Me } from "@jobpilot/contracts";
import { ApiError, forgetLoadedData, queryClient } from "@jobpilot/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ACCOUNT_KEY, api, forgetAccount } from "../../lib/api.ts";
import { clearDrafts } from "../../lib/drafts.ts";

/** Someone else may have signed in in another tab. Nothing of the earlier account may stay on screen then. */
function show(me: Me): Me {
  const before = queryClient.getQueryData<Me | null>(ACCOUNT_KEY);
  if (before && before.id !== me.id) {
    forgetLoadedData(ACCOUNT_KEY[0]);
    clearDrafts();
  }
  queryClient.setQueryData(ACCOUNT_KEY, me);
  return me;
}

/** Who is signed in. Null means nobody. */
export const useMe = () => useQuery<Me | null>({
  queryKey: ACCOUNT_KEY, refetchOnWindowFocus: "always", retry: false,
  queryFn: () => api("/me", MeSchema).then(show, (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }),
});
const readAgain = () => queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY });

export const useSignIn = () => useMutation({ mutationFn: (body: { name: string; password: string }) => api("/sign-in", MeSchema, { method: "POST", body }), onSuccess: show });
export const useSendCode = () => useMutation({ mutationFn: (code: string) => api("/sign-in/code", MeSchema, { method: "POST", body: { code } }), onSuccess: show });
export const useSignOut = () => useMutation({ mutationFn: (everywhere: boolean) => api(everywhere ? "/sign-out/everywhere" : "/sign-out", DoneSchema, { method: "POST" }), onSuccess: forgetAccount });

export const useChangePassword = () => useMutation({ mutationFn: (body: { current?: string; password: string }) => api("/me/password", DoneSchema, { method: "PUT", body }), onSuccess: readAgain });
export const useRequestLink = () => useMutation({ mutationFn: (email: string) => api("/password/link", DoneSchema, { method: "POST", body: { email } }) });
export const useSetPassword = () => useMutation({ mutationFn: (body: { token: string; password: string }) => api("/password/set", DoneSchema, { method: "POST", body }) });
export const useConfirmEmail = () => useMutation({ mutationFn: (token: string) => api("/email/confirm", DoneSchema, { method: "POST", body: { token } }), onSuccess: readAgain });
export const useDeleteAccount = () => useMutation({ mutationFn: (password: string) => api("/me/delete", DoneSchema, { method: "POST", body: { password } }), onSuccess: forgetAccount });
export const useChangeEmail = () => useMutation({ mutationFn: (body: { email: string; password: string }) => api("/me/email", MeSchema, { method: "PUT", body }), onSuccess: show });

export const useStartAuthenticator = () => useMutation({ mutationFn: (password: string) => api("/me/authenticator", AuthenticatorSetupSchema, { method: "POST", body: { password } }) });
export const useFinishAuthenticator = () => useMutation({ mutationFn: (code: string) => api("/me/authenticator", DoneSchema, { method: "PUT", body: { code } }), onSuccess: readAgain });

const CONNECTIONS_KEY = [ACCOUNT_KEY[0], "connections"]; // the backend announces a new connection as a change of the account
export const useConnections = () => useQuery({ queryKey: CONNECTIONS_KEY, queryFn: () => api("/extension/connections", ConnectionListSchema) });
export const useCreateCode = () => useMutation({ mutationFn: () => api("/extension/code", ExtensionCodeSchema, { method: "POST" }) });
export const useDisconnect = () => useMutation({
  mutationFn: (id: number) => api(`/extension/connections/${id}`, ConnectionListSchema, { method: "DELETE" }), onSuccess: (list) => queryClient.setQueryData(CONNECTIONS_KEY, list),
});
