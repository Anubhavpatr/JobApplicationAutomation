import type { Resume } from "@jobpilot/contracts";
import { compareJobs, prepareJobVectors, saveJobVectors } from "../../database/qdrant/job-vectors.ts";
import { embed } from "../../integrations/embeddings/embeddings.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { getMasterResume } from "../profile/profile.service.ts";
import { getPreferences } from "../search-preferences/search.service.ts";
import { describeJob, describeResume, scoreJob } from "./job-score.ts";
import * as repository from "./jobs.repository.ts";
import { log } from "../../tracing/logger.ts";

const BATCH = 64;
const MOST_REMEMBERED = 50; // vectors of resumes
const PROBLEM = "Jobs could not be scored. The first time needs internet access to download a small model. Scoring is tried again at the next job check.";
let running: Promise<void> | undefined;
const waiting = new Set<number>();
const problems = new Set<number>();

export const rankingProblem = (userId: number) => (problems.has(userId) ? PROBLEM : null);

/** Scores every matching job of these users that has no score for their current resume. A call during a run adds to it. */
export function rankJobs(userIds: number[]): Promise<void> {
  for (const userId of userIds) waiting.add(userId);
  running ??= run().finally(() => { running = undefined; });
  return running;
}

/** One batch for each user in turn, so that one with many jobs does not hold up the others. */
async function run() {
  while (waiting.size) {
    for (const userId of [...waiting]) {
      waiting.delete(userId);
      const failedBefore = problems.has(userId);
      try {
        if (await rankBatch(userId)) waiting.add(userId);
        problems.delete(userId);
      } catch (error) {
        log.error("Scoring jobs stopped", { account: userId }, error);
        problems.add(userId);
      }
      if (problems.has(userId) !== failedBefore) publish({ type: "changed", what: "jobs" }, userId);
    }
  }
}

const resumeVectors = new Map<string, number[]>();
async function vectorOf(master: { resume: Resume; fingerprint: string }) {
  let vector = resumeVectors.get(master.fingerprint);
  if (!vector) {
    if (resumeVectors.size >= MOST_REMEMBERED) resumeVectors.clear();
    [vector] = await embed([describeResume(master.resume)]);
    resumeVectors.set(master.fingerprint, vector);
  }
  return vector;
}

/** Returns whether there may be more to score. */
async function rankBatch(userId: number): Promise<boolean> {
  const master = await getMasterResume(userId);
  if (!master) return false;
  const jobs = await repository.nextUnscored(userId, await getPreferences(userId), master.fingerprint, BATCH);
  if (!jobs.length) return false;
  await prepareJobVectors();
  const resumeVector = await vectorOf(master);
  await saveVectors(jobs.filter((job) => !job.hasVector));
  const ids = jobs.map((job) => job.id);
  let similarities = await compareJobs(resumeVector, ids);
  const lost = jobs.filter((job) => !similarities.has(job.id)); // the vector database was emptied
  if (lost.length) {
    await saveVectors(lost);
    similarities = await compareJobs(resumeVector, ids);
  }
  await repository.writeScores(userId, jobs.map((job) => ({ id: job.id, ...scoreJob(similarities.get(job.id) ?? 0, master.resume, job) })), master.fingerprint);
  publish({ type: "changed", what: "jobs" }, userId);
  return true;
}

async function saveVectors(jobs: repository.UnscoredJob[]) {
  if (!jobs.length) return;
  const vectors = await embed(jobs.map(describeJob));
  await saveJobVectors(jobs.map((job, index) => ({ id: job.id, vector: vectors[index] })));
  await repository.markVectorsSaved(jobs.map((job) => job.id));
}
