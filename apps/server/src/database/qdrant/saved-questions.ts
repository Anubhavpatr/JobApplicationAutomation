import { environment } from "../../config/environment.ts";
import { EMBEDDING_SIZE } from "../../integrations/embeddings/embeddings.ts";
import { qdrant } from "./connection.ts";

const collection = `${environment.vectorPrefix}saved_questions`;

let preparing: Promise<void> | undefined;
/** Workers ask at the same moment, and only one of them can create the collection. */
function prepare() {
  preparing ??= createIfMissing().finally(() => { preparing = undefined; });
  return preparing;
}

async function createIfMissing() {
  if ((await qdrant.collectionExists(collection)).exists) return;
  await qdrant.createCollection(collection, { vectors: { size: EMBEDDING_SIZE, distance: "Cosine" } });
  await qdrant.createPayloadIndex(collection, { field_name: "user", field_schema: "integer", wait: true });
  await qdrant.createPayloadIndex(collection, { field_name: "scope", field_schema: "keyword", wait: true });
}

export interface QuestionVector { id: number; userId: number; scope: string; vector: number[] }

/** How many questions are stored, so that they can be stored again after this database was emptied or replaced. */
export async function countQuestionVectors(): Promise<number> {
  await prepare();
  return (await qdrant.count(collection, { exact: true })).count;
}

export async function saveQuestionVectors(questions: QuestionVector[]) {
  await prepare();
  await qdrant.upsert(collection, { wait: true, points: questions.map(({ id, userId, scope, vector }) => ({ id, vector, payload: { user: userId, scope } })) });
}

export async function deleteQuestionVector(id: number) {
  await prepare();
  await qdrant.delete(collection, { wait: true, points: [id] });
}

export async function deleteQuestionVectors(userId: number) {
  await prepare();
  await qdrant.delete(collection, { wait: true, filter: { must: [{ key: "user", match: { value: userId } }] } });
}

/** The closest answered questions of this user with the same scope, best first. */
export async function similarQuestions(userId: number, vector: number[], scope: string, leastSimilarity: number): Promise<number[]> {
  await prepare();
  const { points } = await qdrant.query(collection, { query: vector, limit: 3, score_threshold: leastSimilarity, filter: { must: [{ key: "user", match: { value: userId } }, { key: "scope", match: { value: scope } }] } });
  return points.map((point) => Number(point.id));
}
