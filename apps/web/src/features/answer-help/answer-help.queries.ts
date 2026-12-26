import { AnswerVersionsSchema, HelpStartedSchema, type HelpRequest } from "@jobpilot/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

/** What the help is for: a question, or one field of an application in review. */
export type About = { question: number } | { application: number; key: string };

const pathOf = (about: About) => ("question" in about ? `/questions/${about.question}/help` : `/applications/${about.application}/help`);
/** Under "questions", so that suggestions asked for all at once appear as they arrive. */
const keyOf = (about: About) => ["questions", "help", about];

export const useVersions = (about: About) =>
  useQuery({ queryKey: keyOf(about), queryFn: () => api(pathOf(about) + ("key" in about ? `?key=${encodeURIComponent(about.key)}` : ""), AnswerVersionsSchema) });

/** Asks once for each request, side by side, so that two models can be compared. */
export function useAskForHelp(about: About) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (requests: HelpRequest[]) => {
      const answers = await Promise.allSettled(requests.map((request) => api(pathOf(about), AnswerVersionsSchema, { method: "POST", body: "key" in about ? { ...request, key: about.key } : request })));
      const failed = answers.find((answer) => answer.status === "rejected");
      if (failed) throw failed.reason;
    },
    onSettled: () => queries.invalidateQueries({ queryKey: keyOf(about) }),
  });
}

export const useHelpWithAll = () => useMutation({ mutationFn: () => api("/questions/help-all", HelpStartedSchema, { method: "POST" }) });
