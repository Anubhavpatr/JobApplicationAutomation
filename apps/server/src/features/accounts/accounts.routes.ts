import { AuthenticatorSetupSchema, CodeInputSchema, EmailChangeSchema, PasswordChangeSchema, SignInSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { signedIn } from "../../app/access.ts";
import { clearSessionCookie, setSessionCookie } from "../../app/session-cookie.ts";
import * as service from "./accounts.service.ts";

const DONE = { done: true } as const;

export async function signInRoutes(app: FastifyInstance) {
  app.post("/sign-in", async (request, reply) => {
    const { name, password } = SignInSchema.parse(request.body);
    const { token } = await service.signIn(name, password);
    setSessionCookie(reply, token);
    return service.getMe((await service.findSignedIn(token))!);
  });
}

/** For every signed-in account, users and admins alike. Some also work before the account is ready to use. */
export async function ownAccountRoutes(app: FastifyInstance) {
  app.get("/me", { config: { before: ["code", "password", "authenticator"] } }, (request) => service.getMe(signedIn(request)));
  app.post("/sign-in/code", { config: { before: ["code"] } }, async (request, reply) => {
    const token = await service.confirmSignIn(signedIn(request), CodeInputSchema.parse(request.body).code);
    setSessionCookie(reply, token);
    return service.getMe((await service.findSignedIn(token))!);
  });
  app.post("/sign-out", { config: { before: ["code", "password", "authenticator"] } }, async (request, reply) => {
    await service.signOut(signedIn(request));
    clearSessionCookie(reply);
    return DONE;
  });
  app.post("/sign-out/everywhere", async (request, reply) => {
    await service.signOutEverywhere(signedIn(request));
    clearSessionCookie(reply);
    return DONE;
  });
  app.put("/me/password", { config: { before: ["password"] } }, async (request) => {
    const { current, password } = PasswordChangeSchema.parse(request.body);
    await service.changePassword(signedIn(request), current, password);
    return DONE;
  });
  app.put("/me/email", async (request) => {
    const { email, password } = EmailChangeSchema.parse(request.body);
    await service.changeOwnEmail(signedIn(request), email, password);
    return service.getMe(signedIn(request));
  });
  app.post("/me/authenticator", { config: { before: ["authenticator"] } }, async (request) => AuthenticatorSetupSchema.parse(await service.startAuthenticator(signedIn(request))));
  app.put("/me/authenticator", { config: { before: ["authenticator"] } }, async (request) => {
    await service.finishAuthenticator(signedIn(request), CodeInputSchema.parse(request.body).code);
    return DONE;
  });
}
