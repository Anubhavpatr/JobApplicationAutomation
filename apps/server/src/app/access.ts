import type { Me } from "@jobpilot/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { findSignedIn, type SignedIn } from "../features/accounts/accounts.service.ts";
import { recordActivity } from "../features/activity/activity.service.ts";
import { readToken } from "./session-cookie.ts";

/** Who may use an endpoint. "account" is any signed-in account, "user" and "admin" only that kind. */
export type Access = "public" | "account" | "user" | "admin";
type Unfinished = NonNullable<Me["next"]>;

declare module "fastify" {
  interface FastifyRequest { account?: SignedIn }
  interface FastifyContextConfig {
    access?: Access;
    /** Unfinished sign-ins that may already use this endpoint. All others have to finish first. */
    before?: Unfinished[];
    /** Whether the browser extension needs it. Its connection reaches nothing else. */
    extension?: boolean;
  }
  interface FastifyInstance { endpoints: { method: string; url: string; access: Access }[] }
}

const WHAT_IS_MISSING: Record<Unfinished, string> = {
  code: "Enter the code from your authenticator app first.", password: "Replace your temporary password first.", authenticator: "Set up your authenticator app first.",
};

/** The decision for one request, or nothing if it is allowed. Whatever is not clearly allowed is refused. */
export function refusal(access: Access | undefined, { before = [], extension = false }: { before?: Unfinished[]; extension?: boolean }, account: Pick<SignedIn, "role" | "kind" | "next"> | undefined): { status: 401 | 403; error: string } | undefined {
  if (access === "public") return undefined;
  if (!account) return { status: 401, error: "Sign in first." };
  if (account.next && !before.includes(account.next)) return { status: 403, error: WHAT_IS_MISSING[account.next] };
  if (account.kind === "extension" && !extension) return { status: 403, error: "The extension cannot do this. Use the dashboard." };
  if (access === "account" || access === account.role) return undefined;
  return { status: 403, error: access === "admin" ? "Only an admin can do this." : "Admin accounts have no applications of their own. Sign in with a user account." };
}

/** Prepares the server: every request is decided here, and it does not start if an endpoint is in no group. */
export function guardEndpoints(app: FastifyInstance, secondsToWait: (request: FastifyRequest) => Promise<number | undefined>) {
  const forgotten: string[] = [];
  const routes: { method: unknown; url: string; config?: { access?: Access } }[] = [];
  app.decorate("endpoints", []);
  app.decorateRequest("account", undefined);
  app.addHook("onRoute", (route) => { routes.push(route); });
  app.addHook("onReady", async () => {
    for (const { method, url, config } of routes) {
      if (!config?.access) forgotten.push(`${String(method)} ${url}`);
      else for (const one of [method].flat()) app.endpoints.push({ method: String(one), url, access: config.access });
    }
    if (forgotten.length) throw new Error(`These endpoints have no access group: ${forgotten.join(", ")}`);
  });
  app.addHook("onRequest", async (request, reply) => {
    if (request.is404) return;
    const { access, ...options } = request.routeOptions.config;
    const token = access === "public" ? undefined : readToken(request);
    request.account = token ? await findSignedIn(token) : undefined;
    const wait = await secondsToWait(request);
    if (wait) return reply.code(429).header("retry-after", wait).send({ error: `Too many requests. Try again in ${wait} seconds.` });
    const refused = refusal(access, options, request.account);
    if (!refused) return;
    if (request.account && refused.status === 403 && !request.account.next) await recordActivity("access refused", { by: request.account.id, detail: `${request.method} ${request.routeOptions.url}` });
    return reply.code(refused.status).send({ error: refused.error });
  });
}

/** Registers routes in a group. */
export const inGroup = (access: Access, ...plugins: ((app: FastifyInstance) => Promise<void>)[]) => async (app: FastifyInstance) => {
  app.addHook("onRoute", (route) => { route.config = { ...route.config, access }; });
  for (const plugin of plugins) await plugin(app);
};

export function signedIn(request: FastifyRequest): SignedIn {
  if (!request.account) throw new Error("This endpoint is public, so nobody is signed in");
  return request.account;
}
/** The user whose data this request concerns. Every service takes it as its first argument. */
export const userOf = (request: FastifyRequest): number => signedIn(request).id;
