import { readPreparing, saveFields } from "../../features/applications/preparing.service.ts";
import { withForm } from "../../integrations/browser/form-page.ts";
import type { StepHandler } from "../step-handlers.ts";

/** Lists the questions of the form. It comes first, so that a form that cannot be opened costs no AI use. */
export const readFormStep: StepHandler = async ({ userId, applicationId }) => {
  const { job } = await readPreparing(userId, applicationId!);
  const fields = await withForm(job.formUrl, (form) => form.read());
  return { save: () => saveFields(userId, applicationId!, fields) };
};
