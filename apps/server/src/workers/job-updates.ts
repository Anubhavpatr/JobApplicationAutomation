import { rankJobs } from "../features/jobs/ranking.ts";
import { suggestTitlesForNewResume } from "../features/search-preferences/search.service.ts";
import { addStarterCompanies, checkDueSources } from "../features/sources/sources.service.ts";
import { subscribe } from "../live-updates/live-updates.ts";

const LOOK_FOR_DUE_CHECKS_MS = 60_000;

/** Keeps jobs, scores and title suggestions current in the background. Returns a function that stops it. */
export async function startJobUpdates(): Promise<() => void> {
  let stopped = false;
  const inBackground = (task: () => Promise<void>) => void task().catch((error) => { if (!stopped) console.error("Background work failed:", error); });

  const unsubscribe = subscribe(({ what }) => {
    if (what === "profile") inBackground(suggestTitlesForNewResume);
    if (what === "profile" || what === "search" || what === "sources") inBackground(rankJobs);
  });
  await addStarterCompanies();
  inBackground(suggestTitlesForNewResume);
  inBackground(rankJobs); // finishes anything a restart interrupted
  inBackground(checkDueSources);
  const timer = setInterval(() => inBackground(checkDueSources), LOOK_FOR_DUE_CHECKS_MS);
  return () => { stopped = true; clearInterval(timer); unsubscribe(); };
}
