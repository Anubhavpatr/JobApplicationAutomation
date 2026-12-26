import type { Answer } from "@jobpilot/contracts";
import { z } from "zod";
import { chooseAnswers, keepReviewed } from "../../features/answering/answering.service.ts";
import { readPreparing, saveAnswers, startOver } from "../../features/applications/preparing.service.ts";
import { nameFollowUps } from "../../features/questions/questions.rules.ts";
import type { StepHandler } from "../step-handlers.ts";

/** `round` counts how often filling in the form showed new questions. */
export const RoundSchema = z.object({ round: z.number() }).nullable();

/** Chooses the answers that are still missing. May end with questions for the user. */
export const chooseAnswersStep: StepHandler = async ({ userId, applicationId, input }) => {
  const round = RoundSchema.parse(input)?.round ?? 0;
  const application = await readPreparing(userId, applicationId!);
  const { fields, answers, keepAnswers, resumeVersionId, profile, job, sendLetter, coverLetter } = application;
  if (!keepAnswers && !round && profile.versionId !== resumeVersionId) return { save: () => startOver(userId, applicationId!) };

  // At first only what the user has reviewed stays. In later rounds everything does that was just chosen.
  const kept: Answer[] = round ? answers.filter(({ key }) => fields.some((field) => field.key === key)) : keepAnswers ? keepReviewed(fields, answers) : [];
  const missing = nameFollowUps(fields).filter(({ key }) => !kept.some((answer) => answer.key === key));
  const chosen = missing.length ? await chooseAnswers(userId, missing, job, profile, sendLetter ? coverLetter : undefined) : { answers: [], open: [] };
  return { save: () => saveAnswers(userId, applicationId!, { fields, answers: [...kept, ...chosen.answers], open: chosen.open, round }, application) };
};
