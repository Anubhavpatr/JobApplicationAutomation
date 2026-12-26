import { ProfileSchema, ProfileViewSchema, StartedStepSchema, type Profile } from "@jobpilot/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";
import { useStep } from "../../lib/use-step.ts";

const KEY = ["profile"];

export const useProfile = () => useQuery({ queryKey: KEY, queryFn: () => api("/profile", ProfileViewSchema) });

export function useSaveProfile() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (profile: Profile) => api("/profile", ProfileViewSchema, { method: "PUT", body: profile }),
    onSuccess: (view) => queries.setQueryData(KEY, view),
  });
}

export const useReadResume = (onRead: (profile: Profile) => void) => useStep((file: File) => {
  const body = new FormData();
  body.append("file", file);
  return api("/profile/resume", StartedStepSchema, { method: "POST", body });
}, (result) => onRead(ProfileSchema.parse(result)));
