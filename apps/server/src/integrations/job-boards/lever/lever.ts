import { z } from "zod";
import { fetchListing } from "../fetch-listing.ts";
import { htmlToText } from "../html-to-text.ts";
import type { JobBoard } from "../job-board.ts";

const Listing = z.array(z.object({
  id: z.string(), text: z.string(), hostedUrl: z.string(), applyUrl: z.string(), createdAt: z.number().nullish(), workplaceType: z.string().nullish(),
  categories: z.object({ location: z.string().nullish(), allLocations: z.array(z.string()).nullish() }).nullish(),
  descriptionPlain: z.string().nullish(), additionalPlain: z.string().nullish(),
  lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
}));

export const lever: JobBoard = {
  recognise: (url) => (url.hostname === "jobs.lever.co" ? url.pathname.split("/").filter(Boolean)[0] ?? null : null),
  recogniseJob(url) {
    const companyId = lever.recognise(url);
    const jobId = url.pathname.split("/").filter(Boolean)[1];
    return companyId && jobId ? { companyId, jobId } : null;
  },
  async list(companyId) {
    const jobs = await fetchListing(`https://api.lever.co/v0/postings/${encodeURIComponent(companyId)}?mode=json`, Listing);
    return {
      jobs: jobs.map((job) => {
        const all = job.categories?.allLocations ?? [];
        const location = (all.length ? all : [job.categories?.location ?? ""]).join("; ");
        return {
          externalId: job.id, title: job.text.trim(), location, remote: job.workplaceType === "remote" || /\bremote\b/i.test(location),
          url: job.hostedUrl, formUrl: job.applyUrl, publishedAt: job.createdAt ? new Date(job.createdAt).toISOString() : null,
          description: [job.descriptionPlain, ...(job.lists ?? []).map((list) => `${list.text}\n${htmlToText(list.content)}`), job.additionalPlain]
            .map((part) => part?.trim()).filter(Boolean).join("\n\n"),
        };
      }),
    };
  },
};
