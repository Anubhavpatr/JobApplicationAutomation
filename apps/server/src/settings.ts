import type { Facts, Resume } from "@jobpilot/shared";
import { z } from "zod";
import { decrypt, encrypt } from "./config.ts";
import { json, one, q } from "./db.ts";

export const PROVIDERS = ["claude", "gemini", "groq", "custom"] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export const SettingsSchema = z.object({
  provider: z.enum(PROVIDERS).default("claude"),
  models: z.record(z.string(), z.string()).default({ claude: "claude-opus-5-6" }),
  customBaseUrl: z.string().default(""),
  autoSubmit: z.boolean().default(false),
  tailorResume: z.boolean().default(true),
  paused: z.boolean().default(false),
  headless: z.boolean().default(true),
  workers: z.number().int().min(1).max(12).default(4),
  perCompanyCap: z.number().int().min(1).max(50).default(3),
  similarity: z.number().min(0.7).max(1).default(0.86),
  syncHours: z.number().min(1).max(168).default(6),
  prefs: z.object({
    titleInclude: z.array(z.string()).default([]),
    titleExclude: z.array(z.string()).default([]),
    locations: z.array(z.string()).default([]),
    remoteOnly: z.boolean().default(false),
    maxAgeDays: z.number().int().min(0).default(60),
  }).default({ titleInclude: [], titleExclude: [], locations: [], remoteOnly: false, maxAgeDays: 60 }),
});
export type Settings = z.infer<typeof SettingsSchema>;

async function get<T>(key: string): Promise<T | undefined> {
  return (await one<{ value: T }>("select value from settings where key=$1", [key]))?.value;
}
async function put(key: string, value: unknown) {
  await q("insert into settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value", [key, json(value)]);
}

export const getSettings = async (): Promise<Settings> => SettingsSchema.parse((await get("settings")) ?? {});
export async function saveSettings(patch: unknown) {
  const next = SettingsSchema.parse({ ...(await getSettings()), ...(patch as object) });
  await put("settings", next);
  return next;
}

const ENV: Record<ProviderId, string> = { claude: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", custom: "CUSTOM_API_KEY" };
export async function getKey(p: ProviderId): Promise<string | undefined> {
  const stored = await get<string>(`key:${p}`);
  return stored ? decrypt(stored) : process.env[ENV[p]] || undefined;
}
export async function setKey(p: ProviderId, key: string) {
  if (key) await put(`key:${p}`, encrypt(key));
  else await q("delete from settings where key=$1", [`key:${p}`]);
}

export const FactsSchema = z.object(Object.fromEntries(
  ["fullName", "firstName", "lastName", "preferredName", "email", "phone", "city", "country", "linkedin", "github", "website", "currentCompany", "currentTitle"]
    .map((k) => [k, z.string().default("")]))) as unknown as z.ZodType<Facts>;
const str = z.string();
export const ResumeSchema = z.object({
  summary: str, skills: z.array(str),
  experience: z.array(z.object({ id: str, company: str, title: str, location: str, start: str, end: str, bullets: z.array(str) })),
  projects: z.array(z.object({ id: str, name: str, link: str, bullets: z.array(str) })),
  education: z.array(z.object({ school: str, degree: str, start: str, end: str, details: str })),
  certifications: z.array(str),
}) satisfies z.ZodType<Resume>;

export interface Profile { facts: Facts; resume: Resume }
export const getProfile = () => get<Profile>("profile");
export const saveProfile = (p: Profile) => put("profile", p);
