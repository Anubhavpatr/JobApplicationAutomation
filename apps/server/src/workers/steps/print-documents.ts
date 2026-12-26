import { readPreparing, savePrinted } from "../../features/applications/preparing.service.ts";
import { createPdfs } from "../../features/documents/documents.service.ts";
import { withChrome } from "../../integrations/browser/shared-chrome.ts";
import type { StepHandler } from "../step-handlers.ts";

/** Makes the PDFs of both documents, if they changed. */
export const printDocumentsStep: StepHandler = async ({ userId, applicationId }) => {
  const { documentsPrinted, resume, coverLetter, profile } = await readPreparing(userId, applicationId!);
  if (!documentsPrinted && resume) await withChrome((browser) => createPdfs(browser, applicationId!, profile.facts, { resume, coverLetter }));
  return { save: () => savePrinted(userId, applicationId!) };
};
