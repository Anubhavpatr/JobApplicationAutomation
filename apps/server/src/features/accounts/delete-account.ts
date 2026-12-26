import { rm } from "node:fs/promises";
import path from "node:path";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { deleteQuestionVectors } from "../../database/qdrant/saved-questions.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { recordActivity } from "../activity/activity.service.ts";
import { clear } from "../ai/stored-answers.ts";
import { listForDeletion } from "../applications/applications.service.ts";
import { documentPath } from "../documents/documents.service.ts";
import { addSteps, holdWork } from "../steps/steps.service.ts";
import * as repository from "./accounts.repository.ts";
import { isLastAdmin } from "./accounts.rules.ts";
import { endSessions } from "./sessions.service.ts";

/** A step that was running at the moment of deletion may still write a file, so everything is cleared a second time. */
const AGAIN_AFTER_SECONDS = 15 * 60;

/** Deletes the account with everything in Postgres that belongs to it. What is stored elsewhere follows as a step (ADM-3). */
export async function deleteAccount(by: number, id: number) {
  await inTransaction(async () => {
    await holdWork(); // nothing may be sent while it is deleted
    const otherAdmins = await repository.countOtherWorkingAdmins(id);
    const account = await repository.readAccount(id);
    if (!account) throw new UserFacingError("This account no longer exists.", 404);
    if (isLastAdmin(account, otherAdmins)) throw new UserFacingError("This is the last admin account that works, so it cannot be deleted.", 409);
    const { applications, sending } = await listForDeletion(id);
    if (sending) throw new UserFacingError("One of the applications is being sent right now. Try again in a minute.", 409);
    await recordActivity("account deleted", { by, detail: `number ${id}` });
    await endSessions(id);
    await repository.deleteAccount(id);
    const input = { account: id, applications };
    await addSteps([{ kind: "delete_account_data", userId: null, input }, { kind: "delete_account_data", userId: null, input, delaySeconds: AGAIN_AFTER_SECONDS }]);
  });
}

/** Files, vectors and stored AI answers. Doing it twice changes nothing. */
export async function deleteStoredData(account: number, applications: number[]) {
  for (const id of applications) await rm(path.dirname(documentPath(id, "resume")), { recursive: true, force: true });
  await deleteQuestionVectors(account);
  await clear(account);
}
