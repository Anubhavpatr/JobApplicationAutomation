import { OwnKeyInputSchema, ProviderIdSchema, SettingsSchema, type SettingsView } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import { confirmPassword } from "../accounts/accounts.service.ts";
import * as providers from "../providers/providers.service.ts";
import * as service from "./settings.service.ts";

const viewOf = async (userId: number): Promise<SettingsView> => ({ settings: await service.getSettings(userId), keys: await providers.keySources(userId) });
const providerOf = (request: { params: unknown }) => z.object({ provider: ProviderIdSchema }).parse(request.params).provider;

export async function settingsRoutes(app: FastifyInstance) {
  app.get("/settings", (request) => viewOf(userOf(request)));
  app.put("/settings", async (request) => {
    const [user, settings] = [userOf(request), SettingsSchema.parse(request.body)];
    const { customBaseUrl } = await service.getSettings(user);
    await service.saveSettings(user, settings);
    if (settings.customBaseUrl !== customBaseUrl) await providers.customAddressChanged(user);
    return viewOf(userOf(request));
  });
  app.put("/settings/keys/:provider", async (request) => {
    const { key, password } = OwnKeyInputSchema.parse(request.body);
    const provider = providerOf(request);
    await confirmPassword(userOf(request), password);
    await providers.saveOwnKey(userOf(request), provider, key);
    return viewOf(userOf(request));
  });
  app.delete("/settings/keys/:provider", async (request) => {
    await providers.removeOwnKey(userOf(request), providerOf(request));
    return viewOf(userOf(request));
  });
  app.get("/settings/models/:provider", async (request) => ({ models: await providers.listModels(userOf(request), providerOf(request)) }));
}
