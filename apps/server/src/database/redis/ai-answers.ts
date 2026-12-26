import { redis } from "./connection.ts";

/** Everything stored here belongs to one user, whose ID is part of each key. */
const answersOf = (userId: number) => `ai:${userId}:answer:`;
const countsOf = (userId: number) => `ai:${userId}:counts`;

export async function readAnswer(userId: number, key: string): Promise<string | null> {
  return redis.get(answersOf(userId) + key);
}

export async function writeAnswer(userId: number, key: string, answer: string, seconds: number) {
  await redis.set(answersOf(userId) + key, answer, { expiration: { type: "EX", value: seconds } });
}

export async function count(userId: number, what: "reused" | "sent", by: number) {
  await redis.hIncrBy(countsOf(userId), what, by);
}

export async function readCounts(userId: number): Promise<{ reused: number; sent: number }> {
  const counts = await redis.hGetAll(countsOf(userId));
  return { reused: Number(counts.reused ?? 0), sent: Number(counts.sent ?? 0) };
}

export async function deleteAnswers(userId: number) {
  for await (const keys of redis.scanIterator({ MATCH: `${answersOf(userId)}*`, COUNT: 500 })) if (keys.length) await redis.unlink(keys);
  await redis.unlink(countsOf(userId));
}
