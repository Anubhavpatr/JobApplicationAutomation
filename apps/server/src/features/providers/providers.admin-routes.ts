import { ModelOrderSchema, OwnKeyInputSchema, SharedProviderIdSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { signedIn } from "../../app/access.ts";
import { confirmPassword } from "../accounts/accounts.service.ts";
import * as service from "./providers.service.ts";

const providerOf = (request: { params: unknown }) => z.object({ provider: SharedProviderIdSchema }).parse(request.params).provider;

export async function providersAdminRoutes(app: FastifyInstance) {
  app.get("/providers", () => service.getAdminView());
  app.put("/providers/keys/:provider", async (request) => {
    const { key, password } = OwnKeyInputSchema.parse(request.body);
    const provider = providerOf(request);
    const { id } = signedIn(request);
    await confirmPassword(id, password);
    await service.saveSharedKey(id, provider, key);
    return service.getAdminView();
  });
  app.delete("/providers/keys/:provider", async (request) => {
    await service.removeSharedKey(signedIn(request).id, providerOf(request));
    return service.getAdminView();
  });
  app.put("/models", async (request) => {
    await service.saveModels(signedIn(request).id, ModelOrderSchema.parse(request.body).models);
    return service.getAdminView();
  });
}
