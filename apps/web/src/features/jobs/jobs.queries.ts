import { JobDetailSchema, JobListSchema, JobPlacesSchema, PlaceListSchema, SearchViewSchema, type SearchPreferences, type SearchView } from "@jobpilot/contracts";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

const SEARCH = ["search"];

export const useJobs = (page: number, search: string) => useQuery({
  queryKey: ["jobs", "list", page, search], placeholderData: keepPreviousData,
  queryFn: () => api(`/jobs?${new URLSearchParams({ page: String(page), search })}`, JobListSchema),
});
export const useJob = (id: number) => useQuery({ queryKey: ["jobs", "detail", id], queryFn: () => api(`/jobs/${id}`, JobDetailSchema) });
export const useJobPlaces = () => useQuery({ queryKey: ["jobs", "places"], queryFn: () => api("/jobs/places", JobPlacesSchema) });

export const usePlaceSearch = (text: string) => useQuery({
  queryKey: ["places", text], enabled: text.length > 1, staleTime: Infinity, placeholderData: keepPreviousData,
  queryFn: () => api(`/places?${new URLSearchParams({ search: text })}`, PlaceListSchema),
});

export const useSearch = () => useQuery({ queryKey: SEARCH, queryFn: () => api("/search", SearchViewSchema) });

/** Shows a change at once and saves it in the background, one save at a time so that the last change wins. */
export function useChangePreferences() {
  const queries = useQueryClient();
  const save = useMutation({
    mutationKey: SEARCH, scope: { id: "search" },
    mutationFn: (preferences: SearchPreferences) => api("/search", SearchViewSchema, { method: "PUT", body: preferences }),
    onSettled: () => {
      if (queries.isMutating({ mutationKey: SEARCH }) > 1) return;
      void queries.invalidateQueries({ queryKey: SEARCH });
      void queries.invalidateQueries({ queryKey: ["jobs"] });
      void queries.invalidateQueries({ queryKey: ["sources"] });
    },
  });
  const change = (part: Partial<SearchPreferences>) => {
    const view = queries.getQueryData<SearchView>(SEARCH);
    if (!view) return;
    const preferences = { ...view.preferences, ...part };
    void queries.cancelQueries({ queryKey: SEARCH });
    queries.setQueryData<SearchView>(SEARCH, { ...view, preferences });
    save.mutate(preferences);
  };
  return { change, error: save.error };
}

export function useSuggestTitles() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: () => api("/search/suggestions", SearchViewSchema, { method: "POST" }),
    onSuccess: () => queries.invalidateQueries({ queryKey: SEARCH }),
  });
}
