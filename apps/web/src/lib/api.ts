import { createApi, forgetLoadedData, queryClient } from "@jobpilot/ui";
import { clearDrafts } from "./drafts.ts";

/** Under this key is who is signed in, or null. */
export const ACCOUNT_KEY = ["account"];

/** Removes everything of the account that was signed in. The screen then asks to sign in. */
export function forgetAccount() {
  queryClient.setQueryData(ACCOUNT_KEY, null);
  forgetLoadedData(ACCOUNT_KEY[0]);
  clearDrafts();
}

export const api = createApi(location.origin, { onSignedOut: forgetAccount });
