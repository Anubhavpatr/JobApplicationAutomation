import { z } from "zod";
import { readResumeText } from "../../features/profile/profile.service.ts";
import type { StepHandler } from "../step-handlers.ts";

/** Turns the text of an uploaded resume into a profile for the user to check. */
export const readResumeStep: StepHandler = async ({ userId, input }) => ({ result: await readResumeText(userId, z.object({ text: z.string() }).parse(input).text) });
