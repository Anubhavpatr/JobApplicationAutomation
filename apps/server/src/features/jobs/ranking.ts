import { compareJobs, prepareJobVectors, saveJobVectors } from "../../database/qdrant/job-vectors.ts";
import { embed } from "../../integrations/embeddings/embeddings.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { getMasterResume } from "../profile/profile.service.ts";
import { getPreferences } from "../search-preferences/search.service.ts";
import { describeJob, describeResume, scoreJob } from "./job-score.ts";
import * as repository from "./jobs.repository.ts";

const BATCH = 64;
let running: Promise<void> | undefined;
let askedAgain = false;
let problem: string | null = null;

export const rankingProblem = () => problem;

/** Scores every matching job that has no score for the current resume. A call during a run makes it start over once. */
export function rankJobs(): Promise<void> {
  askedAgain = true;
  running ??= run().finally(() => { running = undefined; });
  return running;
}

async function run() {
  const before = problem;
  try {
    while (askedAgain) {
      askedAgain = false;
      await rankAll();
    }
    problem = null;
  } catch (error) {
    askedAgain = false;
    console.error("Scoring jobs stopped:", error);
    problem = "Jobs could not be scored. The first time needs internet access to download a small model. Scoring is tried again at the next job check.";
  }
  if (problem !== before) publish({ type: "changed", what: "jobs" });
}

async function rankAll() {
  const master = await getMasterResume();
  if (!master) return;
  let resumeVector: number[] | undefined;
  while (!askedAgain) {
    const jobs = await repository.nextUnscored(await getPreferences(), master.fingerprint, BATCH);
    if (!jobs.length) return;
    if (!resumeVector) {
      await prepareJobVectors();
      [resumeVector] = await embed([describeResume(master.resume)]);
    }
    await saveVectors(jobs.filter((job) => !job.hasVector));
    const ids = jobs.map((job) => job.id);
    let similarities = await compareJobs(resumeVector, ids);
    const lost = jobs.filter((job) => !similarities.has(job.id)); // the vector database was emptied
    if (lost.length) {
      await saveVectors(lost);
      similarities = await compareJobs(resumeVector, ids);
    }
    await repository.writeScores(jobs.map((job) => ({ id: job.id, ...scoreJob(similarities.get(job.id) ?? 0, master.resume, job) })), master.fingerprint);
    publish({ type: "changed", what: "jobs" });
  }
}

async function saveVectors(jobs: repository.UnscoredJob[]) {
  if (!jobs.length) return;
  const vectors = await embed(jobs.map(describeJob));
  await saveJobVectors(jobs.map((job, index) => ({ id: job.id, vector: vectors[index] })));
  await repository.markVectorsSaved(jobs.map((job) => job.id));
}
