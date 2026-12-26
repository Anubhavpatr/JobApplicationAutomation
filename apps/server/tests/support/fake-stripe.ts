import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import Stripe from "stripe";

export const WEBHOOK_SECRET = "whsec_test";
interface FakeSubscription { id: string; customer: string; status: string; price: string; from: Date; to: Date; paid: boolean; invoice: string; cancelAt?: Date; endedAt?: Date; nextPrice?: string }
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

/** Imitates the parts of Stripe that are used, and signs its messages. Nothing reaches the real one. */
export async function startFakeStripe() {
  const requests: { method: string; path: string; body: URLSearchParams }[] = [];
  const subscriptions: FakeSubscription[] = [];
  const cancelled: string[] = [];
  let made = 0;
  let broken = false;
  const list = (data: object[]) => ({ object: "list", has_more: false, data });
  const shown = (s: FakeSubscription) => ({
    id: s.id, object: "subscription", customer: s.customer, status: s.status, cancel_at_period_end: s.cancelAt !== undefined, cancel_at: s.cancelAt ? seconds(s.cancelAt) : null, ended_at: s.endedAt ? seconds(s.endedAt) : null,
    items: list([{ id: "si_1", price: { id: s.price }, current_period_start: seconds(s.from), current_period_end: seconds(s.to) }]),
    latest_invoice: { id: s.invoice, status: s.paid ? "paid" : "open", total: 1500, currency: "aud", created: seconds(s.from) },
    schedule: s.nextPrice ? { id: "sched_1", phases: [{ start_date: seconds(s.to), items: [{ price: s.nextPrice }] }] } : null,
  });
  const server = createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const { pathname, searchParams } = new URL(request.url!, "http://stripe");
    const body = new URLSearchParams(raw);
    requests.push({ method: request.method!, path: pathname, body });
    const id = (prefix: string) => ({ id: `${prefix}_${++made}` });
    const route = `${request.method} ${pathname.replace("/v1/", "").replace(/\/(sub|cs)_\w+/, "/:id")}`;
    const replies: Record<string, () => object> = {
      "POST customers": () => id("cus"), "POST products": () => id("prod"), "POST prices": () => id("price"),
      "GET checkout/sessions": () => list([]), "POST checkout/sessions": () => ({ ...id("cs"), url: "https://checkout.stripe.example/pay" }),
      "GET billing_portal/configurations": () => list([]), "POST billing_portal/configurations": () => id("bpc"), "POST billing_portal/sessions": () => ({ ...id("bps"), url: "https://billing.stripe.example/manage" }),
      "GET subscriptions": () => list(subscriptions.filter(({ customer }) => customer === searchParams.get("customer")).map(shown)),
      "DELETE subscriptions/:id": () => { cancelled.push(pathname.split("/").at(-1)!); return {}; },
    };
    const reply = broken ? undefined : replies[route]?.();
    response.writeHead(reply ? 200 : 500, { "content-type": "application/json" });
    response.end(JSON.stringify(reply ?? { error: { type: "api_error", message: `broken or unknown: ${route}` } }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { webhooks } = new Stripe("sk_test_fake");
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests, subscriptions, cancelled,
    breakDown: (now: boolean) => { broken = now; },
    /** What Stripe would post, with the header that proves it. */
    message(customer: string, { id = `evt_${++made}`, type = "customer.subscription.updated", secret = WEBHOOK_SECRET } = {}) {
      const payload = JSON.stringify({ id, object: "event", type, data: { object: { id: "x", customer } } });
      return { payload, headers: { "content-type": "application/json", "stripe-signature": webhooks.generateTestHeaderString({ payload, secret }) } };
    },
    reset() { requests.length = 0; subscriptions.length = 0; cancelled.length = 0; broken = false; },
    stop: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}
