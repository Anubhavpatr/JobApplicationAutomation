import type { FastifyInstance } from "fastify";
import { userOf } from "../../app/access.ts";
import * as service from "./ai.service.ts";

export async function aiRoutes(app: FastifyInstance) {
  app.get("/ai/reuse", (request) => service.getReuse(userOf(request)));
  app.delete("/ai/reuse", async (request) => {
    await service.clearStoredAnswers(userOf(request));
    return service.getReuse(userOf(request));
  });
}
