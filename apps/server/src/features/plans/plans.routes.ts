import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import * as service from "./plans.service.ts";

export async function plansRoutes(app: FastifyInstance) {
  app.get("/plans", (request) => service.getPlans(userOf(request)));
  app.get("/allowance", (request) => service.getAllowance(userOf(request)));
  app.post("/plans/:id/pay", async (request) => ({ url: await service.startPayment(userOf(request), z.object({ id: z.coerce.number().int().positive() }).parse(request.params).id) }));
  app.post("/plans/manage", async (request) => ({ url: await service.managePlan(userOf(request)) }));
}
