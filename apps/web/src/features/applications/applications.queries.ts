import { ApplicationDetailSchema, ApplicationListSchema, ProfileViewSchema, QueueResultSchema, WorkSchema, type AnswerEdit, type ApplicationState, type LetterEdit, type QueueInput } from "@jobpilot/contracts";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

const KEY = ["applications"];

export const useWork = () => useQuery({ queryKey: [...KEY, "work"], queryFn: () => api("/applications/work", WorkSchema) });
export const useApplications = (page: number, state: ApplicationState | undefined) => useQuery({
  queryKey: [...KEY, "list", page, state], placeholderData: keepPreviousData,
  queryFn: () => api(`/applications?${new URLSearchParams({ page: String(page), ...(state && { state }) })}`, ApplicationListSchema),
});
export const useApplication = (id: number) => useQuery({ queryKey: [...KEY, "detail", id], queryFn: () => api(`/applications/${id}`, ApplicationDetailSchema) });

export function useSetPaused() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (paused: boolean) => api("/applications/work", WorkSchema, { method: "PUT", body: { paused } }),
    onSuccess: (work) => queries.setQueryData([...KEY, "work"], work),
  });
}

export function useQueueJobs() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (input: QueueInput) => api("/applications", QueueResultSchema, { method: "POST", body: input }),
    onSuccess: () => Promise.all([queries.invalidateQueries({ queryKey: KEY }), queries.invalidateQueries({ queryKey: ["jobs"] })]),
  });
}

export function useApplicationAction(id: number) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (action: "retry" | "skip") => api(`/applications/${id}/${action}`, ApplicationDetailSchema, { method: "POST" }),
    onSuccess: () => queries.invalidateQueries({ queryKey: KEY }),
  });
}

/** A decision about one application. The backend refuses it if the application is no longer what the user saw. */
function useDecision<Input>(id: number, path: string, method: "POST" | "PUT", toBody: (input: Input) => unknown) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => api(`/applications/${id}/${path}`, ApplicationDetailSchema, { method, body: toBody(input) }),
    onSettled: () => queries.invalidateQueries({ queryKey: KEY }),
  });
}
export const useApprove = (id: number) => useDecision(id, "approve", "POST", (updatedAt: string) => ({ updatedAt }));
export const useEditAnswer = (id: number) => useDecision(id, "answer", "PUT", (edit: AnswerEdit) => edit);
export const useEditLetter = (id: number) => useDecision(id, "letter", "PUT", (edit: LetterEdit) => edit);
export const useSetOutcome = (id: number) => useDecision(id, "outcome", "PUT", (submitted: boolean) => ({ submitted }));

export function useAddSkill() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (skill: string) => api("/profile/skills", ProfileViewSchema, { method: "POST", body: { skill } }),
    onSuccess: () => queries.invalidateQueries({ queryKey: ["profile"] }),
  });
}
