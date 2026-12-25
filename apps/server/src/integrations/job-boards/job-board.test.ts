import type { JobBoardId } from "@jobpilot/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jobBoards } from "./registry.ts";

// Shortened from real replies. Every board must turn its own format into the same kind of job.
const replies: Record<JobBoardId, { page: string; empty: unknown; reply: unknown }> = {
  greenhouse: {
    page: "https://job-boards.greenhouse.io/example/jobs/11", empty: { jobs: [] },
    reply: { jobs: [{ id: 11, title: "Engineer ", absolute_url: "https://x.example/11", company_name: "Example Job Board", location: { name: "Remote, Australia" }, first_published: "2026-12-01T00:00:00Z", content: "&lt;p&gt;Build &amp;amp; run&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Java&lt;/li&gt;&lt;/ul&gt;" }] },
  },
  lever: {
    page: "https://jobs.lever.co/example/11", empty: [],
    reply: [{ id: "11", text: "Engineer", hostedUrl: "https://x.example/11", applyUrl: "https://x.example/11/apply", createdAt: 1796083200000, workplaceType: "remote", categories: { location: "Australia", allLocations: ["Australia"] }, descriptionPlain: "Build & run", lists: [{ text: "Needs", content: "<li>Java</li>" }] }],
  },
  ashby: {
    page: "https://jobs.ashbyhq.com/example/11", empty: { jobs: [] },
    reply: { jobs: [{ id: "11", title: "Engineer", jobUrl: "https://x.example/11", applyUrl: "https://x.example/11/application", location: "Australia", isRemote: true, publishedAt: "2026-12-01T00:00:00Z", descriptionPlain: "Build & run. Java" }, { id: "12", title: "Secret", jobUrl: "", applyUrl: "", isListed: false }] },
  },
};
const JOB_PAGES: Record<JobBoardId, string[]> = {
  greenhouse: ["https://job-boards.greenhouse.io/example/jobs/11?gh_src=x", "https://job-boards.greenhouse.io/example/jobs/11/confirmation", "https://boards.greenhouse.io/embed/job_app?for=example&token=11"],
  lever: ["https://jobs.lever.co/example/11", "https://jobs.lever.co/example/11/apply", "https://jobs.lever.co/example/11/thanks"],
  ashby: ["https://jobs.ashbyhq.com/example/11", "https://jobs.ashbyhq.com/example/11/application?utm=x"],
};
const respond = (...responses: Response[]) => vi.stubGlobal("fetch", vi.fn(async () => responses.length > 1 ? responses.shift()! : responses[0].clone()));
afterEach(() => vi.unstubAllGlobals());

it("uses the plain company name from Greenhouse", async () => {
  respond(Response.json(replies.greenhouse.reply));
  expect((await jobBoards.greenhouse.list("example")).company).toBe("Example");
});

describe.each(Object.entries(replies))("%s", (id, { page, reply, empty }) => {
  const board = jobBoards[id as JobBoardId];
  it("recognises only its own addresses", () => {
    expect(board.recognise(new URL(page))).toBe("example");
    for (const other of ["https://evil.example/example", `https://${new URL(page).hostname}.evil.example/example`, `https://${new URL(page).hostname}/`]) expect(board.recognise(new URL(other))).toBeNull();
  });
  it("recognises the job on each of its pages", () => {
    const job = { companyId: "example", jobId: "11" };
    for (const address of JOB_PAGES[id as JobBoardId]) expect(board.recogniseJob(new URL(address)), address).toEqual(job);
    for (const other of [new URL("/example", page), new URL("/example/11", "https://evil.example")]) expect(board.recogniseJob(other)).toBeNull();
  });
  it("reads jobs into the shared format", async () => {
    respond(Response.json(reply));
    const { jobs } = await board.list("example");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ externalId: "11", title: "Engineer", remote: true, url: "https://x.example/11" });
    expect(jobs[0].location).toContain("Australia");
    expect(jobs[0].formUrl).toMatch(/^https:/);
    expect(new Date(jobs[0].publishedAt!).getUTCFullYear()).toBe(2026);
    expect(jobs[0].description).toMatch(/Build & run[^<]*Java/s);
  });
  it("accepts a company with no jobs", async () => { respond(Response.json(empty)); expect((await board.list("example")).jobs).toEqual([]); });
  it("explains a missing company and an unknown format", async () => {
    respond(new Response("", { status: 404 }));
    await expect(board.list("example")).rejects.toThrow(/no page for this company/);
    respond(Response.json({ surprise: true }));
    await expect(board.list("example")).rejects.toThrow(/does not understand/);
  });
  it("waits and tries again when asked to slow down", async () => {
    respond(new Response("", { status: 429, headers: { "retry-after": "0" } }), Response.json(empty));
    expect((await board.list("example")).jobs).toEqual([]);
  });
});
