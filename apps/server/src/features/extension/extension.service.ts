import type { PageMatch, PreparedForm } from "@jobpilot/contracts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { findJobPage } from "../../integrations/job-boards/registry.ts";
import { findApplicationByPage, getApplication } from "../applications/applications.service.ts";
import { readPreparedForm } from "../submission/prepared-form.ts";

export async function matchPage(userId: number, url: string): Promise<PageMatch> {
  return { application: await findApplicationByPage(userId, url, findJobPage(new URL(url))) ?? null };
}

/** Only for an application handed over to the user: it was approved, and no worker will send it any more. */
export async function getFormFor(userId: number, url: string): Promise<PreparedForm> {
  const { application } = await matchPage(userId, url);
  if (application?.state !== "needs_you") throw new UserFacingError("JobPilot has nothing to fill in on this page.", 409);
  return readPreparedForm(userId, await getApplication(userId, application.id));
}
