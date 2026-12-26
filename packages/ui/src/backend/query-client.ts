import { notifyManager, QueryClient } from "@tanstack/react-query";

// By default screens hear about new data one timer tick later. After saving, a form drops its unsaved copy at
// once, so the saved data must already be on screen or the old values would flash back.
notifyManager.setScheduler(queueMicrotask);

/** Forgets everything loaded for one account, so the next person at this browser does not see it. `except` is a first key part. */
export const forgetLoadedData = (except?: string) => queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== except });

export const queryClient = new QueryClient({
  defaultOptions: {
    // The WebSocket says when data changes, so it does not go stale by itself.
    queries: { staleTime: Infinity, retry: 1, networkMode: "always" },
    // The backend is on this computer, so being offline must not hold requests back.
    mutations: { networkMode: "always" },
  },
});
