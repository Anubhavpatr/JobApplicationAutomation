import { existsSync } from "node:fs";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import { SESSION_ENDED } from "@jobpilot/contracts";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError, z } from "zod";
import { environment } from "../config/environment.ts";
import { UserFacingError } from "../errors/user-facing-error.ts";
import { accountsAdminRoutes } from "../features/accounts/accounts.admin-routes.ts";
import { ownAccountRoutes, signInRoutes } from "../features/accounts/accounts.routes.ts";
import { activityAdminRoutes } from "../features/activity/activity.admin-routes.ts";
import { aiRoutes } from "../features/ai/ai.routes.ts";
import { answerHelpRoutes } from "../features/answer-help/answer-help.routes.ts";
import { applicationsRoutes } from "../features/applications/applications.routes.ts";
import { emailAdminRoutes } from "../features/email/email.admin-routes.ts";
import { connectExtensionRoutes, extensionRoutes } from "../features/extension/extension.routes.ts";
import { jobsRoutes } from "../features/jobs/jobs.routes.ts";
import { placesRoutes } from "../features/places/places.routes.ts";
import { paymentMessagesRoutes } from "../features/plans/payment-messages.routes.ts";
import { plansAdminRoutes } from "../features/plans/plans.admin-routes.ts";
import { plansRoutes } from "../features/plans/plans.routes.ts";
import { profileRoutes } from "../features/profile/profile.routes.ts";
import { providersAdminRoutes } from "../features/providers/providers.admin-routes.ts";
import { providersRoutes } from "../features/providers/providers.routes.ts";
import { searchRoutes } from "../features/search-preferences/search.routes.ts";
import { settingsRoutes } from "../features/settings/settings.routes.ts";
import { systemSettingsRoutes } from "../features/settings/system-settings.routes.ts";
import { sourcesRoutes } from "../features/sources/sources.routes.ts";
import { stepsAdminRoutes } from "../features/steps/steps.admin-routes.ts";
import { stepsRoutes } from "../features/steps/steps.routes.ts";
import { usageAdminRoutes } from "../features/usage/usage.admin-routes.ts";
import { onSessionEnd, startLiveUpdates, stopLiveUpdates, subscribe } from "../live-updates/live-updates.ts";
import { log } from "../tracing/logger.ts";
import { guardEndpoints, inGroup, signedIn } from "./access.ts";
import { checkHealth } from "./health.ts";
import { prepareRateLimits } from "./rate-limits.ts";
import { isAllowedRequest } from "./request-guard.ts";
import { traceRequests } from "./trace-requests.ts";

export async function createServer(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 2 * 1024 * 1024 });

  traceRequests(app);
  app.addHook("onRequest", async (request, reply) => {
    // Another website could show the dashboard in a frame and trick the user into pressing its buttons. It frames its own PDFs.
    reply.header("content-security-policy", "frame-ancestors 'self'").header("x-frame-options", "SAMEORIGIN");
    if (!isAllowedRequest(request.headers, environment.port, request.headers.upgrade !== undefined, environment.publicUrl)) {
      return reply.code(403).send({ error: "This request did not come from the dashboard." });
    }
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const { trace } = request.tracing;
    if (error instanceof UserFacingError) return reply.code(error.status).send({ error: error.message, trace });
    if (error instanceof ZodError) return reply.code(400).send({ error: z.prettifyError(error) });
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ error: error.message });
    log.error("A request failed", { method: request.method, route: request.routeOptions.url }, error);
    return reply.code(500).send({ error: "Something went wrong in the backend.", trace });
  });

  await startLiveUpdates();
  app.addHook("onClose", stopLiveUpdates);
  await app.register(cookie);
  // A browser accepts the connection only if the backend names one of the protocols it offered.
  await app.register(websocket, { options: { handleProtocols: () => PROTOCOL } });
  guardEndpoints(app, await prepareRateLimits(app));
  await app.register(async (api) => {
    await api.register(inGroup("public", async (open) => { open.get("/health", checkHealth); }, signInRoutes, connectExtensionRoutes, paymentMessagesRoutes));
    await api.register(inGroup("account", ownAccountRoutes, liveUpdateRoutes));
    await api.register(inGroup("user", settingsRoutes, providersRoutes, aiRoutes, profileRoutes, placesRoutes, searchRoutes, sourcesRoutes, jobsRoutes, applicationsRoutes, stepsRoutes, extensionRoutes, answerHelpRoutes, plansRoutes));
    await api.register(inGroup("admin", accountsAdminRoutes, emailAdminRoutes, activityAdminRoutes, systemSettingsRoutes, stepsAdminRoutes, plansAdminRoutes, providersAdminRoutes, usageAdminRoutes), { prefix: "/admin" });
  }, { prefix: "/api" });

  // The files of the dashboard and the admin area contain no data, so everyone may load them. The data behind them is guarded above.
  if (existsSync(environment.dashboardFolder)) {
    await app.register(inGroup("public", async (files) => {
      await files.register(fastifyStatic, { root: environment.dashboardFolder });
      files.get("/admin", (_, reply) => reply.sendFile("admin.html"));
    }));
  }
  return app;
}

const PROTOCOL = "jobpilot";

/** Each account hears only about its own data and about what concerns everyone. */
async function liveUpdateRoutes(app: FastifyInstance) {
  app.get("/ws", { websocket: true, config: { extension: true } }, (socket, request) => {
    const { id, sessionId } = signedIn(request);
    const stops = [
      subscribe((event, user) => { if (user === null || user === id) socket.send(JSON.stringify(event)); }),
      onSessionEnd((ended) => { if (ended.includes(sessionId)) socket.close(SESSION_ENDED, "The session has ended"); }),
    ];
    const stop = () => { for (const end of stops) end(); };
    socket.on("close", stop);
    socket.on("error", stop);
  });
}
