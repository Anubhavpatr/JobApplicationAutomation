import { listWorkingUsers } from "../features/accounts/accounts.service.ts";
import { rankJobs } from "../features/jobs/ranking.ts";
import { suggestTitlesForNewResume } from "../features/search-preferences/search.service.ts";
import { addStarterCompanies, checkDueSources } from "../features/sources/sources.service.ts";
import { subscribe } from "../live-updates/live-updates.ts";
import { traced } from "../tracing/context.ts";
import { log } from "../tracing/logger.ts";

const LOOK_FOR_DUE_CHECKS_MS = 60_000;

/** Keeps jobs, scores and title suggestions current in the background. Returns a function that stops it. */
export async function startJobUpdates(): Promise<() => void> {
  let stopped = false;
  const inBackground = (task: () => Promise<void>) => void traced({}, task).catch((error) => { if (!stopped) log.error("Background work failed", {}, error); });

  const suggestTitles = async (users: number[]) => { for (const user of users) await suggestTitlesForNewResume(user); };
  const unsubscribe = subscribe(({ what }, user) => {
    const concerned = async () => (user === null ? listWorkingUsers() : [user]);
    if (what === "profile") inBackground(async () => suggestTitles(await concerned()));
    if (what === "profile" || what === "search" || what === "sources") inBackground(async () => rankJobs(await concerned()));
  });
  await addStarterCompanies();
  inBackground(async () => suggestTitles(await listWorkingUsers()));
  inBackground(async () => rankJobs(await listWorkingUsers())); // finishes anything a restart interrupted
  inBackground(checkDueSources);
  const timer = setInterval(() => inBackground(checkDueSources), LOOK_FOR_DUE_CHECKS_MS);
  return () => { stopped = true; clearInterval(timer); unsubscribe(); };
}
