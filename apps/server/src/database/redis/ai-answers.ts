import { redis } from "./connection.ts";

const ANSWER = "ai:answer:";
const COUNTS = "ai:counts";

export async function readAnswer(key: string): Promise<string | null> {
  return redis.get(ANSWER + key);
}

export async function writeAnswer(key: string, answer: string, seconds: number) {
  await redis.set(ANSWER + key, answer, { expiration: { type: "EX", value: seconds } });
}

export async function count(what: "reused" | "sent", by: number) {
  await redis.hIncrBy(COUNTS, what, by);
}

export async function readCounts(): Promise<{ reused: number; sent: number }> {
  const counts = await redis.hGetAll(COUNTS);
  return { reused: Number(counts.reused ?? 0), sent: Number(counts.sent ?? 0) };
}

export async function deleteAnswers() {
  for await (const keys of redis.scanIterator({ MATCH: `${ANSWER}*`, COUNT: 500 })) if (keys.length) await redis.unlink(keys);
  await redis.unlink(COUNTS);
}
