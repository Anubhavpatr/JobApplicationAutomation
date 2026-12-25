import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { QdrantClient } from "@qdrant/js-client-rest";
import type { Resume } from "@jobpilot/shared";
import { config, dataPath } from "./config.ts";

env.cacheDir = dataPath("models");
export const qdrant = new QdrantClient({ url: config.qdrantUrl, checkCompatibility: false });
const SIZE = 384;
export const COLLECTIONS = { jobs: "jobs", questions: "questions", resume: "resume" } as const;

export async function initVectors() {
  for (const name of Object.values(COLLECTIONS)) {
    if (!(await qdrant.collectionExists(name)).exists) await qdrant.createCollection(name, { vectors: { size: SIZE, distance: "Cosine" } });
  }
}

let model: Promise<FeatureExtractionPipeline> | undefined;
/** Embeds text on this machine; nothing is sent anywhere. The model downloads once, on first use. */
export async function embed(texts: string[]): Promise<number[][]> {
  model ??= pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8" }) as Promise<FeatureExtractionPipeline>;
  model.catch(() => { model = undefined; });
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 16) {
    const t = await (await model)(texts.slice(i, i + 16), { pooling: "mean", normalize: true });
    out.push(...(t.tolist() as number[][]));
  }
  return out;
}

export function resumeChunks(r: Resume): string[] {
  return [
    r.summary, r.skills.length ? `Skills: ${r.skills.join(", ")}` : "",
    ...r.experience.flatMap((e) => {
      const head = `${e.title} at ${e.company} (${e.start} to ${e.end || "present"})`;
      return e.bullets.length ? e.bullets.map((b) => `${head}: ${b}`) : [head];
    }),
    ...r.projects.map((p) => `Project ${p.name}: ${p.bullets.join(" ")}`),
    ...r.education.map((e) => `Education: ${e.degree}, ${e.school} (${e.start} to ${e.end}) ${e.details}`),
    ...r.certifications.map((c) => `Certification: ${c}`),
  ].map((s) => s.trim()).filter(Boolean);
}

export async function indexResume(r: Resume) {
  await qdrant.deleteCollection(COLLECTIONS.resume);
  await initVectors();
  const chunks = resumeChunks(r);
  if (!chunks.length) return;
  const vectors = await embed(chunks);
  await qdrant.upsert(COLLECTIONS.resume, { wait: true, points: chunks.map((text, i) => ({ id: i + 1, vector: vectors[i], payload: { text } })) });
}

export async function resumePassages(vector: number[], limit = 4): Promise<string[]> {
  const r = await qdrant.query(COLLECTIONS.resume, { query: vector, limit, with_payload: true });
  return r.points.map((p) => String(p.payload?.text ?? ""));
}

export async function indexQuestion(id: number, norm: string, scope: string) {
  const [vector] = await embed([norm]);
  await qdrant.upsert(COLLECTIONS.questions, { wait: true, points: [{ id, vector, payload: { scope } }] });
}

export async function similarQuestions(vector: number[], scopes: string[], min: number) {
  const r = await qdrant.query(COLLECTIONS.questions, {
    query: vector, limit: 3, score_threshold: min, filter: { must: [{ key: "scope", match: { any: scopes } }] },
  });
  return r.points.map((p) => ({ id: Number(p.id), score: p.score }));
}
