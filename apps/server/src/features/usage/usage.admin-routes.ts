import { UsageQuerySchema, type Usage } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { readUsage } from "./usage.repository.ts";

export async function usageAdminRoutes(app: FastifyInstance) {
  app.get("/usage", async (request): Promise<Usage> => {
    const { days } = UsageQuerySchema.parse(request.query);
    return { days, ...(await readUsage(days)) };
  });
}
