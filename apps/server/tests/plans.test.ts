import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { environment } from "../src/config/environment.ts";
import { query } from "../src/database/postgres/connection.ts";
import { connectRedis, disconnectRedis } from "../src/database/redis/connection.ts";
import { prepareModels } from "../src/features/providers/provider-health.ts";
import { reserve, settle } from "../src/features/plans/allowance.service.ts";
import { putOffStep, claimStep, forgetOldSteps } from "../src/features/steps/steps.service.ts";
import { tidyPlans } from "../src/features/plans/plans.service.ts";
import { askAi } from "../src/features/ai/ai.service.ts";
import { addTestAccount, PASSWORD, type TestAccount } from "./support/accounts.ts";
import { app, call, close, configure, reset, user } from "./support/bench.ts";
import { all, claude, gemini, stopAll } from "./support/fake-providers.ts";
import { startFakeStripe, WEBHOOK_SECRET } from "./support/fake-stripe.ts";
import { runStep } from "./support/run-step.ts";
import { z } from "zod";

vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));
vi.mock("../src/integrations/ai/registry.ts", async (original) => (await import("./support/fake-providers.ts")).pointToFakes(original as never));

const stripe = await startFakeStripe();
Object.assign(environment.stripe, { key: "sk_test_fake", webhookSecret: WEBHOOK_SECRET, address: stripe.url });
beforeAll(async () => { await connectRedis(); await prepareModels(); });
afterAll(async () => { disconnectRedis(); await stripe.stop(); await stopAll(); await close(); });

const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY);
let admin: TestAccount;
beforeEach(async () => {
  await reset();
  await query("truncate plan_prices, payments, payment_messages, shared_ai_keys restart identity cascade");
  await query("update plans set stripe_product = null, offered = true, price = id * 1500, allowance = id * 5000000");
  stripe.reset();
  for (const provider of all) provider.reset();
  admin = await addTestAccount("Root", "admin");
  await configure({ provider: "automatic", customBaseUrl: "", models: {} });
  await call("PUT", "/admin/providers/keys/claude", { key: "shared-key", password: PASSWORD }, admin);
});

const send = async ({ payload, headers }: ReturnType<typeof stripe.message>) => (await app.inject({ method: "POST", url: "/api/payment-messages", payload, headers: { ...headers, host: `localhost:${environment.port}` } })).statusCode;
/** Does the steps that messages started. */
async function sync() { for (const { id } of await query<{ id: number }>("select id::int from steps where kind = 'sync_subscription' and status = 'pending' order by id")) await runStep(user.id, id).catch((error) => { if (error.status !== 404) throw error; }); }
/** Goes to Stripe's page for a plan and pays there. */
async function pay(plan = 1, change: object = {}) {
  expect((await call("POST", `/plans/${plan}/pay`)).body).toEqual({ url: "https://checkout.stripe.example/pay" });
  const checkout = stripe.requests.findLast(({ method, path }) => method === "POST" && path.endsWith("checkout/sessions"))!.body;
  const subscription = { id: "sub_1", customer: checkout.get("customer")!, price: checkout.get("line_items[0][price]")!, status: "active", from: inDays(0), to: inDays(30), paid: true, invoice: "in_1", ...change };
  stripe.subscriptions.push(subscription);
  return subscription;
}
const news = async (customer: string) => { expect(await send(stripe.message(customer))).toBe(200); await sync(); };
const allowance = async (as = user) => (await call("GET", "/allowance", undefined, as)).body;
const spend = (share: number) => query("update allowance_periods set used = allowance * $1::float8 where kind = 'plan'", [share]);
const ask = () => askAi(user.id, { purpose: "titles", schema: z.object({ ok: z.boolean() }), instructions: "Say ok.", material: null, untrusted: {}, fresh: true });

it("starts with a small trial, once, and counts what requests really cost", async () => {
  expect(await allowance()).toMatchObject({ from: "trial", usedPercent: 0, paused: false });
  claude.answerWith(() => ({ text: '{"ok":true}' }));
  await ask();
  const [{ used }] = await query<{ used: number }>("select used::int from allowance_periods");
  const [{ cost }] = await query<{ cost: number }>("select cost::int from ai_use");
  expect(used).toBe(cost);
  expect(used).toBeGreaterThan(0);
  expect(await query("select 1 from allowance_reservations")).toEqual([]);

  claude.answerWith(() => ({ status: 500 }));
  await expect(ask()).rejects.toThrow();
  expect((await query<{ used: number }>("select used::int from allowance_periods"))[0].used).toBe(used); // failures are free

  await query("update allowance_periods set used = allowance");
  expect(await allowance()).toMatchObject({ from: "trial", usedPercent: 100, paused: true });
  await expect(ask()).rejects.toThrow(/Choose a plan/);
  expect(await query("select 1 from allowance_periods where user_id = $1", [user.id])).toHaveLength(1); // no second trial
});

it("activates a plan only after a real message, and never by coming back to the page", async () => {
  const { customer } = await pay();
  await call("GET", "/plans");
  expect((await call("GET", "/plans")).body.current).toBeNull();
  expect(await send(stripe.message(customer, { secret: "whsec_forged" }))).toBe(400);
  const { payload, headers } = stripe.message(customer);
  expect(await send({ payload: payload.replace("updated", "deleted"), headers })).toBe(400);
  expect(await query("select 1 from payment_messages")).toEqual([]);

  const real = stripe.message(customer, { id: "evt_same" });
  expect([await send(real), await send(real)]).toEqual([200, 200]);
  expect(await query("select 1 from steps where kind = 'sync_subscription'")).toHaveLength(1);
  await sync();
  await news(customer); // looking again changes nothing
  expect((await call("GET", "/plans")).body).toMatchObject({ payable: true, current: { plan: 1, given: false, endsAt: null, renewsAt: expect.any(String), unpaid: false } });
  expect(await allowance()).toMatchObject({ from: "plan", usedPercent: 0, paused: false });
  expect(await query("select 1 from allowance_periods where kind = 'plan'")).toHaveLength(1);
  expect(await query("select amount, status from payments")).toEqual([{ amount: 1500, status: "paid" }]);
  expect((await call("POST", "/plans/2/pay")).status).toBe(409); // not a second plan beside the first
  expect((await call("POST", "/plans/manage")).body).toEqual({ url: "https://billing.stripe.example/manage" });
  // Stripe learned nothing about the person.
  expect(JSON.stringify(stripe.requests.map(({ body }) => String(body)))).not.toMatch(/Asha|asha|example\.com/);
});

it("raises the allowance at once after an upgrade, and lowers it only for the next month", async () => {
  const subscription = await pay(1);
  await news(subscription.customer);
  await spend(0.5);
  // The larger plan's price has to exist at Stripe, as after opening the customer page.
  await call("POST", "/plans/manage");
  const [large, small] = await Promise.all([3, 1].map(async (plan) => (await query<{ id: string }>("select stripe_price as id from plan_prices where plan_id = $1", [plan]))[0].id));
  Object.assign(stripe.subscriptions[0], { price: large, invoice: "in_2", paid: false });
  await news(subscription.customer);
  expect((await query<{ allowance: number }>("select allowance::int from allowance_periods where kind = 'plan'"))[0].allowance).toBe(5_000_000); // not paid yet
  stripe.subscriptions[0].paid = true;
  await news(subscription.customer);
  expect(await query("select allowance::int, used::int from allowance_periods where kind = 'plan'")).toEqual([{ allowance: 15_000_000, used: 2_500_000 }]);

  stripe.subscriptions[0].nextPrice = small;
  await news(subscription.customer);
  expect((await call("GET", "/plans")).body.current).toMatchObject({ plan: 3, next: "Light" });
  Object.assign(stripe.subscriptions[0], { price: small, nextPrice: undefined, from: inDays(0.001), to: inDays(30), invoice: "in_3" });
  await query("update allowance_periods set starts_at = now() - interval '30 days' where kind = 'plan'");
  Object.assign(stripe.subscriptions[0], { from: new Date(Date.now() - 1000) });
  await news(subscription.customer);
  expect((await call("GET", "/plans")).body.current).toMatchObject({ plan: 1, next: null });
  expect(await allowance()).toMatchObject({ from: "plan", usedPercent: 0 }); // a new month, and nothing carried over
});

it("stops our keys when a month is not paid, and continues after payment", async () => {
  const { customer } = await pay(1, { from: inDays(-31), to: inDays(-1) });
  await query("update allowance_periods set used = allowance"); // the trial, if it began
  await allowance();
  await query("update allowance_periods set used = allowance where kind = 'trial'");
  await news(customer);
  Object.assign(stripe.subscriptions[0], { status: "past_due", from: inDays(-1), to: inDays(29), paid: false, invoice: "in_2" });
  await news(customer);
  expect(await allowance()).toMatchObject({ paused: true });
  expect((await call("GET", "/plans")).body.current).toMatchObject({ unpaid: true });
  // Everything that needs no AI still works, and work that waits is not failed.
  expect((await call("GET", "/applications")).status).toBe(200);
  expect((await call("GET", "/profile")).status).toBe(200);
  await query("insert into steps(user_id, kind, topic, status, trace, input) values ($1, 'suggest_titles', 'ai-priority', 'waiting', 't', '{}')", [user.id]);

  Object.assign(stripe.subscriptions[0], { status: "active", paid: true });
  await news(customer);
  expect(await allowance()).toMatchObject({ from: "plan", paused: false });
  expect((await query<{ status: string }>("select status from steps where kind = 'suggest_titles'"))[0].status).toBe("pending");
});

it("keeps a cancelled plan until its month ends, and an older answer never replaces a newer one", async () => {
  const { customer } = await pay();
  await news(customer);
  stripe.subscriptions[0].cancelAt = inDays(30);
  await news(customer);
  expect((await call("GET", "/plans")).body.current).toMatchObject({ plan: 1, endsAt: expect.any(String), renewsAt: null });
  expect((await allowance()).from).toBe("plan");
  await query("update subscriptions set read_at = now() + interval '1 hour'");
  Object.assign(stripe.subscriptions[0], { status: "canceled", endedAt: new Date() });
  await news(customer);
  expect((await allowance()).from).toBe("plan");
  await query("update subscriptions set read_at = now() - interval '1 hour'");
  await news(customer);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  expect((await allowance()).from).toBe("trial");
});

it("never spends more than the allowance, however many requests run at once", async () => {
  await allowance();
  await query("update allowance_periods set allowance = 1000, used = 0");
  const results = await Promise.allSettled(Array.from({ length: 50 }, async () => {
    const reservation = await reserve(user.id, 100);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle(user.id, reservation, 90);
  }));
  const done = results.filter(({ status }) => status === "fulfilled").length;
  const [{ used }] = await query<{ used: number }>("select used::int from allowance_periods");
  expect(used).toBe(done * 90);
  expect(used).toBeLessThanOrEqual(1000);
  expect(done).toBeGreaterThanOrEqual(10);
  // A worker that stopped keeps its share only for a while.
  await query("update allowance_periods set used = 0");
  await reserve(user.id, 1000);
  await expect(reserve(user.id, 100)).rejects.toThrow(/Other work/);
  await query("update allowance_reservations set expires_at = now()");
  await reserve(user.id, 100);
  await expect(reserve(user.id, 5000)).rejects.toThrow(/not enough/);
});

it("lets the admin set plans and give one, and shows no more than counts", async () => {
  expect((await call("PUT", "/admin/plans/1", { name: "Starter", price: 1900, allowance: 6, offered: true }, admin)).body.plans[0]).toMatchObject({ name: "Starter", price: 1900, allowance: 6 });
  expect((await call("PUT", "/admin/plans/1", { name: "", price: 5, allowance: -1, offered: true }, admin)).status).toBe(400);
  expect((await call("PUT", `/admin/users/${user.id}/plan`, { plan: 2 }, admin)).body.users).toEqual([{ id: user.id, name: "Asha", plan: 2, given: true, paying: false, usedPercent: null }]); // nothing used yet
  expect(await allowance()).toMatchObject({ from: "plan" });
  await query("update allowance_periods set starts_at = now() - interval '2 months', ends_at = now() - interval '1 day' where kind = 'plan'");
  expect(await allowance()).toMatchObject({ from: "plan", usedPercent: 0 }); // the next month starts by itself
  await call("PUT", `/admin/users/${user.id}/plan`, { plan: null }, admin);
  expect(await allowance()).toMatchObject({ from: "trial" });
  expect((await call("GET", "/admin/plans")).status).toBe(403);

  const { customer } = await pay(2);
  await news(customer);
  expect((await call("PUT", `/admin/users/${user.id}/plan`, { plan: 1 }, admin)).status).toBe(409);
  // A new price leaves the paid subscription as it is.
  await call("PUT", "/admin/plans/2", { name: "Standard", price: 9900, allowance: 1, offered: true }, admin);
  await news(customer);
  expect((await query<{ allowance: number }>("select allowance::int from allowance_periods where kind = 'plan' and ends_at > now()"))[0].allowance).toBe(10_000_000);
});

it("asks Stripe again when a message was lost, and says so when Stripe does not answer", async () => {
  const { customer } = await pay(1);
  await news(customer);
  await query("update allowance_periods set starts_at = now() - interval '31 days', ends_at = now() - interval '1 hour' where kind = 'plan'");
  await tidyPlans();
  await sync();
  expect(await allowance()).toMatchObject({ from: "plan" });
  stripe.breakDown(true);
  expect(await call("POST", "/plans/manage")).toMatchObject({ status: 502, body: { error: expect.stringMatching(/did not answer/) } });
});

it("starts a paid plan after an outage of Stripe, although Stripe sends its message only once", async () => {
  const { customer } = await pay();
  expect(await send(stripe.message(customer))).toBe(200);
  stripe.breakDown(true);
  const [{ id }] = await query<{ id: number }>("select id::int from steps where kind = 'sync_subscription'");
  const error = await runStep(user.id, id).catch((problem: unknown) => problem);
  const [{ claim, attempts }] = await query<{ claim: string; attempts: number }>("select claim, attempts from steps where id = $1", [id]);
  await putOffStep({ id, claim, attempts } as NonNullable<Awaited<ReturnType<typeof claimStep>>>, error, { reason: "no answer", kind: "test" }, async () => {});
  expect(await query("select status, attempts from steps where id = $1", [id])).toEqual([{ status: "waiting", attempts: 0 }]);
  stripe.breakDown(false);
  await query("update steps set status = 'pending' where id = $1", [id]);
  await sync();
  expect(await allowance()).toMatchObject({ from: "plan" });
});

it("takes a cheaper model when the best one no longer fits what is left, and waits when none does", async () => {
  await call("PUT", "/admin/providers/keys/gemini", { key: "shared-key", password: PASSWORD }, admin);
  for (const provider of all) provider.answerWith(() => ({ text: '{"ok":true}' }));
  await allowance();
  await query("update allowance_periods set used = 400000"); // of 500,000. The highest cost is above that for the first two models
  const askLong = () => askAi(user.id, { purpose: "documents", length: "long", schema: z.object({ ok: z.boolean() }), instructions: "Say ok.", material: null, untrusted: {}, fresh: true });
  expect(await askLong()).toEqual({ ok: true });
  expect([claude, gemini].flatMap(({ received }) => received.flatMap(({ body }) => (body ? [body.model] : [])))).toEqual(["claude-haiku-5-5"]);
  expect(await query("select state from provider_status where state <> 'working'")).toEqual([]); // nothing is wrong with the others
  await query("update allowance_periods set used = allowance - 1");
  await expect(askLong()).rejects.toMatchObject({ status: 409 });
});

it("keeps work that waits for a payment, however long that takes, and forgets what has ended", async () => {
  await query(`insert into steps(user_id, kind, topic, status, trace, input, created_at, finished_at) select $1, 'suggest_titles', 'ai-priority', status, status, '{}', now() - interval '9 days', ended
    from (values ('waiting', null), ('pending', null), ('done', now() - interval '2 days'), ('failed', now() - interval '2 days'), ('done', now())) step(status, ended)`, [user.id]);
  await forgetOldSteps();
  expect((await query<{ status: string }>("select status from steps where kind = 'suggest_titles' order by id")).map(({ status }) => status)).toEqual(["waiting", "pending", "done"]);
});

it("records what happens to a subscription, once", async () => {
  const { customer } = await pay();
  await news(customer);
  await news(customer);
  stripe.subscriptions[0].cancelAt = inDays(30);
  await news(customer);
  Object.assign(stripe.subscriptions[0], { status: "canceled", endedAt: new Date() });
  await news(customer);
  const { activity } = (await call("GET", "/admin/activity", undefined, admin)).body;
  expect(activity.filter(({ kind }: { kind: string }) => kind.startsWith("subscription")).map(({ kind, about, detail }: Record<string, string>) => [kind, about, detail]))
    .toEqual([["subscription ended", "Asha", "plan 1"], ["subscription cancelled", "Asha", "plan 1"], ["subscription started", "Asha", "plan 1"]]);
});

it("cancels the subscription of a deleted account", async () => {
  const { customer } = await pay();
  await news(customer);
  await call("POST", `/admin/users/${user.id}/delete`, { password: PASSWORD }, admin);
  const [{ id }] = await query<{ id: number }>("select id::int from steps where kind = 'delete_account_data' order by id limit 1");
  await runStep(user.id, id).catch((error) => { if (error.status !== 404) throw error; });
  expect(stripe.cancelled).toEqual(["sub_1"]);
  expect(await send(stripe.message(customer))).toBe(200); // late messages about it do no harm
  await sync();
});
