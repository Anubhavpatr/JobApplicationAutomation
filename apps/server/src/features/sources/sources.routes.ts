import { AddSourceSchema, ToggleSourceSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import * as service from "./sources.service.ts";

const SourceParams = z.object({ id: z.coerce.number().int().positive() });

export async function sourcesRoutes(app: FastifyInstance) {
  app.get("/sources", () => service.getSourcesView());
  app.post("/sources", async (request) => {
    await service.addSource(AddSourceSchema.parse(request.body).url);
    return service.getSourcesView();
  });
  app.put("/sources/:id", async (request) => {
    await service.setSourceEnabled(SourceParams.parse(request.params).id, ToggleSourceSchema.parse(request.body).enabled);
    return service.getSourcesView();
  });
  // Checking takes minutes, so the reply does not wait for it. Live updates report the progress.
  app.post("/sources/check", async () => {
    service.checkAllSources().catch((error) => console.error("Checking job boards failed:", error));
    return { started: true };
  });
}
