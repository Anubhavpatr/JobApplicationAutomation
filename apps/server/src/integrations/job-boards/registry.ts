import type { JobBoardId } from "@jobpilot/contracts";
import { ashby } from "./ashby/ashby.ts";
import { greenhouse } from "./greenhouse/greenhouse.ts";
import type { JobBoard } from "./job-board.ts";
import { lever } from "./lever/lever.ts";

export const jobBoards: Record<JobBoardId, JobBoard> = { greenhouse, lever, ashby };
