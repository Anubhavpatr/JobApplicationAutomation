import { emptyProfile, SettingsSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createServer } from "../src/app/server.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { addTestAccount, PASSWORD, removeAccounts } from "./support/accounts.ts";
import { runStep } from "./support/run-step.ts";
import { startFakeAi } from "./support/fake-ai.ts";

let app: FastifyInstance;
let ai: Awaited<ReturnType<typeof startFakeAi>>;
beforeAll(async () => { ai = await startFakeAi(); app = await createServer(); await app.ready(); });
let headers: { host: string; cookie: string };
let id: number;
beforeEach(async () => { ai.reset(); await removeAccounts(); ({ headers, id } = await addTestAccount()); });
afterAll(async () => { await app.close(); await ai.stop(); await pool.end(); });

async function call(method: "GET" | "PUT" | "DELETE", url: string, body?: object) {
  const response = await app.inject({ method, url: `/api${url}`, headers, ...(body ? { payload: body } : {}) });
  return { status: response.statusCode, body: response.json(), raw: response.body };
}
function upload(name: string, content: string | Buffer) {
  const boundary = "test-boundary";
  return app.inject({
    method: "POST", url: "/api/profile/resume", headers: { ...headers, "content-type": `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
      Buffer.from(content), Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
  });
}
const read = async (name: string, content: string) => runStep(id, (await upload(name, content)).json().step);
const useFakeAi = (url = ai.url) => call("PUT", "/settings", SettingsSchema.parse({ provider: "custom", customBaseUrl: url, models: { custom: "fake" } }));

const RESUME = "Asha Rao, Pune, India. Software engineer at Example Pty Ltd since 2022. Built payment services in Java and SQL for 40 stores.";
const READ = {
  facts: { ...emptyProfile().facts, fullName: "Asha Rao", city: "Pune", country: "India" },
  resume: {
    ...emptyProfile().resume, skills: ["Java", "SQL"],
    experience: ["Example Pty Ltd", "Second Co"].map((company) => ({ company, title: "Software engineer", location: "", start: "2022", end: "", bullets: ["Built payment services"] })),
  },
};

it("does not let other websites show it in a frame", async () => {
  for (const host of ["localhost:4100", "evil.example"]) {
    const { headers: sent } = await app.inject({ method: "GET", url: "/api/health", headers: { host } });
    expect(sent).toMatchObject({ "content-security-policy": "frame-ancestors 'self'", "x-frame-options": "SAMEORIGIN" });
  }
});

it("reports both databases as healthy", async () => {
  expect((await call("GET", "/health")).body).toEqual({ ok: true, postgres: true, vectorDatabase: true, cache: false, queue: false });
});

it("refuses requests from other websites", async () => {
  const response = await app.inject({ method: "GET", url: "/api/settings", headers: { ...headers, origin: "https://evil.example" } });
  expect(response.statusCode).toBe(403);
});

it("saves settings and rejects invalid ones", async () => {
  const settings = SettingsSchema.parse({ provider: "groq", perCompanyLimit: 6 });
  expect((await call("PUT", "/settings", settings)).body.settings).toEqual(settings);
  expect((await call("PUT", "/settings", { ...settings, perCompanyLimit: 99 })).status).toBe(400);
  expect((await call("PUT", "/settings", { ...settings, customBaseUrl: "javascript:alert(1)" })).status).toBe(400);
  expect((await call("GET", "/settings")).body.settings.perCompanyLimit).toBe(6);
});

it("stores keys encrypted, never returns them, and can remove them", async () => {
  expect((await call("PUT", "/settings/keys/gemini", { key: "very-secret", password: "a wrong password" })).status).toBe(403);
  const saved = await call("PUT", "/settings/keys/gemini", { key: "very-secret", password: PASSWORD });
  expect(saved.body.keys).toMatchObject({ gemini: "own", claude: "none" });
  expect(saved.raw + (await call("GET", "/settings")).raw).not.toContain("very-secret");
  expect(JSON.stringify(await query("select * from own_ai_keys"))).not.toContain("very-secret");
  expect((await call("DELETE", "/settings/keys/gemini")).body.keys.gemini).toBe("none");
});

it("explains what is missing before using the AI", async () => {
  const response = await call("GET", "/settings/models/groq");
  expect(response.status).toBe(409);
  expect(response.body.error).toMatch(/No key is saved for Groq/);
});

it("applies a provider change to the next request", async () => {
  const other = await startFakeAi();
  await useFakeAi();
  ai.replyWith({ text: JSON.stringify(READ) });
  await read("resume.txt", RESUME);
  await useFakeAi(other.url);
  other.replyWith({ text: JSON.stringify(READ) });
  await read("resume.txt", RESUME);
  expect([ai.received.length, other.received.length]).toEqual([1, 1]);
  await other.stop();
});

it("reads a resume without saving it, gives each role its own id, then saves corrections", async () => {
  await useFakeAi();
  ai.replyWith({ text: JSON.stringify(READ) });
  const profile = await read("resume.txt", RESUME);
  expect(await query("select input from steps where input is not null")).toEqual([]); // the text is not kept
  expect(ai.received[0].body.messages[1].content).toContain("Asha Rao");
  expect(new Set(profile.resume.experience.map((item: { id: string }) => item.id)).size).toBe(2);
  expect((await call("GET", "/profile")).body.saved).toBe(false);

  profile.facts.city = "Mumbai";
  await call("PUT", "/profile", profile);
  expect((await call("GET", "/profile")).body).toEqual({ profile, saved: true });
});

it("refuses to save a profile with invalid details", async () => {
  const profile = emptyProfile();
  profile.facts = { ...profile.facts, fullName: "Asha Rao", email: "not-an-email", website: "javascript:alert(1)" };
  const response = await call("PUT", "/profile", profile);
  expect(response.status).toBe(400);
  expect(response.body.error).toMatch(/valid email[^]*web address/);
  expect((await call("GET", "/profile")).body.saved).toBe(false);
});

it("explains unusable files without calling the AI", async () => {
  await useFakeAi();
  for (const [name, content, message] of [["photo.png", "x", /PDF, DOCX/], ["broken.pdf", "not a pdf", /could not be opened/], ["empty.txt", "hi", /Almost no text/]] as const) {
    const response = await upload(name, content);
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatch(message);
  }
  expect((await upload("huge.txt", Buffer.alloc(11 * 1024 * 1024, "a"))).statusCode).toBe(413);
  expect(ai.received).toHaveLength(0);
});
