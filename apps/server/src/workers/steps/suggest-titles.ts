import { z } from "zod";
import { askForTitles } from "../../features/search-preferences/search.service.ts";
import type { StepHandler } from "../step-handlers.ts";

/** Suggests job titles that fit the resume. The user decides which to use. */
export const suggestTitlesStep: StepHandler = async ({ userId, input }) => ({ save: await askForTitles(userId, z.object({ fresh: z.boolean() }).parse(input)) });
