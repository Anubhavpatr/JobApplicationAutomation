import type { FastifyInstance } from "fastify";
import { newTrace, traced, type Context } from "../tracing/context.ts";
import { log } from "../tracing/logger.ts";
import { requestSeconds } from "../tracing/metrics.ts";

declare module "fastify" {
  interface FastifyRequest { tracing: Pick<Context, "trace" | "account"> }
}

/** Gives every request its tracing number, measures it, and logs how it ended. Must come before all other hooks. */
export function traceRequests(app: FastifyInstance) {
  app.decorateRequest("tracing", null as never);
  // Everything that runs until the reply takes the number over from the function called here.
  app.addHook("onRequest", (request, _reply, done) => {
    request.tracing = { trace: newTrace() };
    traced(request.tracing, done);
  });
  // Reading the body can lose it again, and now the account is known too.
  app.addHook("preValidation", (request, _reply, done) => traced({ ...request.tracing, account: request.account?.id }, done));
  app.addHook("onResponse", async (request, reply) => {
    const route = request.routeOptions.url ?? "unknown";
    const status = `${Math.floor(reply.statusCode / 100)}xx`;
    requestSeconds.observe({ method: request.method, route, status }, reply.elapsedTime / 1000);
    if (route === "/api/health") return;
    log.debug("Answered a request", { ...request.tracing, account: request.account?.id, method: request.method, route, status: reply.statusCode, durationMs: Math.round(reply.elapsedTime) });
  });
}
