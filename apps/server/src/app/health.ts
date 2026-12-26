import { query } from "../database/postgres/connection.ts";
import { qdrant } from "../database/qdrant/connection.ts";
import { partHealthy } from "../tracing/metrics.ts";
import { redis } from "../database/redis/connection.ts";

export async function checkHealth() {
  const works = (check: Promise<unknown>) => check.then(() => true, () => false);
  const [postgres, vectorDatabase] = await Promise.all([works(query("select 1")), works(qdrant.getCollections())]);
  // Without the cache everything still works, only with more AI requests.
  for (const [part, healthy] of Object.entries({ postgres, qdrant: vectorDatabase, redis: redis.isReady })) partHealthy.set({ part }, healthy ? 1 : 0);
  return { ok: postgres && vectorDatabase, postgres, vectorDatabase, cache: redis.isReady };
}
