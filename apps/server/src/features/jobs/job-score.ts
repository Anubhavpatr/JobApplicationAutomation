import type { Resume } from "@jobpilot/contracts";
import { matchSkills } from "../../text/skills.ts";

/** The range that similar and unrelated texts fall into with this embedding model. */
const UNRELATED = 0.1;
const VERY_SIMILAR = 0.65;
const LONGEST_JOB_TEXT = 1200;

export interface JobText { title: string; description: string }

/** Out of 100: 60 for how alike the job and resume are in meaning, 40 for the share of the job's skills the resume covers. */
export function scoreJob(similarity: number, resume: Resume, job: JobText) {
  const { matched, missing } = matchSkills(resume.skills, resumeText(resume), `${job.title}\n${job.description}`);
  const alike = Math.min(1, Math.max(0, (similarity - UNRELATED) / (VERY_SIMILAR - UNRELATED)));
  const asked = matched.length + missing.length;
  // A job that names no known skill is judged on meaning alone, instead of losing 40 points.
  const score = asked ? 60 * alike + 40 * (matched.length / asked) : 100 * alike;
  return { score: Math.round(score), matched, missing };
}

const resumeText = ({ summary, skills, experience, projects, certifications }: Resume) => [
  summary, ...skills, ...certifications, ...experience.flatMap((role) => [role.title, ...role.bullets]), ...projects.flatMap((project) => [project.name, ...project.bullets]),
].join("\n");

/** What is compared in meaning. The model reads only the first few hundred words, so the most telling parts come first. */
export const describeResume = ({ summary, skills, experience }: Resume) =>
  [experience.slice(0, 3).map((role) => role.title).join(", "), summary, skills.slice(0, 40).join(", ")].filter(Boolean).join("\n");

/** Skips the company introduction that most adverts open with. */
export function describeJob({ title, description }: JobText): string {
  const start = description.search(/responsibilities|requirements|what you.ll|you will|qualifications|about the role|the role|who you are/i);
  const useful = start > 0 && start < description.length * 0.7 ? start : 0;
  return `${title}\n${description.slice(useful, useful + LONGEST_JOB_TEXT)}`;
}
