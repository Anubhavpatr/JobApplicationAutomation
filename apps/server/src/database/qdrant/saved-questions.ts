import { environment } from "../../config/environment.ts";
import { EMBEDDING_SIZE } from "../../integrations/embeddings/embeddings.ts";
import { qdrant } from "./connection.ts";

const collection = `${environment.vectorPrefix}questions`;

let preparing: Promise<void> | undefined;
/** Workers ask at the same moment, and only one of them can create the collection. */
function prepare() {
  preparing ??= createIfMissing().finally(() => { preparing = undefined; });
  return preparing;
}

async function createIfMissing() {
  if ((await qdrant.collectionExists(collection)).exists) return;
  await qdrant.createCollection(collection, { vectors: { size: EMBEDDING_SIZE, distance: "Cosine" } });
  await qdrant.createPayloadIndex(collection, { field_name: "scope", field_schema: "keyword", wait: true });
}

export async function saveQuestionVector(id: number, scope: string, vector: number[]) {
  await prepare();
  await qdrant.upsert(collection, { wait: true, points: [{ id, vector, payload: { scope } }] });
}

export async function deleteQuestionVector(id: number) {
  await prepare();
  await qdrant.delete(collection, { wait: true, points: [id] });
}

/** The closest answered questions with the same scope, best first. */
export async function similarQuestions(vector: number[], scope: string, leastSimilarity: number): Promise<number[]> {
  await prepare();
  const { points } = await qdrant.query(collection, { query: vector, limit: 3, score_threshold: leastSimilarity, filter: { must: [{ key: "scope", match: { value: scope } }] } });
  return points.map((point) => Number(point.id));
}
