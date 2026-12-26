import { readPreparing, saveDocuments, writeIfChanged } from "../../features/applications/preparing.service.ts";
import type { StepHandler } from "../step-handlers.ts";

/** Writes the resume and cover letter for the job, unless those from earlier still fit. */
export const writeDocumentsStep: StepHandler = async ({ userId, applicationId }) => {
  const application = await readPreparing(userId, applicationId!);
  const written = await writeIfChanged(userId, application);
  return { save: () => saveDocuments(userId, applicationId!, application.profile.versionId, written) };
};
