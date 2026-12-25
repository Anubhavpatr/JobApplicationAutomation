import { JobQuerySchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import * as service from "./jobs.service.ts";

const JobParams = z.object({ id: z.coerce.number().int().positive() });

export async function jobsRoutes(app: FastifyInstance) {
  app.get("/jobs", (request) => service.listJobs(JobQuerySchema.parse(request.query)));
  app.get("/jobs/places", () => service.listJobPlaces());
  app.get("/jobs/:id", (request) => service.getJob(JobParams.parse(request.params).id));
}
