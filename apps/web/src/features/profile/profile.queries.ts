import { ProfileViewSchema, ReadResumeReplySchema, type Profile } from "@jobpilot/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

const KEY = ["profile"];

export const useProfile = () => useQuery({ queryKey: KEY, queryFn: () => api("/profile", ProfileViewSchema) });

export function useSaveProfile() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (profile: Profile) => api("/profile", ProfileViewSchema, { method: "PUT", body: profile }),
    onSuccess: (view) => queries.setQueryData(KEY, view),
  });
}

export function useReadResume() {
  return useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return api("/profile/resume", ReadResumeReplySchema, { method: "POST", body });
    },
  });
}
