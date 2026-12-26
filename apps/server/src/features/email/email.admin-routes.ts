import { EmailSettingsInputSchema, TestEmailSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { signedIn } from "../../app/access.ts";
import * as service from "./email.service.ts";

export async function emailAdminRoutes(app: FastifyInstance) {
  app.get("/email", service.getEmailView);
  app.put("/email", async (request) => {
    const { settings, password } = EmailSettingsInputSchema.parse(request.body);
    await service.saveEmailSettings(signedIn(request).id, settings, password);
    return service.getEmailView();
  });
  app.delete("/email", async (request) => { await service.removeEmailSettings(signedIn(request).id); return service.getEmailView(); });
  app.post("/email/test", async (request) => { await service.sendTestEmail(TestEmailSchema.parse(request.body).to); return { done: true }; });
}
