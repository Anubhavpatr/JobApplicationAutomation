import { ProviderChoiceSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { userOf } from "../../app/access.ts";
import * as service from "./providers.service.ts";

export async function providersRoutes(app: FastifyInstance) {
  app.get("/providers", (request) => service.getProvidersView(userOf(request)));
  app.put("/providers/choice", async (request) => {
    await service.chooseProvider(userOf(request), ProviderChoiceSchema.parse(request.body));
    return service.getProvidersView(userOf(request));
  });
}
