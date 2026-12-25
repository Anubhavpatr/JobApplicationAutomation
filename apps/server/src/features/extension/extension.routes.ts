import { PageQuerySchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { getFormFor, matchPage } from "./extension.service.ts";

export async function extensionRoutes(app: FastifyInstance) {
  app.get("/extension/match", (request) => matchPage(PageQuerySchema.parse(request.query).url));
  app.get("/extension/form", (request) => getFormFor(PageQuerySchema.parse(request.query).url));
}
