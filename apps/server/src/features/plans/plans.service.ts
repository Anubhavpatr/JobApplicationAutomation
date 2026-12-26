import type { AdminPlans, Allowance, PlanInput, PlansView } from "@jobpilot/contracts";
import { environment } from "../../config/environment.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import * as stripe from "../../integrations/stripe/stripe.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { log } from "../../tracing/logger.ts";
import { paymentCount, planUsers } from "../../tracing/metrics.ts";
import { recordActivity } from "../activity/activity.service.ts";
import { getOwnProviders } from "../providers/providers.service.ts";
import { addSteps, endWaiting } from "../steps/steps.service.ts";
import { endMonths, savePaidMonth } from "./allowance.repository.ts";
import { DOLLAR, percentUsed, TYPICAL_APPLICATION } from "./allowance.rules.ts";
import * as allowance from "./allowance.service.ts";
import * as repository from "./plans.repository.ts";
import { whatHappened } from "./subscription.rules.ts";

/** Stripe takes the money about an hour after a month ends. The AI does not stop for that long. */
const GRACE_MS = 3 * 3_600_000;
/** After paying, the page says that it waits for Stripe. Coming back is no proof of payment. */
const back = (paid = false) => `${environment.publicUrl}/${paid ? "?paid=1" : ""}#/plan`;
const isPaying = (subscription: repository.Subscription | undefined) => subscription?.status === "active" || subscription?.status === "unpaid";

export async function getPlans(userId: number): Promise<PlansView> {
  const [plans, subscription, cost, periods] = await Promise.all([repository.listPlans(), repository.readSubscription(userId), repository.readApplicationCost(), allowance.openPeriods(userId)]);
  const month = periods.find(({ kind }) => kind === "plan");
  const shown = subscription?.name && (subscription.given || isPaying(subscription) || month) ? subscription : undefined;
  return {
    payable: stripe.canCharge() === "ready",
    plans: plans.filter(({ offered }) => offered).map(({ id, name, price, ...plan }) => ({ id, name, price, applications: Math.max(1, Math.floor(plan.allowance / (cost ?? TYPICAL_APPLICATION))) })),
    current: shown ? {
      plan: shown.plan, name: shown.name!, given: shown.given, next: shown.next, unpaid: shown.status === "unpaid",
      endsAt: shown.endsAt?.toISOString() ?? null, renewsAt: shown.endsAt || shown.status === "unpaid" ? null : month?.endsAt?.toISOString() ?? null,
    } : null,
  };
}

export const getAllowance = async (userId: number): Promise<Allowance> => allowance.getAllowance(userId, (await getOwnProviders(userId)).length > 0);

/** Gives the address of Stripe's payment page. Nothing is active until Stripe says that it was paid. */
export async function startPayment(userId: number, planId: number): Promise<string> {
  const plan = (await repository.listPlans()).find(({ id, offered }) => id === planId && offered);
  if (!plan) throw new UserFacingError("This plan is not offered any more. Choose another one.", 404);
  if (stripe.canCharge() !== "ready") throw new UserFacingError("Payment is not set up yet. Ask your admin.", 409);
  const subscription = await repository.readSubscription(userId);
  if (isPaying(subscription)) throw new UserFacingError('You already have a plan. Choose "Change or cancel" instead.', 409);
  const customer = subscription?.customer ?? await repository.writeCustomer(userId, await stripe.createCustomer(userId));
  // A message may still be on its way.
  if (subscription?.customer) await syncSubscription(customer);
  if (isPaying(await repository.readSubscription(userId))) throw new UserFacingError("Your plan is already paid. Reload the page to see it.", 409);
  return stripe.openCheckout(customer, (await atStripe(plan)).price, back(true), back());
}

/** Gives the address of Stripe's page for changing or cancelling. */
export async function managePlan(userId: number): Promise<string> {
  const subscription = await repository.readSubscription(userId);
  if (!subscription?.customer) throw new UserFacingError("You have not paid for a plan here.", 409);
  const plans = [];
  for (const plan of await repository.listPlans()) if (plan.offered) plans.push(await atStripe(plan));
  return stripe.openPortal(subscription.customer, plans, back());
}

/** A plan's product and current price at Stripe. They are created when first needed. */
async function atStripe(plan: repository.Plan): Promise<{ product: string; price: string }> {
  const product = plan.product ?? await repository.writeProduct(plan.id, await stripe.createProduct(plan.name));
  const known = await repository.findPrice(plan);
  if (known) return { product, price: known };
  const price = await stripe.createPrice(product, plan.price);
  await repository.addPrice(plan, price);
  return { product, price };
}

/** Saves a message of Stripe once, together with the step that looks at what changed. */
export async function receiveMessage({ id, kind, customer }: stripe.PaymentMessage) {
  await inTransaction(async () => {
    if (!(await repository.addMessage(id, kind))) return paymentCount.inc({ outcome: "repeated" });
    paymentCount.inc({ outcome: kind === "invoice.payment_failed" ? "payment failed" : "received" });
    if (customer) await addSteps([{ kind: "sync_subscription", userId: null, input: { customer } }]);
  });
}

/** Asks Stripe how things stand and saves that. Doing it twice, late or in another order gives the same result. */
export async function syncSubscription(customer: string) {
  const readAt = new Date();
  const found = await stripe.readSubscription(customer);
  if (!found) return;
  const { status, startsAt, endsAt, stopsAt, invoice } = found;
  const [bought, next] = await Promise.all([repository.readPrice(found.price), found.nextPrice ? repository.readPrice(found.nextPrice) : undefined]);
  if (!bought) log.error("A subscription has a price that no plan has. Give the user a plan by hand", { reason: "unknown price" });
  const userId = await inTransaction(async () => {
    const user = await repository.findByCustomer(customer);
    const before = user && await repository.readSubscription(user);
    if (!before || !(await repository.writeSubscription(user, readAt, found, bought?.plan ?? null, next?.plan ?? null))) return undefined; // deleted, or asked again since
    for (const kind of whatHappened(before, { status, plan: bought?.plan ?? null, endsAt: stopsAt })) await recordActivity(kind, { about: user, ...(bought ? { detail: `plan ${bought.plan}` } : {}) });
    if (invoice) await repository.writePayment(user, invoice);
    if (status === "active" && invoice?.paid && bought) await savePaidMonth(user, { startsAt, endsAt: stopsAt ?? new Date(endsAt.getTime() + GRACE_MS), allowance: bought.allowance });
    else if (status === "unpaid") await endMonths(user, startsAt); // nothing was paid for the month that has begun
    if (stopsAt) await endMonths(user, stopsAt);
    await endWaiting({ user });
    return user;
  });
  if (userId) for (const what of ["plan", "providers"] as const) publish({ type: "changed", what }, userId);
}

export const readCustomer = async (userId: number) => (await repository.readSubscription(userId))?.customer ?? null;

/** For the admin: what the plans are, and who has which. Never what they do with it. */
export async function getAdminPlans(): Promise<AdminPlans> {
  const [plans, users, cost] = await Promise.all([repository.listPlans(), repository.listUsers(), repository.readApplicationCost()]);
  return {
    stripe: stripe.canCharge(), applicationCost: cost === null ? null : cost / DOLLAR,
    plans: plans.map(({ product: _, ...plan }) => ({ ...plan, allowance: plan.allowance / DOLLAR, users: users.filter((user) => user.plan === plan.id && (user.given || user.paying)).length })),
    users: users.map(({ used, allowance, ...user }) => ({ ...user, usedPercent: used === null || allowance === null ? null : percentUsed({ used, allowance }) })),
  };
}

export async function savePlan(by: number, id: number, plan: PlanInput) {
  if (!(await repository.writePlan(id, plan))) throw new UserFacingError("This plan no longer exists.", 404);
  await recordActivity("plan changed", { by, detail: `number ${id}` });
  publish({ type: "changed", what: "plan" }, null);
}

/** Without payment, until the admin takes it away. It renews each month. */
export async function givePlan(by: number, userId: number, planId: number | null) {
  await inTransaction(async () => {
    const user = (await repository.listUsers()).find(({ id }) => id === userId);
    if (!user) throw new UserFacingError("This user no longer exists.", 404);
    if (user.paying) throw new UserFacingError("This user pays for a plan. It has to be cancelled first.", 409);
    if (planId !== null && !(await repository.listPlans()).some(({ id }) => id === planId)) throw new UserFacingError("This plan no longer exists.", 404);
    await endMonths(userId, new Date());
    await repository.writeGiven(userId, planId);
    await recordActivity(planId === null ? "plan taken away" : "plan given", { by, about: userId });
    await endWaiting({ user: userId });
  });
  for (const what of ["plan", "providers"] as const) publish({ type: "changed", what }, userId);
}

export async function measurePlans() {
  planUsers.reset();
  for (const { plan, users } of await repository.measure()) planUsers.set({ plan }, users);
}

/** Once a day: looks at months that ended without news, and forgets what is no longer needed. */
export async function tidyPlans() {
  await Promise.all([repository.forgetMessages(), allowance.forgetReservations()]);
  if (stripe.canCharge() !== "ready") return;
  await addSteps((await repository.listOverdue()).map((customer) => ({ kind: "sync_subscription" as const, userId: null, input: { customer } })));
}
