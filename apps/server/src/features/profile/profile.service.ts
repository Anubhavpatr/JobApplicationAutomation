import { createHash, randomUUID } from "node:crypto";
import { emptyProfile, ExperienceSchema, FactsSchema, ProjectSchema, ResumeSchema, type Profile, type Resume, type StartedStep } from "@jobpilot/contracts";
import { z } from "zod";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { askAi } from "../ai/ai.service.ts";
import { requireAi } from "../providers/providers.service.ts";
import { startStep } from "../steps/steps.service.ts";
import * as repository from "./profile.repository.ts";
import { readResumeFile } from "./resume-file.ts";

/** What the AI returns. Ids are added here afterwards, so they are always unique. */
const ReadResumeSchema = z.object({
  facts: FactsSchema,
  resume: ResumeSchema.extend({
    experience: z.array(ExperienceSchema.omit({ id: true })),
    projects: z.array(ProjectSchema.omit({ id: true })),
  }),
});

const INSTRUCTIONS = `You convert a resume into structured data.
Copy the wording exactly. Do not improve, summarise, infer or invent anything.
Use an empty string or empty list for anything the resume does not state.
Keep every bullet point, and list each skill separately.
For country, give the full English country name if the resume states it or names a city and state that settle it.
currentCompany and currentTitle come from a role that has no end date or is marked as present; leave "end" empty for that role.`;

export async function getProfile(userId: number): Promise<{ profile: Profile; saved: boolean }> {
  const stored = await repository.readProfile(userId);
  return { profile: stored ? { facts: stored.facts, resume: stored.resume } : emptyProfile(), saved: stored !== undefined };
}

/** The saved resume with a fingerprint that changes only when the resume does, or nothing if none is saved. */
export async function getMasterResume(userId: number): Promise<{ resume: Resume; fingerprint: string } | undefined> {
  const resume = (await repository.readProfile(userId))?.resume;
  return resume && { resume, fingerprint: createHash("sha256").update(JSON.stringify(resume)).digest("hex") };
}

/** The version an application was made from, or the newest one for a new application. */
export async function getProfileVersion(userId: number, versionId: number | null): Promise<repository.StoredProfile> {
  const stored = await (versionId === null ? repository.readProfile(userId) : repository.readVersion(userId, versionId));
  if (!stored) throw new UserFacingError("Save your resume in Profile first.", 409);
  return stored;
}

export async function saveProfile(userId: number, profile: Profile) {
  await repository.addVersion(userId, profile);
  publish({ type: "changed", what: "profile" }, userId);
}

/** Adds a skill that a job wants. Only called when the user says it is true. */
export async function addSkill(userId: number, skill: string) {
  const { profile, saved } = await getProfile(userId);
  if (!saved) throw new UserFacingError("Save your resume in Profile first.", 409);
  if (profile.resume.skills.some((own) => own.toLowerCase() === skill.toLowerCase())) return;
  await saveProfile(userId, { ...profile, resume: { ...profile.resume, skills: [...profile.resume.skills, skill] } });
}

/** Starts reading an uploaded resume. The step gives a profile for the user to check. */
export async function startReadingResume(userId: number, fileName: string, data: Buffer): Promise<StartedStep> {
  const text = await readResumeFile(fileName, data);
  await requireAi(userId); // explains a missing key at once
  return startStep({ kind: "read_resume", userId, input: { text } });
}

/** Turns the text of a resume into a profile. Nothing is saved until the user saves it. */
export async function readResumeText(userId: number, text: string): Promise<Profile> {
  const read = await askAi(userId, { purpose: "resume", length: "long", schema: ReadResumeSchema, instructions: INSTRUCTIONS, material: null, untrusted: { "uploaded resume": text }, mayRepeat: [text] });
  return {
    facts: read.facts,
    resume: {
      ...read.resume,
      experience: read.resume.experience.map((item) => ({ id: randomUUID(), ...item })),
      projects: read.resume.projects.map((item) => ({ id: randomUUID(), ...item })),
    },
  };
}
