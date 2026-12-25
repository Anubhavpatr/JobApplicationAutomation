import { z } from "zod";
import { fetchListing } from "../fetch-listing.ts";
import type { JobBoard } from "../job-board.ts";

const Listing = z.object({ jobs: z.array(z.object({
  id: z.string(), title: z.string(), jobUrl: z.string(), applyUrl: z.string(), location: z.string().nullish(), isListed: z.boolean().nullish(),
  isRemote: z.boolean().nullish(), publishedAt: z.string().nullish(), descriptionPlain: z.string().nullish(),
  secondaryLocations: z.array(z.object({ location: z.string().nullish() })).nullish(),
})) });

export const ashby: JobBoard = {
  recognise(url) {
    const [first] = url.pathname.split("/").filter(Boolean);
    return url.hostname === "jobs.ashbyhq.com" && first ? decodeURIComponent(first) : null;
  },
  recogniseJob(url) {
    const companyId = ashby.recognise(url);
    const jobId = url.pathname.split("/").filter(Boolean)[1];
    return companyId && jobId ? { companyId, jobId } : null;
  },
  async list(companyId) {
    const { jobs } = await fetchListing(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(companyId)}`, Listing);
    return {
      jobs: jobs.filter((job) => job.isListed !== false).map((job) => {
        const location = [job.location, ...(job.secondaryLocations ?? []).map((other) => other.location)].filter(Boolean).join("; ");
        return {
          externalId: job.id, title: job.title.trim(), location, remote: job.isRemote === true || /\bremote\b/i.test(location),
          url: job.jobUrl, formUrl: job.applyUrl, description: job.descriptionPlain?.trim() ?? "", publishedAt: job.publishedAt ?? null,
        };
      }),
    };
  },
};
