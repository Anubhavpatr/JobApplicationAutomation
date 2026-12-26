import { SearchPreferencesSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { userOf } from "../../app/access.ts";
import * as service from "./search.service.ts";

export async function searchRoutes(app: FastifyInstance) {
  app.get("/search", (request) => service.getSearchView(userOf(request)));
  app.put("/search", async (request) => {
    await service.savePreferences(userOf(request), SearchPreferencesSchema.parse(request.body));
    return service.getSearchView(userOf(request));
  });
  app.post("/search/suggestions", async (request) => {
    await service.askForTitles(userOf(request), { fresh: true });
    return service.getSearchView(userOf(request));
  });
}
