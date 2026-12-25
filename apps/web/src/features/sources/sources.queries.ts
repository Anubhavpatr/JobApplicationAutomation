import { SourcesViewSchema, type SourcesView } from "@jobpilot/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "../../lib/api.ts";

const KEY = ["sources"];

export const useSources = () => useQuery({ queryKey: KEY, queryFn: () => api("/sources", SourcesViewSchema) });

export function useAddSource() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (url: string) => api("/sources", SourcesViewSchema, { method: "POST", body: { url } }),
    onSuccess: (view) => queries.setQueryData(KEY, view),
  });
}

export function useToggleSource() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) => api(`/sources/${id}`, SourcesViewSchema, { method: "PUT", body: { enabled } }),
    onMutate: async ({ id, enabled }) => {
      await queries.cancelQueries({ queryKey: KEY });
      queries.setQueryData<SourcesView>(KEY, (view) => view && { ...view, sources: view.sources.map((source) => (source.id === id ? { ...source, enabled } : source)) });
    },
    onSettled: () => queries.invalidateQueries({ queryKey: KEY }),
  });
}

export const useCheckSources = () => useMutation({ mutationFn: () => api("/sources/check", z.object({ started: z.boolean() }), { method: "POST" }) });
