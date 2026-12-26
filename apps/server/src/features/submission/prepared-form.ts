import { readFile } from "node:fs/promises";
import type { ApplicationDetail, PreparedForm } from "@jobpilot/contracts";
import { documentPath } from "../documents/documents.service.ts";
import { readForPreparing } from "../applications/applications.service.ts";
import { getProfileVersion } from "../profile/profile.service.ts";

/** What the user approved, for the workers and the extension alike. */
export async function readPreparedForm(userId: number, { id, answers, sendLetter }: ApplicationDetail): Promise<PreparedForm> {
  // From the version it was made from, because the user may have changed their profile since.
  const { facts } = await getProfileVersion(userId, (await readForPreparing(id))?.resumeVersionId ?? null);
  const read = async (file: "resume" | "letter", title: string) =>
    ({ name: `${facts.fullName} - ${title}.pdf`, type: "application/pdf", base64: (await readFile(documentPath(id, file))).toString("base64") });
  const [resume, letter] = await Promise.all([read("resume", "Resume"), sendLetter ? read("letter", "Cover letter") : null]);
  return { answers: answers.map(({ key, values }) => ({ key, values })), resume, letter };
}
