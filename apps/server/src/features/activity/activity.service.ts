import type { ActivityKind } from "@jobpilot/contracts";
import * as repository from "./activity.repository.ts";

interface Details { /** Who did it, if known. */ by?: number; /** Whose account it concerns. */ about?: number; /** Never a password, key, name, email address or anything a user wrote. */ detail?: string }

/** Records who did what (SEC-7). */
export const recordActivity = (kind: ActivityKind, { by, about, detail = "" }: Details) => repository.addActivity(kind, by ?? null, about ?? by ?? null, detail);
