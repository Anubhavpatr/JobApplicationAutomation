import type { z } from "zod";
import { fetchFrom } from "../../tracing/call-service.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";

const TIMEOUT_MS = 60_000;
const ATTEMPTS = 3;

export async function fetchListing<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetchFrom({ service: `board ${new URL(url).hostname.split(".").at(-2)}`, operation: "read listing", timeoutMs: TIMEOUT_MS }, url, { headers: { accept: "application/json" } });
    } catch {
      throw new UserFacingError("The job board could not be reached.", 502);
    }
    if (response.status === 404) throw new UserFacingError("The job board has no page for this company.", 404);
    if ((response.status === 429 || response.status >= 500) && attempt < ATTEMPTS) {
      const asked = Number(response.headers.get("retry-after") ?? NaN);
      await new Promise((resolve) => setTimeout(resolve, Math.min(Number.isFinite(asked) ? asked * 1000 : 1000 * 2 ** attempt, 30_000)));
      continue;
    }
    if (!response.ok) throw new UserFacingError(`The job board returned an error (${response.status}).`, 502);
    const result = schema.safeParse(await response.json().catch(() => undefined));
    if (!result.success) throw new UserFacingError("The job board replied in a format this version does not understand.", 502);
    return result.data;
  }
}
