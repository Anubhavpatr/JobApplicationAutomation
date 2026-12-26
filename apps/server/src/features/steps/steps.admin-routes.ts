import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { signedIn } from "../../app/access.ts";
import { recordActivity } from "../activity/activity.service.ts";
import { retryStep } from "../applications/applications.service.ts";
import { listFailedSteps } from "./steps.service.ts";

/** Failed work of everyone. Shows the kind of work and error, never its content. */
export async function stepsAdminRoutes(app: FastifyInstance) {
  app.get("/steps/failed", listFailedSteps);
  app.post("/steps/:id/retry", async (request) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    await retryStep(id);
    await recordActivity("step started again", { by: signedIn(request).id, detail: String(id) });
    return listFailedSteps();
  });
}
