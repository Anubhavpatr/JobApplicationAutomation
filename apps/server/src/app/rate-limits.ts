import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { environment } from "../config/environment.ts";
import { limitCount } from "../tracing/metrics.ts";

declare module "fastify" {
  interface FastifyContextConfig { /** Whether it sends a request to the AI, or starts one. */ ai?: boolean; /** For Stripe, whose messages can come in large numbers and carry a signature. */ unlimited?: boolean }
}

/** Limits per minute (SEC-4), counted in this program, so they need no other service. Returns how many seconds to wait, or nothing. */
export async function prepareRateLimits(app: FastifyInstance): Promise<(request: FastifyRequest) => Promise<number | undefined>> {
  await app.register(rateLimit, { global: false });
  const { visitorsPerMinute, usersPerMinute, aiPerMinute } = environment.limits;
  const perMinute = (name: string, max: number, keyGenerator: (request: FastifyRequest) => string) => {
    const check = app.createRateLimit({ max, timeWindow: 60_000, keyGenerator });
    return async (request: FastifyRequest) => {
      const result = await check(request);
      if (result.isAllowed || !result.isExceeded) return undefined;
      limitCount.inc({ limit: name });
      return result.ttlInSeconds;
    };
  };
  const visitors = perMinute("visitor", visitorsPerMinute, ({ ip }) => `visitor ${ip}`);
  const users = perMinute("user", usersPerMinute, ({ account }) => `user ${account!.id}`);
  const ai = perMinute("ai", aiPerMinute, ({ account }) => `ai ${account!.id}`);
  return async (request) => {
    if (request.routeOptions.config.unlimited) return undefined;
    // The dashboard's own files hold no data. A page needs several, so they do not count.
    if (!request.account) return request.url.startsWith("/api/") ? visitors(request) : undefined;
    return (await users(request)) ?? (request.routeOptions.config.ai ? ai(request) : undefined);
  };
}
