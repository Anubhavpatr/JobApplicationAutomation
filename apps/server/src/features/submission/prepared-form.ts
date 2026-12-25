import { readFile } from "node:fs/promises";
import type { ApplicationDetail, PreparedForm } from "@jobpilot/contracts";
import { documentPath } from "../documents/documents.service.ts";
import { getProfile } from "../profile/profile.service.ts";

/** What the user approved, for the workers and the extension alike. */
export async function readPreparedForm({ id, answers, sendLetter }: ApplicationDetail): Promise<PreparedForm> {
  const { profile } = await getProfile();
  const read = async (file: "resume" | "letter", title: string) =>
    ({ name: `${profile.facts.fullName} - ${title}.pdf`, type: "application/pdf", base64: (await readFile(documentPath(id, file))).toString("base64") });
  const [resume, letter] = await Promise.all([read("resume", "Resume"), sendLetter ? read("letter", "Cover letter") : null]);
  return { answers: answers.map(({ key, values }) => ({ key, values })), resume, letter };
}
