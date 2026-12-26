import { HelpRequestSchema } from "@jobpilot/contracts";
import { z } from "zod";
import { helpWithQuestion } from "../../features/answer-help/answer-help.service.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import type { StepHandler } from "../step-handlers.ts";

/** Suggests an answer to one of many open questions. Nothing is left to do if it was answered in the meantime. */
export const suggestAnswersStep: StepHandler = async ({ userId, input }) => {
  const { question } = z.object({ question: z.number() }).parse(input);
  await helpWithQuestion(userId!, question, HelpRequestSchema.parse({})).catch((error) => {
    if (!(error instanceof UserFacingError && error.status === 404)) throw error;
  });
};
