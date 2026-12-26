import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import * as service from "./steps.service.ts";

export async function stepsRoutes(app: FastifyInstance) {
  app.get("/steps/:id", (request) => service.getStep(userOf(request), z.object({ id: z.coerce.number().int().positive() }).parse(request.params).id));
}
