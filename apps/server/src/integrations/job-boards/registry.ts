import type { JobBoardId } from "@jobpilot/contracts";
import { ashby } from "./ashby/ashby.ts";
import { greenhouse } from "./greenhouse/greenhouse.ts";
import type { JobBoard } from "./job-board.ts";
import { lever } from "./lever/lever.ts";

export const jobBoards: Record<JobBoardId, JobBoard> = { greenhouse, lever, ashby };

export interface JobPage { board: JobBoardId; companyId: string; jobId: string }

export function findJobPage(url: URL): JobPage | undefined {
  for (const [board, { recogniseJob }] of Object.entries(jobBoards)) {
    const found = recogniseJob(url);
    if (found) return { board: board as JobBoardId, ...found };
  }
  return undefined;
}
