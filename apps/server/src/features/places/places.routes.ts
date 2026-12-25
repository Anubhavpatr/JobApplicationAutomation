import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { searchPlaces } from "./place-index.ts";

const Query = z.object({ search: z.string().max(100) });

export async function placesRoutes(app: FastifyInstance) {
  app.get("/places", async (request) => ({
    places: searchPlaces(Query.parse(request.query).search).map(({ key, label }) => ({ key, label })),
  }));
}
