import { existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError, z } from "zod";
import { environment } from "../config/environment.ts";
import { UserFacingError } from "../errors/user-facing-error.ts";
import { aiRoutes } from "../features/ai/ai.routes.ts";
import { applicationsRoutes } from "../features/applications/applications.routes.ts";
import { extensionRoutes } from "../features/extension/extension.routes.ts";
import { jobsRoutes } from "../features/jobs/jobs.routes.ts";
import { placesRoutes } from "../features/places/places.routes.ts";
import { profileRoutes } from "../features/profile/profile.routes.ts";
import { searchRoutes } from "../features/search-preferences/search.routes.ts";
import { settingsRoutes } from "../features/settings/settings.routes.ts";
import { sourcesRoutes } from "../features/sources/sources.routes.ts";
import { subscribe } from "../live-updates/live-updates.ts";
import { checkHealth } from "./health.ts";
import { isAllowedRequest } from "./request-guard.ts";

export async function createServer(): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: "warn" }, bodyLimit: 2 * 1024 * 1024 });

  app.addHook("onRequest", async (request, reply) => {
    // Another website could show the dashboard in a frame and trick the user into pressing its buttons. It frames its own PDFs.
    reply.header("content-security-policy", "frame-ancestors 'self'").header("x-frame-options", "SAMEORIGIN");
    if (!isAllowedRequest(request.headers, environment.port, request.headers.upgrade !== undefined)) {
      return reply.code(403).send({ error: "This request did not come from the dashboard." });
    }
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    if (error instanceof UserFacingError) return reply.code(error.status).send({ error: error.message });
    if (error instanceof ZodError) return reply.code(400).send({ error: z.prettifyError(error) });
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ error: error.message });
    request.log.error(error);
    return reply.code(500).send({ error: "Something went wrong in the backend. Its window shows the details." });
  });

  await app.register(websocket);
  await app.register(async (api) => {
    api.get("/health", checkHealth);
    api.get("/ws", { websocket: true }, (socket) => {
      const stop = subscribe((event) => socket.send(JSON.stringify(event)));
      socket.on("close", stop);
      socket.on("error", stop);
    });
    await api.register(settingsRoutes);
    await api.register(aiRoutes);
    await api.register(profileRoutes);
    await api.register(placesRoutes);
    await api.register(searchRoutes);
    await api.register(sourcesRoutes);
    await api.register(jobsRoutes);
    await api.register(applicationsRoutes);
    await api.register(extensionRoutes);
  }, { prefix: "/api" });

  if (existsSync(environment.dashboardFolder)) await app.register(fastifyStatic, { root: environment.dashboardFolder });
  return app;
}
