import type { ActivityKind } from "@jobpilot/contracts";
import { log } from "../../tracing/logger.ts";
import { activityCount } from "../../tracing/metrics.ts";
import * as repository from "./activity.repository.ts";

interface Details { /** Who did it, if known. */ by?: number; /** Whose account it concerns. */ about?: number; /** Never a password, key, name, email address or anything a user wrote. */ detail?: string }

/** Records who did what (SEC-7). */
export async function recordActivity(kind: ActivityKind, { by, about, detail = "" }: Details) {
  activityCount.inc({ kind });
  log.info("Recorded", { reason: kind, account: by ?? about });
  await repository.addActivity(kind, by ?? null, about ?? by ?? null, detail);
}

const PAGE_SIZE = 50;
export const listActivity = async ({ page, kind }: { page: number; kind?: ActivityKind }) => ({ pageSize: PAGE_SIZE, ...(await repository.listActivity(kind, page, PAGE_SIZE)) });
