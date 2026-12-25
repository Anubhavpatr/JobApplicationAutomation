import type { JobDetail, JobList, JobPlaces, JobQuery } from "@jobpilot/contracts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import type { BoardJob } from "../../integrations/job-boards/job-board.ts";
import { labelOf, readLocation } from "../places/read-location.ts";
import { getMasterResume } from "../profile/profile.service.ts";
import { getPreferences } from "../search-preferences/search.service.ts";
import * as repository from "./jobs.repository.ts";
import { rankingProblem } from "./ranking.ts";
import { titleWords } from "./title-words.ts";

const PLACES_SHOWN = 30;

export async function listJobs(query: JobQuery): Promise<JobList> {
  const [preferences, master] = await Promise.all([getPreferences(), getMasterResume()]);
  return { ...(await repository.listJobs(preferences, query, master?.fingerprint ?? null)), problem: rankingProblem() };
}

export async function getJob(id: number): Promise<JobDetail> {
  const job = await repository.readJob(id);
  if (!job) throw new UserFacingError("This job no longer exists.", 404);
  return job;
}

export type { ApplicationJob } from "./jobs.repository.ts";

export async function getApplicationJob(id: number): Promise<repository.ApplicationJob> {
  const job = await repository.readApplicationJob(id);
  if (!job) throw new UserFacingError("This job no longer exists.", 404);
  return job;
}

/** The best jobs for the current preferences and resume that have no application yet. */
export async function findCandidates(minScore: number) {
  const [preferences, master] = await Promise.all([getPreferences(), getMasterResume()]);
  return master ? repository.findCandidates(preferences, master.fingerprint, minScore) : [];
}

export const getCandidates = (ids: number[]) => repository.readCandidates(ids);

/** Replaces what is known about a company's jobs. Any job the board no longer lists is marked closed. */
export async function saveBoardJobs(sourceId: number, listed: BoardJob[]) {
  const jobs = [...new Map(listed.map((job) => [job.externalId, job])).values()];
  await repository.upsertJobs(sourceId, jobs.map((job) => ({ ...job, titleWords: titleWords(job.title), placeKeys: readLocation(job.location) })));
  await repository.closeJobsExcept(sourceId, jobs.map((job) => job.externalId));
}

export async function countBySource() {
  return repository.countBySource(await getPreferences());
}

export async function listJobPlaces(): Promise<JobPlaces> {
  const counts = await repository.countByPlace(await getPreferences());
  return { places: counts.slice(0, PLACES_SHOWN).map(({ key, jobs }) => ({ key, label: labelOf(key), jobs })) };
}
