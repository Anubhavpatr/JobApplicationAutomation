import path from "node:path";
import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { environment } from "../../config/environment.ts";
import { callService } from "../../tracing/call-service.ts";

export const EMBEDDING_SIZE = 384;
const BATCH = 16;
const LOAD_TIMEOUT_MS = 10 * 60_000; // the first time it is a download
env.cacheDir = path.join(environment.dataFolder, "models");

let loading: Promise<FeatureExtractionPipeline> | undefined;
function load() {
  loading ??= callService({ service: "language model", operation: "load", timeoutMs: LOAD_TIMEOUT_MS }, () => pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8" }) as Promise<FeatureExtractionPipeline>)
    .catch((error) => { loading = undefined; throw error; }); // so a failed download can be tried again
  return loading;
}

/** Runs on this computer, so no text leaves it. The model itself is downloaded once, on first use. */
export async function embed(texts: string[]): Promise<number[][]> {
  const model = await load();
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += BATCH) {
    const output = await model(texts.slice(start, start + BATCH), { pooling: "mean", normalize: true });
    vectors.push(...(output.tolist() as number[][]));
  }
  return vectors;
}
