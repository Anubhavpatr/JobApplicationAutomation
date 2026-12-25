import { QuestionListSchema } from "@jobpilot/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

const KEY = ["questions"];

export const useQuestions = () => useQuery({ queryKey: KEY, queryFn: () => api("/questions", QuestionListSchema) });

export function useSaveAnswer(id: number) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (values: string[]) => api(`/questions/${id}`, QuestionListSchema, { method: "PUT", body: { values } }),
    onSuccess: (list) => queries.setQueryData(KEY, list),
  });
}

export function useDeleteAnswer(id: number) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: () => api(`/questions/${id}`, QuestionListSchema, { method: "DELETE" }),
    onSuccess: (list) => queries.setQueryData(KEY, list),
  });
}
