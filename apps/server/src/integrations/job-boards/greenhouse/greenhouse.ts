import { z } from "zod";
import { fetchListing } from "../fetch-listing.ts";
import { decodeEntities, htmlToText } from "../html-to-text.ts";
import type { JobBoard } from "../job-board.ts";

const Listing = z.object({ jobs: z.array(z.object({
  id: z.number(), title: z.string(), absolute_url: z.string(), content: z.string().default(""), company_name: z.string().optional(),
  location: z.object({ name: z.string().nullish() }).nullish(), first_published: z.string().nullish(), updated_at: z.string().nullish(),
})) });

const HOST = /^(boards|job-boards)(\.eu)?\.greenhouse\.io$/;

export const greenhouse: JobBoard = {
  recognise(url) {
    if (!HOST.test(url.hostname)) return null;
    const [first] = url.pathname.split("/").filter(Boolean);
    return first === "embed" ? url.searchParams.get("for") : first ?? null;
  },
  recogniseJob(url) {
    const companyId = greenhouse.recognise(url);
    const jobId = url.pathname.startsWith("/embed/") ? url.searchParams.get("token") : /^\/[^/]+\/jobs\/(\d+)/.exec(url.pathname)?.[1];
    return companyId && jobId ? { companyId, jobId } : null;
  },
  async list(companyId) {
    const id = encodeURIComponent(companyId);
    const { jobs } = await fetchListing(`https://boards-api.greenhouse.io/v1/boards/${id}/jobs?content=true`, Listing);
    return {
      company: jobs[0]?.company_name?.replace(/^careers at\s+|\s+(job board|careers|jobs)$/gi, "").trim() || undefined,
      jobs: jobs.map((job) => {
        const location = job.location?.name ?? "";
        return {
          externalId: String(job.id), title: job.title.trim(), location, remote: /\bremote\b/i.test(location),
          url: job.absolute_url, formUrl: `https://job-boards.greenhouse.io/embed/job_app?for=${id}&token=${job.id}`,
          description: htmlToText(decodeEntities(job.content)), // the API escapes its HTML once more
          publishedAt: job.first_published ?? job.updated_at ?? null,
        };
      }),
    };
  },
};
