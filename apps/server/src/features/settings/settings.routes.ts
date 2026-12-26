import { OwnKeyInputSchema, ProviderIdSchema, SettingsSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import { confirmPassword } from "../accounts/accounts.service.ts";
import * as service from "./settings.service.ts";

const providerOf = (request: { params: unknown }) => z.object({ provider: ProviderIdSchema }).parse(request.params).provider;

export async function settingsRoutes(app: FastifyInstance) {
  app.get("/settings", (request) => service.getSettingsView(userOf(request)));
  app.put("/settings", async (request) => {
    await service.saveSettings(userOf(request), SettingsSchema.parse(request.body));
    return service.getSettingsView(userOf(request));
  });
  app.put("/settings/keys/:provider", async (request) => {
    const { key, password } = OwnKeyInputSchema.parse(request.body);
    const provider = providerOf(request);
    await confirmPassword(userOf(request), password);
    await service.saveKey(userOf(request), provider, key);
    return service.getSettingsView(userOf(request));
  });
  app.delete("/settings/keys/:provider", async (request) => {
    await service.removeKey(userOf(request), providerOf(request));
    return service.getSettingsView(userOf(request));
  });
  app.get("/settings/models/:provider", async (request) => ({ models: await service.listModels(userOf(request), providerOf(request)) }));
}
