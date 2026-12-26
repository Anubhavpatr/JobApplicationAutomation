import { SystemSettingsSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { signedIn } from "../../app/access.ts";
import * as service from "./system-settings.service.ts";

export async function systemSettingsRoutes(app: FastifyInstance) {
  app.get("/system", () => service.getSystemSettings());
  app.put("/system", async (request) => {
    await service.saveSystemSettings(signedIn(request).id, SystemSettingsSchema.parse(request.body));
    return service.getSystemSettings();
  });
}
