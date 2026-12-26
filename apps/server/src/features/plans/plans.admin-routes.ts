import { GivenPlanSchema, PlanInputSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import * as service from "./plans.service.ts";

const idOf = (request: { params: unknown }) => z.object({ id: z.coerce.number().int().positive() }).parse(request.params).id;

export async function plansAdminRoutes(app: FastifyInstance) {
  app.get("/plans", () => service.getAdminPlans());
  app.put("/plans/:id", async (request) => { await service.savePlan(userOf(request), idOf(request), PlanInputSchema.parse(request.body)); return service.getAdminPlans(); });
  app.put("/users/:id/plan", async (request) => { await service.givePlan(userOf(request), idOf(request), GivenPlanSchema.parse(request.body).plan); return service.getAdminPlans(); });
}
