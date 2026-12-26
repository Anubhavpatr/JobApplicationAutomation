import { AccessInputSchema, AccountChangeSchema, AccountStateSchema, ConfirmSchema, EmailCheckSchema, NewAccountSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { signedIn } from "../../app/access.ts";
import * as service from "./accounts.service.ts";
import { deleteAccount } from "./delete-account.ts";

const idOf = (request: { params: unknown }) => z.object({ id: z.coerce.number().int().positive() }).parse(request.params).id;
const list = async () => ({ accounts: await service.listAccounts() });

export async function accountsAdminRoutes(app: FastifyInstance) {
  app.get("/users", list);
  app.post("/users", (request) => service.createAccount(signedIn(request).id, NewAccountSchema.parse(request.body)));
  app.put("/users/:id", async (request) => {
    const { name, email } = AccountChangeSchema.parse(request.body);
    await service.changeAccount(signedIn(request).id, idOf(request), name, email);
    return list();
  });
  app.put("/users/:id/state", async (request) => {
    await service.setEnabled(signedIn(request).id, idOf(request), AccountStateSchema.parse(request.body).enabled);
    return list();
  });
  app.post("/users/:id/access", (request) => service.resetAccess(signedIn(request).id, idOf(request), AccessInputSchema.parse(request.body).way));
  app.put("/users/:id/email-check", async (request) => {
    await service.setChecksEmail(signedIn(request).id, idOf(request), EmailCheckSchema.parse(request.body).checksEmail);
    return list();
  });
  app.post("/users/:id/delete", async (request) => {
    const { id: by } = signedIn(request);
    await service.confirmPassword(by, ConfirmSchema.parse(request.body).password);
    await deleteAccount(by, idOf(request));
    return list();
  });
  app.delete("/users/:id/sessions", async (request) => { await service.endAllSessions(signedIn(request).id, idOf(request)); return list(); });
}
