import { QdrantClient } from "@qdrant/js-client-rest";
import { environment } from "../../config/environment.ts";

export const qdrant = new QdrantClient({ url: environment.qdrantUrl, checkCompatibility: false, timeout: 10_000 });
