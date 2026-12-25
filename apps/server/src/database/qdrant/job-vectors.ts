import { environment } from "../../config/environment.ts";
import { EMBEDDING_SIZE } from "../../integrations/embeddings/embeddings.ts";
import { qdrant } from "./connection.ts";

const collection = `${environment.vectorPrefix}jobs`;

export async function prepareJobVectors() {
  if (!(await qdrant.collectionExists(collection)).exists) {
    await qdrant.createCollection(collection, { vectors: { size: EMBEDDING_SIZE, distance: "Cosine" } });
  }
}

export async function saveJobVectors(jobs: { id: number; vector: number[] }[]) {
  await qdrant.upsert(collection, { wait: true, points: jobs });
}

/** Cosine similarity of each job to the given vector. Jobs without a stored vector are left out. */
export async function compareJobs(vector: number[], ids: number[]): Promise<Map<number, number>> {
  const { points } = await qdrant.query(collection, { query: vector, limit: ids.length, filter: { must: [{ has_id: ids }] } });
  return new Map(points.map((point) => [Number(point.id), point.score]));
}
