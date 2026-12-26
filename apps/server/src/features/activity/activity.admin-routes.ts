import { ActivityQuerySchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { listActivity } from "./activity.service.ts";

export async function activityAdminRoutes(app: FastifyInstance) {
  app.get("/activity", (request) => listActivity(ActivityQuerySchema.parse(request.query)));
}
