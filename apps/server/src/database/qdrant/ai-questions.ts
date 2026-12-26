import { createHash } from "node:crypto";
import { environment } from "../../config/environment.ts";
import { EMBEDDING_SIZE } from "../../integrations/embeddings/embeddings.ts";
import { qdrant } from "./connection.ts";

/** Questions the AI has answered. `surroundings` identifies everything else that shaped the answer. */
export interface AiQuestion { key: string; surroundings: string; question: string }

const collection = `${environment.vectorPrefix}ai_questions_by_user`;

/** Also forgets questions whose answers have expired. */
export async function prepareAiQuestions() {
  if ((await qdrant.collectionExists(collection)).exists) {
    await qdrant.delete(collection, { filter: { must: [{ key: "expiresAt", range: { lt: Date.now() } }] } });
    return;
  }
  await qdrant.createCollection(collection, { vectors: { size: EMBEDDING_SIZE, distance: "Cosine" } });
  await qdrant.createPayloadIndex(collection, { field_name: "user", field_schema: "integer", wait: true });
  await qdrant.createPayloadIndex(collection, { field_name: "surroundings", field_schema: "keyword", wait: true });
  await qdrant.createPayloadIndex(collection, { field_name: "expiresAt", field_schema: "integer", wait: true });
}

export async function saveAiQuestions(userId: number, questions: (AiQuestion & { vector: number[] })[], seconds: number) {
  const expiresAt = Date.now() + seconds * 1000;
  await qdrant.upsert(collection, { wait: true, points: questions.map(({ vector, ...payload }) => ({ id: idOf(userId, payload.key), vector, payload: { ...payload, user: userId, expiresAt } })) });
}

export async function closestAiQuestions(userId: number, vector: number[], surroundings: string, leastSimilarity: number): Promise<AiQuestion[]> {
  const { points } = await qdrant.query(collection, {
    query: vector, limit: 5, score_threshold: leastSimilarity, with_payload: true, filter: { must: [ownedBy(userId), { key: "surroundings", match: { value: surroundings } }] },
  });
  return points.map((point) => point.payload as unknown as AiQuestion);
}

export async function deleteAiQuestions(userId: number) {
  await prepareAiQuestions();
  await qdrant.delete(collection, { wait: true, filter: { must: [ownedBy(userId)] } });
}

const ownedBy = (userId: number) => ({ key: "user", match: { value: userId } });

/** Qdrant accepts only numbers and UUIDs as ids. Two users can have the same question, so the owner is part of it. */
const idOf = (userId: number, key: string) => createHash("sha256").update(`${userId}:${key}`).digest("hex").slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
