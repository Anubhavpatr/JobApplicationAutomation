import { z } from "zod";
import { ApplicationStateSchema } from "../applications/applications.ts";
import { PlaceSchema } from "../places/places.ts";
import { JobBoardIdSchema } from "../sources/sources.ts";

export const JobSchema = z.object({
  id: z.number(), board: JobBoardIdSchema, company: z.string(), title: z.string(), location: z.string(), remote: z.boolean(),
  url: z.string(), publishedAt: z.string().nullable(), score: z.number().nullable(),
  matchedSkills: z.array(z.string()), missingSkills: z.array(z.string()),
  applicationId: z.number().nullable(), applicationState: ApplicationStateSchema.nullable(),
});
export type Job = z.infer<typeof JobSchema>;
export const JobDetailSchema = JobSchema.extend({ description: z.string(), closed: z.boolean() });

export const JOBS_PER_PAGE = 25;
export const JobListSchema = z.object({
  total: z.number(), unscored: z.number(), jobs: z.array(JobSchema),
  /** Why jobs could not be scored, if something went wrong. */
  problem: z.string().nullable(),
});
export type JobList = z.infer<typeof JobListSchema>;
export const JobQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  search: z.string().trim().max(100).default(""),
});
export type JobQuery = z.infer<typeof JobQuerySchema>;
export type JobDetail = z.infer<typeof JobDetailSchema>;

/** Places named in the stored jobs, with the number of jobs in each. */
export const JobPlacesSchema = z.object({ places: z.array(PlaceSchema.extend({ jobs: z.number() })) });
export type JobPlaces = z.infer<typeof JobPlacesSchema>;
