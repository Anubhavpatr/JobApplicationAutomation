import { SearchPreferencesSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import * as service from "./search.service.ts";

export async function searchRoutes(app: FastifyInstance) {
  app.get("/search", () => service.getSearchView());
  app.put("/search", async (request) => {
    await service.savePreferences(SearchPreferencesSchema.parse(request.body));
    return service.getSearchView();
  });
  app.post("/search/suggestions", async () => {
    await service.askForTitles({ fresh: true });
    return service.getSearchView();
  });
}
