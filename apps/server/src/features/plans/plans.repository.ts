import type { AdminPlans, PlanInput } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";
import type { StripeSubscription } from "../../integrations/stripe/stripe.ts";
import { DOLLAR } from "./allowance.rules.ts";

export interface Plan { id: number; name: string; price: number; allowance: number; offered: boolean; product: string | null }
export const listPlans = () => query<Plan>("select id::int, name, price, allowance::float8, offered, stripe_product as product from plans order by price, id");
export const writePlan = async (id: number, { name, price, allowance, offered }: PlanInput) =>
  (await query("update plans set name = $2, price = $3, allowance = $4, offered = $5 where id = $1 returning id", [id, name, price, Math.round(allowance * DOLLAR), offered])).length > 0;
/** The first one saved stays, if two arrive at once. */
export const writeProduct = async (id: number, product: string) =>
  (await query<{ product: string }>("update plans set stripe_product = coalesce(stripe_product, $2) where id = $1 returning stripe_product as product", [id, product]))[0].product;

export const findPrice = async ({ id, price, allowance }: Plan) =>
  (await query<{ id: string }>("select stripe_price as id from plan_prices where plan_id = $1 and price = $2 and allowance = $3 limit 1", [id, price, allowance]))[0]?.id;
export const addPrice = ({ id, price, allowance }: Plan, stripePrice: string) => query("insert into plan_prices(stripe_price, plan_id, price, allowance) values ($4, $1, $2, $3)", [id, price, allowance, stripePrice]);
export const readPrice = async (stripePrice: string) =>
  (await query<{ plan: number; allowance: number }>("select plan_id::int as plan, allowance::float8 from plan_prices where stripe_price = $1", [stripePrice]))[0] as { plan: number; allowance: number } | undefined;

export interface Subscription { plan: number | null; given: boolean; customer: string | null; status: "none" | "active" | "unpaid" | "ended"; endsAt: Date | null; next: string | null; name: string | null }
export const readSubscription = async (userId: number) => (await query<Subscription>(`select plan_id::int as plan, given, stripe_customer as customer, status, ends_at as "endsAt",
  (select name from plans where id = next_plan_id) as next, (select name from plans where id = plan_id) as name from subscriptions where user_id = $1`, [userId]))[0] as Subscription | undefined;
export const writeCustomer = async (userId: number, customer: string) => (await query<{ customer: string }>(`insert into subscriptions(user_id, stripe_customer) values ($1, $2)
  on conflict (user_id) do update set stripe_customer = coalesce(subscriptions.stripe_customer, excluded.stripe_customer) returning stripe_customer as customer`, [userId, customer]))[0].customer;
export const findByCustomer = async (customer: string) => (await query<{ id: number }>("select user_id::int as id from subscriptions where stripe_customer = $1 for update", [customer]))[0]?.id;

/** Not if a newer answer of Stripe is there already. */
export const writeSubscription = async (userId: number, readAt: Date, subscription: StripeSubscription, plan: number | null, next: number | null) =>
  (await query(`update subscriptions set plan_id = $3, given = false, stripe_subscription = $4, status = $5, ends_at = $6, next_plan_id = $7, read_at = $2 where user_id = $1 and (read_at is null or read_at < $2) returning user_id`,
    [userId, readAt, plan, subscription.id, subscription.status, subscription.stopsAt, next])).length > 0;

export const writeGiven = (userId: number, plan: number | null) => query(`insert into subscriptions(user_id, plan_id, given) values ($1, $2, $2::bigint is not null)
  on conflict (user_id) do update set plan_id = excluded.plan_id, given = excluded.given, status = 'none', ends_at = null, next_plan_id = null`, [userId, plan]);

export const writePayment = (userId: number, { id, amount, currency, status, at }: NonNullable<StripeSubscription["invoice"]>) =>
  query("insert into payments(invoice, user_id, amount, currency, status, at) values ($1, $2, $3, $4, $5, $6) on conflict (invoice) do update set amount = excluded.amount, status = excluded.status", [id, userId, amount, currency, status, at]);

/** False if it was received before. */
export const addMessage = async (id: string, kind: string) => (await query("insert into payment_messages(id, kind) values ($1, $2) on conflict do nothing returning id", [id, kind])).length > 0;
export const forgetMessages = () => query("delete from payment_messages where received_at < now() - interval '90 days'");

/** Paying customers whose month is over, in case a message was lost. */
export const listOverdue = async () => (await query<{ customer: string }>(`select stripe_customer as customer from subscriptions s where status in ('active', 'unpaid') and stripe_customer is not null
  and not exists (select 1 from allowance_periods where user_id = s.user_id and kind = 'plan' and ends_at > now())`)).map(({ customer }) => customer);

/** The average of the last 30 days, or nothing while there are too few to tell. */
export const readApplicationCost = async () => (await query<{ cost: number | null }>(`select case when count(distinct application_id) >= 5 then sum(cost)::float8 / count(distinct application_id) end as cost
  from ai_use where application_id is not null and at > now() - interval '30 days'`))[0].cost;

export const listUsers = () => query<Omit<AdminPlans["users"][number], "usedPercent"> & { used: number | null; allowance: number | null }>(`select a.id::int, a.name, s.plan_id::int as plan, coalesce(s.given, false) as given,
    coalesce(s.status in ('active', 'unpaid'), false) as paying, p.used::float8, p.allowance::float8
  from accounts a left join subscriptions s on s.user_id = a.id
    left join lateral (select used, allowance from allowance_periods where user_id = a.id and starts_at <= now() and (ends_at is null or ends_at > now()) order by kind = 'plan' desc, starts_at desc limit 1) p on true
  where a.role = 'user' order by a.name, a.id`);

export const measure = async () => (await query<{ plan: string; users: number }>(`select plans.name as plan, count(*)::int as users from subscriptions join plans on plans.id = plan_id where given or status = 'active' group by plans.name
  union all select 'trial', count(*)::int from allowance_periods t where kind = 'trial' and used < allowance and not exists (select 1 from subscriptions s where s.user_id = t.user_id and (given or status = 'active'))`));
