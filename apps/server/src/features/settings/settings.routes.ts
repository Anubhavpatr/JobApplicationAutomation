import { KeyInputSchema, ProviderIdSchema, SettingsSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import * as service from "./settings.service.ts";

const ProviderParams = z.object({ provider: ProviderIdSchema });

export async function settingsRoutes(app: FastifyInstance) {
  app.get("/settings", () => service.getSettingsView());
  app.put("/settings", async (request) => {
    await service.saveSettings(SettingsSchema.parse(request.body));
    return service.getSettingsView();
  });
  app.put("/settings/keys/:provider", async (request) => {
    await service.saveKey(ProviderParams.parse(request.params).provider, KeyInputSchema.parse(request.body).key);
    return service.getSettingsView();
  });
  app.delete("/settings/keys/:provider", async (request) => {
    await service.removeKey(ProviderParams.parse(request.params).provider);
    return service.getSettingsView();
  });
  app.get("/settings/models/:provider", async (request) => ({
    models: await service.listModels(ProviderParams.parse(request.params).provider),
  }));
}
