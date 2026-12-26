import { emptyProfile, SearchPreferencesSchema, SettingsSchema, type SearchPreferences } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createServer } from "../src/app/server.ts";
import { environment } from "../src/config/environment.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { qdrant } from "../src/database/qdrant/connection.ts";
import { rankJobs } from "../src/features/jobs/ranking.ts";
import { searchPlaces } from "../src/features/places/place-index.ts";
import { suggestTitlesForNewResume } from "../src/features/search-preferences/search.service.ts";
import { addStarterCompanies, checkAllSources, checkDueSources } from "../src/features/sources/sources.service.ts";
import { addTestAccount, removeAccounts, type TestAccount } from "./support/accounts.ts";
import { runWaitingSteps } from "./support/run-step.ts";
import { startFakeAi } from "./support/fake-ai.ts";

// Compares texts by shared words. The real model is a download, and its quality is not what these tests check.
const embed = vi.hoisted(() => vi.fn(async (texts: string[]) => texts.map((text) => {
  const vector = new Array(384).fill(0.001);
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) vector[[...word].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 384, 7)] += 1;
  return vector;
})));
vi.mock("../src/integrations/embeddings/embeddings.ts", () => ({ EMBEDDING_SIZE: 384, embed }));

let app: FastifyInstance;
let user: TestAccount;
let other: TestAccount;
let ai: Awaited<ReturnType<typeof startFakeAi>>;
type Posting = { id: string; text: string; location?: string; about?: string; remote?: boolean; daysOld?: number };
let boards: Record<string, Posting[] | number> = {};
const requested: string[] = [];

const realFetch = globalThis.fetch;
beforeAll(async () => {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === "127.0.0.1") return realFetch(input, init);
    if (url.hostname !== "api.lever.co") return new Response("", { status: 404 });
    const company = url.pathname.split("/").at(-1)!;
    requested.push(company);
    const board = boards[company] ?? 404;
    if (typeof board === "number") return new Response("", { status: board });
    return Response.json(board.map(({ id, text, location = "Melbourne", about = "Java", remote, daysOld = 1 }) => ({
      id, text, hostedUrl: `https://jobs.lever.co/${company}/${id}`, applyUrl: `https://jobs.lever.co/${company}/${id}/apply`,
      createdAt: Date.now() - daysOld * 86_400_000, workplaceType: remote ? "remote" : "onsite", categories: { location, allLocations: [location] }, descriptionPlain: about,
    })));
  });
  ai = await startFakeAi();
  app = await createServer();
  await app.ready();
});
beforeEach(async () => {
  ai.reset(); boards = {}; requested.length = 0; embed.mockClear();
  await query("truncate sources, jobs restart identity cascade");
  await removeAccounts();
  [user, other] = [await addTestAccount("Asha"), await addTestAccount("Ben")];
  if ((await qdrant.collectionExists(`${environment.vectorPrefix}jobs`)).exists) await qdrant.deleteCollection(`${environment.vectorPrefix}jobs`);
});
afterAll(async () => { vi.unstubAllGlobals(); await app.close(); await ai.stop(); await pool.end(); });

async function call(method: "GET" | "PUT" | "POST", url: string, body?: object, { headers } = user) {
  const response = await app.inject({ method, url: `/api${url}`, headers, ...(body ? { payload: body } : {}) });
  return { status: response.statusCode, body: response.json() };
}
const add = (company: string) => call("POST", "/sources", { url: `https://jobs.lever.co/${company}` });
const prefer = async (preferences: Partial<SearchPreferences>) => expect((await call("PUT", "/search", SearchPreferencesSchema.parse({ places: [], ...preferences }))).status).toBe(200);
const titles = async (search = "") => (await call("GET", `/jobs${search}`)).body.jobs.map((job: { title: string }) => job.title);
const place = (text: string) => { const { key, label } = searchPlaces(text)[0]; return { key, label }; };
const profile = (skills: string[], title = "Software engineer") => ({
  facts: { ...emptyProfile().facts, fullName: "Asha Rao" },
  resume: { ...emptyProfile().resume, skills, experience: [{ id: "1", company: "Example", title, location: "", start: "2022", end: "", bullets: [] }] },
});

it("adds a company by its address and stores each job once", async () => {
  boards.example = [{ id: "a", text: "Engineer" }, { id: "b", text: "Designer" }];
  expect((await add("example")).body.sources).toMatchObject([{ company: "Example", board: "lever", openJobs: 2, matchingJobs: 2, problem: null }]);
  await add("example");
  await checkAllSources();
  expect((await call("GET", "/jobs")).body).toMatchObject({ total: 2 });
});

it("explains addresses it cannot use and stores nothing", async () => {
  expect((await call("POST", "/sources", { url: "https://example.com/careers" })).body.error).toMatch(/not a job page/);
  expect((await add("missing")).body.error).toMatch(/no page for this company/);
  expect((await call("GET", "/sources")).body.sources).toEqual([]);
});

it("closes jobs that leave the board, and reopens them if they return", async () => {
  boards.example = [{ id: "a", text: "Engineer" }, { id: "b", text: "Designer" }];
  await add("example");
  const { id } = (await call("GET", "/jobs?search=designer")).body.jobs[0];
  boards.example = [{ id: "a", text: "Engineer" }];
  await checkAllSources();
  expect(await titles()).toEqual(["Engineer"]);
  expect((await call("GET", `/jobs/${id}`)).body).toMatchObject({ title: "Designer", closed: true, description: "Java" });
  boards.example.push({ id: "b", text: "Designer" });
  await checkAllSources();
  expect((await call("GET", `/jobs/${id}`)).body.closed).toBe(false);
});

it("keeps going when one board fails, shows why, and keeps its jobs", async () => {
  boards = { bad: [{ id: "a", text: "Kept" }], good: [] };
  await add("bad"); await add("good");
  boards = { bad: 403, good: [{ id: "b", text: "New" }] };
  await checkAllSources();
  expect((await titles()).sort()).toEqual(["Kept", "New"]);
  expect((await call("GET", "/sources")).body.sources).toMatchObject([{ company: "Bad", problem: "The job board returned an error (403).", openJobs: 1 }, { company: "Good", problem: null }]);
});

it("checks only boards that are due, and never ones turned off", async () => {
  boards = { one: [{ id: "a", text: "One" }], two: [{ id: "b", text: "Two" }], off: [{ id: "c", text: "Off" }] };
  for (const company of Object.keys(boards)) await add(company);
  const off = (await call("GET", "/sources")).body.sources.find((source: { company: string }) => source.company === "Off");
  expect((await call("PUT", `/sources/${off.id}`, { enabled: false })).status).toBe(200);
  expect((await titles()).sort()).toEqual(["One", "Two"]);
  await query("update sources set checked_at = now() - interval '7 hours' where company <> 'One'");
  requested.length = 0;
  await query("update accounts set state = 'disabled' where id = $1", [other.id]);
  await checkDueSources();
  expect(requested).toEqual(["two"]);
  await query("update accounts set state = 'active'");
  await checkDueSources();
  expect(requested).toEqual(["two", "off"]); // another user still has it turned on
  await addStarterCompanies();
  await addStarterCompanies();
  expect((await call("GET", "/sources")).body.sources.find((source: { company: string }) => source.company === "Off").enabled).toBe(false);
});

it("filters by title, excluded words, remote work and age", async () => {
  boards.example = [
    { id: "a", text: "Senior Software Engineer, Payments" }, { id: "b", text: "Engineer, Software", remote: true, daysOld: 40 },
    { id: "c", text: "Full-Stack Developer" }, { id: "d", text: "Accountant" },
  ];
  await add("example");
  await prefer({ titles: ["Software engineer", "Full stack developer"] });
  expect((await titles()).sort()).toEqual(["Engineer, Software", "Full-Stack Developer", "Senior Software Engineer, Payments"]);
  await prefer({ titles: ["Software engineer"], excludedWords: ["senior"] });
  expect(await titles()).toEqual(["Engineer, Software"]);
  await prefer({ titles: ["Software engineer"], maxAgeDays: 30 });
  expect(await titles()).toEqual(["Senior Software Engineer, Payments"]);
  await prefer({ remoteOnly: true });
  expect(await titles()).toEqual(["Engineer, Software"]);
  await prefer({});
  expect(await titles("?search=account")).toEqual(["Accountant"]);
  expect(await titles("?search=%25")).toEqual([]);
});

it("lists jobs in preferred places first, for any country", async () => {
  boards.example = [
    { id: "syd", text: "Sydney job", location: "Sydney, Australia" }, { id: "mel", text: "Melbourne job", location: "AU - Melbourne" },
    { id: "fl", text: "Florida job", location: "Melbourne, FL" }, { id: "au", text: "Remote Australia job", location: "Remote - Australia", remote: true },
    { id: "blr", text: "Bengaluru job", location: "Bangalore" }, { id: "ke", text: "Kenya job", location: "Nairobi, Kenya" }, { id: "any", text: "Remote anywhere job", location: "Remote", remote: true },
  ];
  await add("example");
  await prefer({ places: SearchPreferencesSchema.parse({}).places });
  const australian = await titles();
  expect(australian.slice(0, 2).sort()).toEqual(["Melbourne job", "Remote Australia job"]);
  expect(australian.slice(2)).toEqual(["Sydney job"]);
  await prefer({ places: [place("Kenya"), place("India")], includeUnplacedRemote: true });
  expect(await titles()).toEqual(["Kenya job", "Bengaluru job", "Remote anywhere job"]);
  await prefer({ places: [place("Karnataka")] });
  expect(await titles()).toEqual(["Bengaluru job"]);
  const { places } = (await call("GET", "/jobs/places")).body;
  expect(places).toContainEqual({ key: "AU", label: "Australia", jobs: 3 });
  expect(places).toContainEqual({ ...place("Bengaluru"), jobs: 1 });
  expect((await call("PUT", "/search", { places: [{ key: "ZZ", label: "Nowhere" }] })).status).toBe(400);
});

it("scores jobs against the resume, and again only when the resume or advert changes", async () => {
  boards.example = [{ id: "a", text: "Software engineer", about: "Java and SQL" }, { id: "b", text: "Chef", about: "Cooking, Terraform" }];
  await add("example");
  await prefer({});
  expect((await call("GET", "/jobs")).body.jobs[0].score).toBeNull();
  await call("PUT", "/profile", profile(["Java", "SQL"]));
  expect((await call("GET", "/jobs")).body.unscored).toBe(2);
  await rankJobs([user.id]);
  const { jobs, unscored } = (await call("GET", "/jobs")).body;
  expect(unscored).toBe(0);
  expect(jobs[0]).toMatchObject({ title: "Software engineer", matchedSkills: ["Java", "SQL"], missingSkills: [] });
  expect(jobs[1]).toMatchObject({ title: "Chef", missingSkills: ["Terraform"] });
  expect(jobs[0].score).toBeGreaterThan(jobs[1].score);

  embed.mockClear();
  await call("PUT", "/profile", { ...profile(["Java", "SQL"]), facts: { ...profile([]).facts, city: "Pune" } });
  await checkAllSources(); await rankJobs([user.id]);
  expect(embed).not.toHaveBeenCalled();
  boards.example = [{ id: "a", text: "Software engineer", about: "Rust" }, { id: "b", text: "Chef", about: "Cooking, Terraform" }];
  await checkAllSources(); await rankJobs([user.id]);
  expect(embed.mock.calls.flatMap(([texts]) => texts)).toEqual(["Software engineer\nRust"]); // only the changed advert
  expect((await call("GET", "/jobs?search=software")).body.jobs[0].missingSkills).toEqual(["Rust"]);
});

it("recovers when the vector database was emptied, and reports a failing model", async () => {
  boards.example = [{ id: "a", text: "Engineer" }];
  await add("example"); await prefer({});
  await call("PUT", "/profile", profile(["Java"])); await rankJobs([user.id]);
  await qdrant.deleteCollection(`${environment.vectorPrefix}jobs`);
  await call("PUT", "/profile", profile(["Java", "SQL"])); await rankJobs([user.id]);
  expect((await call("GET", "/jobs")).body).toMatchObject({ unscored: 0, problem: null });
  const silent = vi.spyOn(console, "error").mockImplementation(() => undefined);
  embed.mockRejectedValueOnce(new Error("offline"));
  await call("PUT", "/profile", profile(["Rust"])); await rankJobs([user.id]);
  expect((await call("GET", "/jobs")).body).toMatchObject({ unscored: 1, problem: expect.stringMatching(/internet/) });
  silent.mockRestore();
  await rankJobs([user.id]);
  expect((await call("GET", "/jobs")).body).toMatchObject({ unscored: 0, problem: null });
});

it("suggests titles for a new resume without touching the confirmed ones", async () => {
  await call("PUT", "/settings", SettingsSchema.parse({ provider: "custom", customBaseUrl: ai.url, models: { custom: "fake" } }));
  await prefer({ titles: ["My own title"] });
  ai.replyWith({ text: JSON.stringify({ titles: ["Backend engineer", "software ENGINEER"] }) });
  await call("PUT", "/profile", profile(["Java"])); await suggestTitlesForNewResume(user.id); await runWaitingSteps(user.id);
  const { body } = await call("GET", "/search");
  expect(body.suggestedTitles).toEqual(["Backend engineer", "software ENGINEER"]);
  expect(body.preferences.titles).toEqual(["My own title"]);
  expect(JSON.stringify(ai.received)).not.toContain("Asha Rao"); // names are not needed for this
  await suggestTitlesForNewResume(user.id); await runWaitingSteps(user.id);
  expect(ai.received).toHaveLength(1);

  ai.replyWith({ status: 400 });
  await call("PUT", "/profile", profile(["Java"], "Data analyst")); await suggestTitlesForNewResume(user.id);
  await expect(runWaitingSteps(user.id)).rejects.toThrow();
  expect((await call("GET", "/search")).body.suggestedTitles).toEqual(["Data analyst"]);
});

it("keeps the choices and scores of two users apart", async () => {
  boards.example = [{ id: "a", text: "Engineer", about: "Java" }, { id: "b", text: "Chef", about: "Cooking" }];
  await add("example");
  await prefer({ titles: ["Engineer"] });
  await call("PUT", "/search", SearchPreferencesSchema.parse({ places: [], titles: ["Chef"] }), other);
  await call("PUT", "/profile", profile(["Java"]));
  await call("PUT", "/profile", profile(["Cooking"], "Chef"), other);
  await rankJobs([user.id, other.id]);
  const list = async (as: TestAccount) => (await call("GET", "/jobs", undefined, as)).body;
  expect((await list(user)).jobs).toMatchObject([{ title: "Engineer", matchedSkills: ["Java"] }]);
  expect((await list(other)).jobs).toMatchObject([{ title: "Chef", score: expect.any(Number) }]);

  const [{ id }] = (await call("GET", "/sources")).body.sources;
  await call("PUT", `/sources/${id}`, { enabled: false });
  expect([(await list(user)).total, (await list(other)).total]).toEqual([0, 1]);
});
