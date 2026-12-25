import type { FastifyInstance } from "fastify";
import * as service from "./ai.service.ts";

export async function aiRoutes(app: FastifyInstance) {
  app.get("/ai/reuse", () => service.getReuse());
  app.delete("/ai/reuse", async () => {
    await service.clearStoredAnswers();
    return service.getReuse();
  });
}
