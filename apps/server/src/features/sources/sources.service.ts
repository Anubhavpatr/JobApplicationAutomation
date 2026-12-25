import { JOB_BOARD_IDS, type JobBoardId, type SourcesView } from "@jobpilot/contracts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { jobBoards } from "../../integrations/job-boards/registry.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { countBySource, saveBoardJobs } from "../jobs/jobs.service.ts";
import { getSettings } from "../settings/settings.service.ts";
import * as repository from "./sources.repository.ts";
import { STARTER_COMPANIES } from "./starter-companies.ts";

const CHECKS_AT_ONCE = 4;
let checking: Promise<void> | undefined;

export async function getSourcesView(): Promise<SourcesView> {
  const [sources, counts] = await Promise.all([repository.listSources(), countBySource()]);
  return {
    checking: checking !== undefined,
    sources: sources.map(({ id, board, company, enabled, checkedAt, problem }) => ({
      id, board, company, enabled, problem, checkedAt: checkedAt?.toISOString() ?? null,
      openJobs: counts.get(id)?.open ?? 0, matchingJobs: enabled ? counts.get(id)?.matching ?? 0 : 0,
    })),
  };
}

export const addStarterCompanies = () => repository.addMissing(STARTER_COMPANIES);

export async function addSource(address: string) {
  const { board, companyId } = recogniseBoard(address);
  // Read the board before saving it, so a wrong address is reported instead of stored.
  const listing = await jobBoards[board].list(companyId);
  const company = listing.company ?? readableName(companyId);
  const id = await repository.addOrEnable(board, companyId, company);
  await saveBoardJobs(id, listing.jobs);
  await repository.recordCheck(id, null);
  announceChanges();
}

export async function setSourceEnabled(id: number, enabled: boolean) {
  if (!(await repository.setEnabled(id, enabled))) throw new UserFacingError("This company no longer exists.", 404);
  announceChanges();
}

/** Checks boards that have not been read for the number of hours in settings. */
export async function checkDueSources() {
  const due = await repository.dueSources((await getSettings()).syncIntervalHours);
  if (due.length) await checkAtOnce(due);
}

export async function checkAllSources() {
  await checkAtOnce(await repository.dueSources(0));
}

/** Only one round runs at a time. Asking again joins the round that is running. */
function checkAtOnce(ids: number[]): Promise<void> {
  checking ??= (async () => {
    publish({ type: "changed", what: "sources" });
    const waiting = [...ids];
    await Promise.all(Array.from({ length: CHECKS_AT_ONCE }, async () => {
      for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) await checkSource(id);
    }));
  })().finally(() => {
    checking = undefined;
    publish({ type: "changed", what: "sources" });
  });
  return checking;
}

async function checkSource(id: number) {
  const source = await repository.readSource(id);
  if (!source) return;
  try {
    const { company, jobs } = await jobBoards[source.board].list(source.companyId);
    await saveBoardJobs(id, jobs);
    await repository.recordCheck(id, null, company);
  } catch (error) {
    // One failing board must not stop the others. Its stored jobs stay as they were.
    if (!(error instanceof UserFacingError)) console.error(`Checking ${source.company} failed:`, error);
    await repository.recordCheck(id, error instanceof UserFacingError ? error.message : "The jobs could not be saved.");
  }
  announceChanges();
}

function announceChanges() {
  publish({ type: "changed", what: "sources" });
  publish({ type: "changed", what: "jobs" });
}

export function recogniseBoard(address: string): { board: JobBoardId; companyId: string } {
  let url: URL | undefined;
  try {
    url = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
  } catch { /* explained below */ }
  for (const board of url ? JOB_BOARD_IDS : []) {
    const companyId = jobBoards[board].recognise(url!);
    if (companyId && /^[\p{L}\p{N}][\p{L}\p{N} ._&-]*$/u.test(companyId)) return { board, companyId };
  }
  throw new UserFacingError("This is not a job page this version can read. Use an address that starts with job-boards.greenhouse.io, boards.greenhouse.io, jobs.lever.co or jobs.ashbyhq.com, followed by the company's name.");
}

const readableName = (companyId: string) => companyId.replace(/[-_]+/g, " ").replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase());
