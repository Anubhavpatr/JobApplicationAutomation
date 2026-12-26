import Stripe from "stripe";
import { environment } from "../../config/environment.ts";
import { UnavailableError, UserFacingError } from "../../errors/user-facing-error.ts";
import { callService } from "../../tracing/call-service.ts";
import { log } from "../../tracing/logger.ts";

const TIMEOUT_MS = 20_000;
let client: Stripe | undefined;

export const canCharge = () => (!environment.stripe.key ? "no key" as const : !environment.stripe.webhookSecret ? "no signature secret" as const : "ready" as const);

function connect(): Stripe {
  const { key, address } = environment.stripe;
  if (canCharge() !== "ready") throw new UserFacingError("Payment is not set up yet. Ask your admin.", 409);
  const { protocol, hostname, port } = address ? new URL(address) : {};
  return client ??= new Stripe(key, {
    timeout: TIMEOUT_MS, maxNetworkRetries: 1, telemetry: false,
    ...(hostname ? { protocol: protocol === "http:" ? "http" : "https", host: hostname, port } : {}),
  });
}

/** Trouble on the way or at Stripe, or with our key. All of that can be over or put right later, unlike a request that Stripe refuses. */
const { StripeConnectionError, StripeAPIError, StripeRateLimitError, StripeAuthenticationError, StripePermissionError } = Stripe.errors;
const canPass = (error: unknown) => [StripeConnectionError, StripeAPIError, StripeRateLimitError, StripeAuthenticationError, StripePermissionError].some((kind) => error instanceof kind);

/** Stripe's own words can name our account, so they only go to the log. */
const ask = <T>(operation: string, task: (stripe: Stripe) => Promise<T>): Promise<T> => {
  const stripe = connect();
  return callService({ service: "stripe", operation, timeoutMs: TIMEOUT_MS * 2 + 5_000 }, () => task(stripe)).catch((error) => {
    log.warn("Stripe did not do what was asked", { operation }, error);
    if (canPass(error)) throw new UnavailableError("The payment service did not answer. Nothing was changed. Try again in a minute.");
    throw new UserFacingError("The payment service refused this. Ask your admin to look at it.", 502);
  });
};

/** Stripe learns only the number of the account. The user enters name, email and card on Stripe's page. */
export const createCustomer = (account: number) => ask("create customer", async (stripe) => (await stripe.customers.create({ metadata: { account } })).id);
export const createProduct = (name: string) => ask("create product", async (stripe) => (await stripe.products.create({ name: `JobPilot ${name}` })).id);
export const createPrice = (product: string, cents: number) =>
  ask("create price", async (stripe) => (await stripe.prices.create({ product, currency: "aud", unit_amount: cents, recurring: { interval: "month" } })).id);

/** Stripe's payment page. Earlier unfinished ones are closed, so that nobody can pay for two plans. */
export const openCheckout = (customer: string, price: string, paid: string, back: string) => ask("open payment page", async (stripe) => {
  for (const open of (await stripe.checkout.sessions.list({ customer, status: "open", limit: 20 })).data) await stripe.checkout.sessions.expire(open.id);
  const { url } = await stripe.checkout.sessions.create({ mode: "subscription", customer, line_items: [{ price, quantity: 1 }], success_url: paid, cancel_url: back });
  if (!url) throw new Error("The payment page has no address");
  return url;
});

/** Stripe's page for changing or cancelling. An upgrade applies at once, a smaller plan or the end after the paid month (PLAN-7). */
export const openPortal = (customer: string, plans: { product: string; price: string }[], back: string) => ask("open customer page", async (stripe) => {
  const wanted = plans.map(({ price }) => price).sort().join(",").slice(0, 500);
  const existing = (await stripe.billingPortal.configurations.list({ active: true, limit: 100 })).data.find(({ metadata }) => metadata?.prices === wanted);
  const configuration = existing ?? await stripe.billingPortal.configurations.create({
    metadata: { prices: wanted },
    features: {
      invoice_history: { enabled: true }, payment_method_update: { enabled: true }, subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: {
        enabled: plans.length > 0, default_allowed_updates: ["price"], proration_behavior: "always_invoice", products: plans.map(({ product, price }) => ({ product, prices: [price] })),
        schedule_at_period_end: { conditions: [{ type: "decreasing_item_amount" }] },
      },
    },
  });
  return (await stripe.billingPortal.sessions.create({ customer, configuration: configuration.id, return_url: back })).url;
});

export interface StripeSubscription {
  id: string; status: "active" | "unpaid" | "ended"; price: string;
  startsAt: Date; endsAt: Date;
  /** When it stops, if it was cancelled, or has stopped. */
  stopsAt: Date | null;
  nextPrice: string | null;
  invoice: { id: string; paid: boolean; status: string; amount: number; currency: string; at: Date } | null;
}
const STATUS: Partial<Record<Stripe.Subscription.Status, StripeSubscription["status"]>> = { active: "active", trialing: "active", past_due: "unpaid", unpaid: "unpaid" };
const ORDER = ["active", "unpaid", "ended"];
const date = (seconds: number) => new Date(seconds * 1000);
const idOf = (value: string | { id: string }) => (typeof value === "string" ? value : value.id);

/** What Stripe says right now. Messages only tell that something changed, so their order does not matter. */
export const readSubscription = (customer: string): Promise<StripeSubscription | undefined> => ask("read subscription", async (stripe) => {
  const { data } = await stripe.subscriptions.list({ customer, status: "all", limit: 20, expand: ["data.latest_invoice", "data.schedule"] });
  return data.filter(({ status }) => status !== "incomplete" && status !== "incomplete_expired").map((subscription): StripeSubscription => {
    const [item] = subscription.items.data;
    const { latest_invoice: invoice, schedule, cancel_at: cancelAt, ended_at: endedAt } = subscription;
    const following = typeof schedule === "object" ? schedule?.phases.find(({ start_date: starts }) => starts * 1000 > Date.now())?.items[0]?.price : undefined;
    const stopsAt = endedAt ?? cancelAt ?? (subscription.cancel_at_period_end ? item.current_period_end : null);
    return {
      id: subscription.id, status: STATUS[subscription.status] ?? "ended", price: item.price.id, startsAt: date(item.current_period_start), endsAt: date(item.current_period_end),
      stopsAt: stopsAt === null ? null : date(stopsAt), nextPrice: following ? idOf(following) : null,
      invoice: typeof invoice === "object" && invoice ? { id: invoice.id, paid: invoice.status === "paid", status: invoice.status ?? "unknown", amount: invoice.total, currency: invoice.currency, at: date(invoice.created) } : null,
    };
  }).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.startsAt.getTime() - a.startsAt.getTime())[0];
});

/** For a deleted account. Nothing more is charged. */
export const cancelSubscriptions = (customer: string) => ask("cancel subscriptions", async (stripe) => {
  for (const open of (await stripe.checkout.sessions.list({ customer, status: "open", limit: 20 })).data) await stripe.checkout.sessions.expire(open.id);
  for (const { id, status } of (await stripe.subscriptions.list({ customer, limit: 100 })).data) if (status !== "canceled") await stripe.subscriptions.cancel(id);
});

export interface PaymentMessage { id: string; kind: string; customer: string | null }

/** A message that really comes from Stripe, or nothing. `raw` is exactly what arrived, because the signature covers every character. */
export function readMessage(raw: Buffer, signature: string): PaymentMessage | undefined {
  if (canCharge() !== "ready") return undefined;
  try {
    const { id, type, data } = connect().webhooks.constructEvent(raw, signature, environment.stripe.webhookSecret);
    const { customer } = data.object as { customer?: string | { id: string } | null };
    return { id, kind: type, customer: customer ? idOf(customer) : null };
  } catch {
    return undefined;
  }
}
