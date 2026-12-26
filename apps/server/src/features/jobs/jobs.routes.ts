import { JobQuerySchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import * as service from "./jobs.service.ts";

const JobParams = z.object({ id: z.coerce.number().int().positive() });

export async function jobsRoutes(app: FastifyInstance) {
  app.get("/jobs", (request) => service.listJobs(userOf(request), JobQuerySchema.parse(request.query)));
  app.get("/jobs/places", (request) => service.listJobPlaces(userOf(request)));
  app.get("/jobs/:id", (request) => service.getJob(userOf(request), JobParams.parse(request.params).id));
}
