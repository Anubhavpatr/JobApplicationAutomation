import { AddSourceSchema, ToggleSourceSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import * as service from "./sources.service.ts";
import { log } from "../../tracing/logger.ts";

const SourceParams = z.object({ id: z.coerce.number().int().positive() });

export async function sourcesRoutes(app: FastifyInstance) {
  app.get("/sources", (request) => service.getSourcesView(userOf(request)));
  app.post("/sources", async (request) => {
    await service.addSource(userOf(request), AddSourceSchema.parse(request.body).url);
    return service.getSourcesView(userOf(request));
  });
  app.put("/sources/:id", async (request) => {
    await service.setSourceEnabled(userOf(request), SourceParams.parse(request.params).id, ToggleSourceSchema.parse(request.body).enabled);
    return service.getSourcesView(userOf(request));
  });
  // Checking takes minutes, so the reply does not wait for it. Live updates report the progress.
  app.post("/sources/check", async () => {
    service.checkAllSources().catch((error) => log.error("Checking job boards failed", {}, error));
    return { started: true };
  });
}
