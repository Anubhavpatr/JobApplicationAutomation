import type { FastifyInstance } from "fastify";
import { generate } from "otplib";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createServer } from "../src/app/server.ts";
import { environment } from "../src/config/environment.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { createFirstAdmin, resetFirstAdmin } from "../src/features/accounts/first-admin.ts";
import { PASSWORD, removeAccounts } from "./support/accounts.ts";

let app: FastifyInstance;
beforeAll(async () => { app = await createServer(); await app.ready(); });
beforeEach(async () => { await removeAccounts(); Object.assign(environment, { adminUsername: "root", adminPassword: PASSWORD }); await createFirstAdmin(); });
afterAll(async () => { await app.close(); await pool.end(); });

/** A browser with its own cookie. */
function browser() {
  let cookie = "";
  return async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object) => {
    const response = await app.inject({ method, url: `/api${url}`, headers: { host: "localhost:4100", ...(cookie ? { cookie } : {}) }, ...(body ? { payload: body } : {}) });
    const [set] = response.cookies;
    if (set) cookie = set.value ? `${set.name}=${set.value}` : "";
    return { status: response.statusCode, body: response.json(), set };
  };
}
type Browser = ReturnType<typeof browser>;
const signIn = (name: string, password = PASSWORD, at: Browser = browser()) => at("POST", "/sign-in", { name, password }).then((reply) => ({ ...reply, at }));
async function addUser(role = "user") {
  const { at } = await signIn("root");
  const { body } = await at("POST", "/admin/users", { name: "Asha Rao", email: "asha@example.com", role, way: "show password", checksEmail: false });
  return { admin: at, id: body.account.id as number, password: body.password as string };
}
const NEW = "seven quiet lamps glow";

it("creates the first admin once, and never from weak values", async () => {
  expect((await signIn("root")).body).toMatchObject({ role: "admin", next: null });
  Object.assign(environment, { adminPassword: "another long pass phrase" });
  expect(await createFirstAdmin()).toEqual({ created: false });
  expect((await signIn("root")).status).toBe(200);
  await removeAccounts();
  for (const adminPassword of ["", "short", "password1234"]) {
    Object.assign(environment, { adminPassword });
    expect(await createFirstAdmin()).toMatchObject({ created: false, message: expect.stringContaining(".env") });
  }
  expect(await query("select 1 from accounts")).toEqual([]);
});

it("keeps the session in a cookie that scripts cannot read, and only a hash of it in the database", async () => {
  const { set, at } = await signIn("root");
  expect(set).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/" });
  expect(JSON.stringify(await query("select * from sessions"))).not.toContain(set!.value);
  expect((await at("GET", "/me")).body.name).toBe("root");
  await at("POST", "/sign-out");
  expect((await at("GET", "/me")).status).toBe(401);
});

it("answers the same for a wrong password and an unknown account", async () => {
  const { password } = await addUser();
  const [wrong, unknown] = [await signIn("asha@example.com", "not the password"), await signIn("nobody@example.com", password)];
  expect([wrong.status, unknown.status]).toEqual([401, 401]);
  expect(wrong.body.error).toBe(unknown.body.error);
});

it("asks a new user to replace the temporary password before anything else", async () => {
  const { password } = await addUser();
  const { at, body } = await signIn("ASHA@example.com", password);
  expect(body).toMatchObject({ role: "user", next: "password" });
  expect((await at("GET", "/profile")).status).toBe(403);
  expect((await at("PUT", "/me/password", { password: "short" })).status).toBe(400);
  expect((await at("PUT", "/me/password", { password: "password1234" })).body.error).toMatch(/too common/);
  expect((await at("PUT", "/me/password", { password })).body.error).toMatch(/different/);
  expect((await at("PUT", "/me/password", { password: NEW })).status).toBe(200);
  expect((await at("GET", "/profile")).status).toBe(200);
  expect((await signIn("asha@example.com", password)).status).toBe(401);
});

it("refuses a temporary password after a day", async () => {
  const { password } = await addUser();
  await query("update accounts set temporary_until = now() - interval '1 minute' where role = 'user'");
  expect((await signIn("asha@example.com", password)).body.error).toMatch(/expired/);
});

it("changes a password only with the current one, and signs out all other devices", async () => {
  const [here, there] = [await signIn("root"), await signIn("root")];
  expect((await here.at("PUT", "/me/password", { current: "wrong", password: NEW })).status).toBe(403);
  expect((await here.at("PUT", "/me/password", { current: PASSWORD, password: NEW })).status).toBe(200);
  expect([(await here.at("GET", "/me")).status, (await there.at("GET", "/me")).status]).toEqual([200, 401]);
  await query("update accounts set checks_email = true");
  expect((await here.at("PUT", "/me/password", { current: NEW, password: PASSWORD })).status).toBe(403);
});

it("asks for the password before changing the email address, and keeps addresses unique", async () => {
  await addUser();
  const { at } = await signIn("root");
  expect((await at("PUT", "/me/email", { email: "root@example.com", password: "wrong" })).status).toBe(403);
  expect((await at("PUT", "/me/email", { email: "Asha@Example.com", password: PASSWORD })).status).toBe(409);
  expect((await at("PUT", "/me/email", { email: "root@example.com", password: PASSWORD })).body.email).toBe("root@example.com");
  expect((await signIn("root@example.com")).status).toBe(200);
});

it("makes later admins set up an authenticator, and then asks for its code each time", async () => {
  const { password } = await addUser("admin");
  const { at } = await signIn("asha@example.com", password);
  await at("PUT", "/me/password", { password: NEW });
  expect((await at("GET", "/me")).body.next).toBe("authenticator");
  expect((await at("GET", "/admin/users")).status).toBe(403);
  const { secret } = (await at("POST", "/me/authenticator")).body;
  expect(JSON.stringify(await query("select * from accounts"))).not.toContain(secret);
  expect((await at("PUT", "/me/authenticator", { code: "000000" })).status).toBe(400);
  const used = await generate({ secret });
  expect((await at("PUT", "/me/authenticator", { code: used })).status).toBe(200);
  expect((await at("GET", "/admin/users")).status).toBe(200);
  // Replacing it needs the password, so an unlocked screen is not enough.
  expect((await at("POST", "/me/authenticator", {})).status).toBe(403);
  expect((await at("POST", "/me/authenticator", { password: "not the password" })).status).toBe(403);
  expect((await at("POST", "/me/authenticator", { password: NEW })).status).toBe(200);

  const second = await signIn("asha@example.com", NEW);
  expect(second.body.next).toBe("code");
  expect((await second.at("GET", "/admin/users")).status).toBe(403);
  expect((await second.at("POST", "/sign-in/code", { code: used })).status).toBe(401); // each code works once
  const next = await generate({ secret, epoch: Date.now() / 1000 + 30 });
  expect((await second.at("POST", "/sign-in/code", { code: next })).body.next).toBeNull();
  expect((await second.at("GET", "/admin/users")).status).toBe(200);
});

it("ends sessions when an account is disabled, unused for long, or reset", async () => {
  const { admin, id, password } = await addUser();
  const signedIn = async (withPassword: string) => { const { at } = await signIn("asha@example.com", withPassword); await at("PUT", "/me/password", { password: NEW }); return at; };
  let at = await signedIn(password);
  await admin("PUT", `/admin/users/${id}/state`, { enabled: false });
  expect((await at("GET", "/me")).status).toBe(401);
  expect((await signIn("asha@example.com", NEW)).status).toBe(401);
  await admin("PUT", `/admin/users/${id}/state`, { enabled: true });
  expect((await at("GET", "/me")).status).toBe(401); // the old session stays ended

  ({ at } = await signIn("asha@example.com", NEW));
  await query("update sessions set used_at = now() - interval '15 days' where account_id = $1", [id]);
  expect((await at("GET", "/me")).status).toBe(401);

  ({ at } = await signIn("asha@example.com", NEW));
  const reset = await admin("POST", `/admin/users/${id}/access`, { way: "show password" });
  expect((await at("GET", "/me")).status).toBe(401);
  expect((await signIn("asha@example.com", NEW)).status).toBe(401);
  expect((await signIn("asha@example.com", reset.body.password)).body.next).toBe("password");
});

it("never disables the last admin that works, and can reset the first one from the terminal", async () => {
  const { admin } = await addUser("admin"); // has not set up its authenticator, so it does not count yet
  expect((await admin("PUT", "/admin/users/1/state", { enabled: false })).status).toBe(409);
  expect(await resetFirstAdmin(NEW)).toBe("root");
  expect((await admin("GET", "/me")).status).toBe(401);
  expect((await signIn("root", NEW)).status).toBe(200);
});

it("records what happened without passwords or personal content", async () => {
  await signIn("root", "a wrong password");
  await addUser();
  const activity = await query<{ kind: string }>("select * from activity order by id");
  expect(activity.map(({ kind }) => kind)).toEqual(["account created", "sign-in refused", "signed in", "account created"]);
  expect(JSON.stringify(activity)).not.toMatch(/wrong password|Asha|example/);
});
