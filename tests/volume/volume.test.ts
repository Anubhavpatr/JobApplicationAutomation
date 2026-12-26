import { freemem } from "node:os";
import { afterAll, expect, it, vi } from "vitest";
import { query } from "../../apps/server/src/database/postgres/connection.ts";
import { answerAll, call, close, configure, forms, lever, queue, reset, start, stop, user } from "../../apps/server/tests/support/bench.ts";

vi.mock("../../apps/server/src/integrations/embeddings/embeddings.ts", () => import("../../apps/server/tests/support/fake-embeddings.ts"));

const APPLICATIONS = Number(process.env.VOLUME ?? 1000);
const OTHER_JOBS = 30_000;
const COMPANIES = 100;
const WORKERS = Number(process.env.VOLUME_WORKERS ?? 6);
const SLOWEST_PAGE_MS = 1_000;
const LIMIT_MS = 90 * 60_000;
const ANSWERS = { ...lever, authorised: "Yes", hear: "Job Board", Privacy: "Yes", certify: "Yes", "Which visa": "485" };
const FORMS = ["lever", "greenhouse", "ashby"];

afterAll(async () => { await stop(); await close(); }, 60_000);

const waits = new Map<string, number[]>();
const say = (text: string) => process.stdout.write(`${text}\n`);

async function counts(): Promise<Record<string, number>> {
  const rows = await query<{ state: string; count: number }>("select state, count(*)::int from applications group by state");
  return Object.fromEntries(rows.map(({ state, count }) => [state, count]));
}

/** What a user with the dashboard open would load. */
async function measurePages() {
  for (const page of ["/applications?page=1", "/applications/work", "/jobs?page=1", "/questions"]) {
    const began = performance.now();
    expect((await call("GET", page)).status).toBe(200);
    waits.set(page, [...(waits.get(page) ?? []), performance.now() - began]);
  }
}

async function watch(done: (now: Record<string, number>) => boolean, label: string) {
  const began = Date.now();
  let said = 0;
  for (;;) {
    const now = await counts();
    expect(now.failed ?? 0, "an application failed").toBe(0);
    if (done(now)) break;
    if (now.needs_answers) await answerAll(ANSWERS);
    await measurePages();
    if (Date.now() - said > 20_000) { said = Date.now(); say(`${label} ${Math.round((Date.now() - began) / 1000)} s, ${(freemem() / 2 ** 30).toFixed(1)} GB free: ${JSON.stringify(now)}`); }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  const seconds = (Date.now() - began) / 1000;
  say(`${label} took ${Math.round(seconds)} s`);
}

it(`handles ${APPLICATIONS} applications without losing one or sending one twice`, async () => {
  await reset();
  await configure({ workers: WORKERS, perCompanyLimit: APPLICATIONS / COMPANIES });
  await query(`insert into sources(board, company_id, company) select 'lever', 'c' || n, 'Company ' || n from generate_series(1, ${COMPANIES}) n`);
  const insertJobs = (from: number, to: number, form: string) => query(`insert into jobs(source_id, external_id, title, title_words, location, place_keys, remote, url, form_url, description)
    select s.id, 'v' || n, 'Engineer', '{engineer}', 'Melbourne', '{AU.07.2158177}', false, 'https://example.com', ${form}, 'Java and Kubernetes'
    from generate_series(${from}, ${to}) n join sources s on s.company_id = 'c' || (n % ${COMPANIES} + 1) returning id::int`);
  const jobs = await insertJobs(1, APPLICATIONS, `'${forms.url}/' || (array['${FORMS.join("','")}'])[n % ${FORMS.length} + 1] || '/v' || n`) as { id: number }[];
  await insertJobs(APPLICATIONS + 1, APPLICATIONS + OTHER_JOBS, "'https://example.com/' || n");
  await query("insert into job_scores(user_id, job_id, score, matched_skills, missing_skills, scored_for) select $1, id, 50, '{Java}', '{Kubernetes}', 'earlier' from jobs", [user.id]);
  await query("analyze"); // Postgres does this by itself within a minute, but the jobs never arrive this suddenly
  for (let from = 0; from < jobs.length; from += 100) await queue(...jobs.slice(from, from + 100).map(({ id }) => id));
  expect(await counts()).toEqual({ queued: APPLICATIONS });

  await start();
  await watch((now) => (now.ready ?? 0) >= APPLICATIONS / 4, "First quarter");
  await stop(); // as if the program was closed in the middle of the work
  await start();
  await watch((now) => now.ready === APPLICATIONS, "Preparing the rest");
  expect(forms.submissions).toEqual([]);

  const ready = await query<{ id: number; updatedAt: Date }>(`select id::int, updated_at as "updatedAt" from applications`);
  for (const { id, updatedAt } of ready) expect((await call("POST", `/applications/${id}/approve`, { updatedAt: updatedAt.toISOString() })).status).toBe(200);
  await watch((now) => now.submitted === APPLICATIONS, "Submitting");
  expect(forms.submissions).toHaveLength(APPLICATIONS);
  expect(new Set(forms.submissions.map(({ job }) => job)).size).toBe(APPLICATIONS);

  for (const [page, times] of waits) {
    times.sort((a, b) => a - b);
    const at = (part: number) => Math.round(times[Math.floor((times.length - 1) * part)]!);
    say(`${page}: ${times.length} requests, middle ${at(0.5)} ms, 95% under ${at(0.95)} ms, slowest ${at(1)} ms`);
    expect.soft(at(0.95), page).toBeLessThan(SLOWEST_PAGE_MS);
  }
}, LIMIT_MS);
