import type { Ats } from "@jobpilot/shared";
import { json, one, pool, q } from "./db.ts";
import { emit, log } from "./events.ts";
import { getProfile, getSettings, type Settings } from "./settings.ts";
import { COMMON_SKILLS, mentions } from "./skills.ts";
import { COLLECTIONS, embed, qdrant, resumeChunks } from "./vectors.ts";

/** Boards confirmed to be live when this was written. Users add their own in Sources. */
const SEED: Record<Ats, string> = {
  greenhouse: "stripe airbnb databricks anthropic figma discord cloudflare gitlab coinbase robinhood reddit dropbox datadog mongodb elastic twilio asana instacart lyft pinterest brex affirm scaleai samsara okta toast flexport gusto duolingo roblox epicgames verkada cockroachlabs fivetran airtable vercel sofi chime nuro waymo spacex block",
  lever: "palantir veeva matchgroup zoox ro binance wealthfront outreach floqast",
  ashby: "openai ramp notion linear supabase posthog replit perplexity elevenlabs cohere modal langchain zapier vanta clerk sierra harvey decagon baseten railway render plain benchling snowflake",
};
const NAMES: Record<string, string> = { gitlab: "GitLab", mongodb: "MongoDB", scaleai: "Scale AI", epicgames: "Epic Games", cockroachlabs: "Cockroach Labs", sofi: "SoFi", spacex: "SpaceX", matchgroup: "Match Group", floqast: "FloQast", openai: "OpenAI", posthog: "PostHog", elevenlabs: "ElevenLabs", langchain: "LangChain" };
const nameOf = (t: string) => NAMES[t] ?? t.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export async function seedSources() {
  if ((await one("select count(*) n from sources"))!.n > 0) return;
  for (const [ats, list] of Object.entries(SEED)) for (const t of list.split(" "))
    await q("insert into sources(ats,token,name) values($1,$2,$3) on conflict do nothing", [ats, t, nameOf(t)]);
}

export interface BoardRef { ats: Ats; token: string; jobId?: string }
/** Recognises a careers URL from any of the three platforms. */
export function parseBoardUrl(input: string): BoardRef | null {
  let u: URL;
  try { u = new URL(/^https?:/.test(input) ? input : `https://${input}`); } catch { return null; }
  const p = u.pathname.split("/").filter(Boolean);
  if (/(^|\.)greenhouse\.io$/.test(u.hostname)) {
    if (p[0] === "embed") { const t = u.searchParams.get("for"); return t ? { ats: "greenhouse", token: t, jobId: u.searchParams.get("token") ?? undefined } : null; }
    return p[0] ? { ats: "greenhouse", token: p[0], jobId: p[1] === "jobs" ? p[2] : undefined } : null;
  }
  if (u.hostname === "jobs.lever.co") return p[0] ? { ats: "lever", token: p[0], jobId: p[1] } : null;
  if (u.hostname === "jobs.ashbyhq.com") return p[0] ? { ats: "ashby", token: decodeURIComponent(p[0]), jobId: p[1] } : null;
  return null;
}

interface RawJob { id: string; title: string; location: string; remote: boolean; url: string; applyUrl: string; description: string; publishedAt: string | null }

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", mdash: "—", ndash: "–", bull: "•" };
const unescape = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) =>
  e[0] === "#" ? String.fromCodePoint(Math.min(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)), 0x10ffff) || 32) : ENT[e] ?? m);
export const htmlToText = (h: string) => unescape(h.replace(/<li[^>]*>/gi, "\n• ").replace(/<\/(p|div|h\d|ul|ol)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*/g, "\n\n").trim();

async function getJson(url: string): Promise<any> {
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (r.status === 404) throw new Error("Board not found");
  if (!r.ok) throw new Error(`Job board returned ${r.status}`);
  return r.json();
}

async function fetchBoard(ats: Ats, token: string): Promise<RawJob[]> {
  const t = encodeURIComponent(token);
  if (ats === "greenhouse") {
    const b = await getJson(`https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=true`);
    return b.jobs.map((j: any) => ({
      id: String(j.id), title: j.title, location: j.location?.name ?? "", remote: /remote/i.test(j.location?.name ?? ""), url: j.absolute_url,
      applyUrl: `https://job-boards.greenhouse.io/embed/job_app?for=${t}&token=${j.id}`, description: htmlToText(unescape(j.content ?? "")), publishedAt: j.first_published ?? j.updated_at,
    }));
  }
  if (ats === "lever") {
    const b = await getJson(`https://api.lever.co/v0/postings/${t}?mode=json`);
    return b.map((j: any) => ({
      id: j.id, title: j.text, location: (j.categories?.allLocations ?? [j.categories?.location]).filter(Boolean).join("; "), remote: j.workplaceType === "remote",
      url: j.hostedUrl, applyUrl: j.applyUrl, publishedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
      description: [j.descriptionPlain, ...(j.lists ?? []).map((l: any) => `${l.text}\n${htmlToText(l.content)}`), j.additionalPlain].filter(Boolean).join("\n\n"),
    }));
  }
  const b = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${t}`);
  return b.jobs.filter((j: any) => j.isListed !== false).map((j: any) => ({
    id: j.id, title: j.title, location: [j.location, ...(j.secondaryLocations ?? []).map((l: any) => l.location)].filter(Boolean).join("; "), remote: !!j.isRemote,
    url: j.jobUrl, applyUrl: j.applyUrl, description: j.descriptionPlain ?? "", publishedAt: j.publishedAt,
  }));
}

export function isEligible(j: { title: string; location: string; remote: boolean; published_at: string | Date | null }, p: Settings["prefs"]) {
  const has = (list: string[], s: string) => list.some((x) => x.trim() && s.toLowerCase().includes(x.trim().toLowerCase()));
  if (p.titleInclude.length && !has(p.titleInclude, j.title)) return false;
  if (has(p.titleExclude, j.title)) return false;
  if (p.remoteOnly && !j.remote) return false;
  if (p.locations.length && !has(p.locations, j.location)) return false;
  return !(p.maxAgeDays && j.published_at && Date.now() - new Date(j.published_at).getTime() > p.maxAgeDays * 864e5);
}

export async function syncSource(id: number) {
  const s = await one("select * from sources where id=$1", [id]);
  if (!s) return;
  try {
    const jobs = await fetchBoard(s.ats, s.token);
    const { prefs } = await getSettings();
    for (let i = 0; i < jobs.length; i += 200) {
      const rows = jobs.slice(i, i + 200).map((j) => ({ ...j, eligible: isEligible({ ...j, published_at: j.publishedAt }, prefs) }));
      await q(`insert into jobs(source_id,ats,external_id,company,title,location,remote,url,apply_url,description,published_at,eligible)
        select $1,$2,x.id,$3,x.title,x.location,x.remote,x.url,x."applyUrl",x.description,x."publishedAt",x.eligible
        from jsonb_to_recordset($4::jsonb) x(id text,title text,location text,remote boolean,url text,"applyUrl" text,description text,"publishedAt" timestamptz,eligible boolean)
        on conflict(source_id,external_id) do update set title=excluded.title,location=excluded.location,remote=excluded.remote,url=excluded.url,
          apply_url=excluded.apply_url,description=excluded.description,eligible=excluded.eligible,closed_at=null,
          embedded=jobs.embedded and jobs.description=excluded.description`, [id, s.ats, s.name, json(rows).replaceAll("\\u0000", "")]);
    }
    await q("update jobs set closed_at=now() where source_id=$1 and closed_at is null and not (external_id = any($2))", [id, jobs.map((j) => j.id)]);
    await q("update sources set job_count=$2,last_synced_at=now(),last_error=null where id=$1", [id, jobs.length]);
  } catch (e) {
    await q("update sources set last_error=$2,last_synced_at=now() where id=$1", [id, (e as Error).message.slice(0, 300)]);
  }
}

let syncing = false;
export const isSyncing = () => syncing;
export async function syncAll() {
  if (syncing) return;
  syncing = true;
  try {
    const ids = (await q("select id from sources where enabled order by last_synced_at nulls first")).map((r) => r.id as number);
    log("info", `Checking ${ids.length} job boards`);
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let id = ids.shift(); id; id = ids.shift()) { await syncSource(id); emit({ type: "refresh", scope: "sources" }); }
    }));
    log("info", "Job boards are up to date");
  } finally { syncing = false; }
  emit({ type: "refresh", scope: "jobs" });
  await scoreJobs();
}

/** Re-applies preferences to stored jobs, without downloading them again. */
export async function refilter() {
  const { prefs } = await getSettings();
  const rows = await q("select id,title,location,remote,published_at from jobs where closed_at is null");
  await q("update jobs set eligible = (id = any($1)) where closed_at is null", [rows.filter((r) => isEligible(r, prefs)).map((r) => r.id)]);
  emit({ type: "refresh", scope: "jobs" });
}

export function scoreJob(cosine: number, resumeSkills: string[], title: string, description: string) {
  const text = `${title}\n${description}`;
  const matched = resumeSkills.filter((s) => mentions(text, s));
  const own = new Set(resumeSkills.map((s) => s.toLowerCase()));
  const missing = COMMON_SKILLS.filter((s) => !own.has(s.toLowerCase()) && mentions(text, s));
  const overlap = matched.length + missing.length ? matched.length / (matched.length + missing.length) : 0;
  const fit = Math.min(1, Math.max(0, (cosine - 0.1) / 0.55)); // typical range for this embedding model
  return { score: Math.round(100 * (0.6 * fit + 0.4 * overlap)), matched, missing };
}

let scoring = false, again = false;
export async function scoreJobs() {
  if (scoring) { again = true; return; }
  scoring = true;
  try {
    const profile = await getProfile();
    if (!profile) return;
    for (;;) {
      const batch = await q("select id,title,description from jobs where eligible and closed_at is null and not embedded order by published_at desc nulls last limit 64");
      if (!batch.length) break;
      const vectors = await embed(batch.map((j) => `${j.title}\n${focus(j.description)}`));
      await qdrant.upsert(COLLECTIONS.jobs, { wait: true, points: batch.map((j, i) => ({ id: j.id, vector: vectors[i] })) });
      await q("update jobs set embedded=true,score=null where id=any($1)", [batch.map((j) => j.id)]);
      await rank(profile.resume, batch.map((j) => j.id));
      emit({ type: "refresh", scope: "jobs" });
    }
    const rest = (await q("select id from jobs where eligible and closed_at is null and embedded and score is null")).map((r) => r.id as number);
    for (let i = 0; i < rest.length; i += 500) await rank(profile.resume, rest.slice(i, i + 500));
    emit({ type: "refresh", scope: "jobs" });
  } catch (e) { log("error", `Scoring stopped: ${(e as Error).message}`); }
  finally { scoring = false; }
  if (again) { again = false; await scoreJobs(); }
}

/** Skips the company boilerplate most postings open with, since the model reads only the first part. */
function focus(d: string) {
  const i = d.search(/(responsibilities|requirements|what you.ll|you will|qualifications|about the role|the role|who you are)/i);
  return d.slice(i > 0 && i < d.length * 0.7 ? i : 0).slice(0, 1200);
}

async function rank(resume: Parameters<typeof resumeChunks>[0], ids: number[]) {
  const titles = resume.experience.slice(0, 3).map((e) => e.title).join(", ");
  const [query] = await embed([`${titles}\n${resume.summary}\n${resume.skills.slice(0, 40).join(", ")}`]);
  const hits = await qdrant.query(COLLECTIONS.jobs, { query, limit: ids.length, filter: { must: [{ has_id: ids }] } });
  const jobs = new Map((await q("select id,title,description from jobs where id=any($1)", [ids])).map((j) => [j.id, j]));
  const rows = hits.points.flatMap((h) => {
    const j = jobs.get(Number(h.id));
    return j ? [{ id: j.id, ...scoreJob(h.score, resume.skills, j.title, j.description) }] : [];
  });
  await pool.query(`update jobs set score=x.score,matched_skills=x.matched,missing_skills=x.missing
    from jsonb_to_recordset($1::jsonb) x(id bigint,score real,matched jsonb,missing jsonb) where jobs.id=x.id`, [json(rows)]);
}
