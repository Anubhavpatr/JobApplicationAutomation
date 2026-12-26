import type { OfferedPlan, PlansView } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { CreditCard, Settings2 } from "lucide-react";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { AllowanceBar, dayOf } from "./AllowanceBar.tsx";
import { useManage, usePay, usePlans } from "./plans.queries.ts";

const priceOf = (cents: number) => (cents / 100).toLocaleString("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: cents % 100 ? 2 : 0 });
const cameFromPayment = new URLSearchParams(location.search).has("paid");

export function PlansPage() {
  const { data, error, refetch } = usePlans();
  const waiting = cameFromPayment && data && !data.current;
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Plan</h1>
      {waiting && <Notice kind="info">Thank you. Your plan starts as soon as Stripe confirms the payment, usually within a minute.</Notice>}
      {data ? (
        <>
          <Panel title="Your plan" description={data.current ? undefined : "You have no plan. All features work with the free trial until it is used up."}>
            {data.current && <Current current={data.current} />}
            <AllowanceBar />
          </Panel>
          {!data.current && <Offers view={data} />}
        </>
      ) : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}

function Current({ current: { name, given, renewsAt, endsAt, next, unpaid } }: { current: NonNullable<PlansView["current"]> }) {
  const manage = useManage();
  const ended = endsAt !== null && new Date(endsAt) < new Date();
  return (
    <div className="grid justify-items-start gap-3">
      <p><strong>{name}</strong>{given ? ", given by your admin" : endsAt ? `, ${ended ? "ended" : "ends"} on ${dayOf(endsAt)}` : renewsAt ? `, renews on ${dayOf(renewsAt)}` : ""}</p>
      {next && <p>{`Changes to ${next} when the month ends.`}</p>}
      {unpaid && <Notice kind="bad">The last payment did not work, so the AI is paused. Check your card under "Change or cancel".</Notice>}
      {!given && <Button icon={Settings2} busy={manage.isPending} onClick={() => manage.mutate()}>Change or cancel</Button>}
      {!given && <p className="text-sm text-muted">Opens Stripe, which also has your invoices. A larger plan starts at once. A smaller plan or the end starts after the paid month.</p>}
      {manage.error && <Notice kind="bad">{manage.error.message}</Notice>}
    </div>
  );
}

function Offers({ view: { plans, payable } }: { view: PlansView }) {
  const pay = usePay();
  if (!plans.length) return <p className="text-muted">No plans are offered yet. Ask your admin.</p>;
  return (
    <section aria-labelledby="plans" className="grid gap-3">
      <h2 id="plans" className="text-[17px] font-semibold">Plans</h2>
      <p className="text-muted">Each has every feature. They differ in how much the AI can do for you. What is left at the end of a month does not carry over.</p>
      <ul className="grid gap-4 sm:grid-cols-3">
        {plans.map((plan) => <li key={plan.id}><Offer plan={plan} busy={pay.isPending && pay.variables === plan.id} disabled={!payable || pay.isPending} onChoose={() => pay.mutate(plan.id)} /></li>)}
      </ul>
      {!payable && <Notice kind="info">Payment is not set up yet. Ask your admin.</Notice>}
      {pay.error && <Notice kind="bad">{pay.error.message}</Notice>}
      <p className="text-sm text-muted">You pay on Stripe's page, by card or Google Pay. JobPilot never sees your card.</p>
    </section>
  );
}

function Offer({ plan: { name, price, applications }, busy, disabled, onChoose }: { plan: OfferedPlan; busy: boolean; disabled: boolean; onChoose(): void }) {
  return (
    <div className="grid h-full content-between gap-4 rounded-lg border border-line bg-surface p-5">
      <div className="grid gap-1">
        <h3 className="font-semibold break-words">{name}</h3>
        <p><span className="text-2xl font-semibold tabular-nums">{priceOf(price)}</span> a month</p>
        <p className="text-muted">About {applications.toLocaleString("en")} {applications === 1 ? "application" : "applications"} a month</p>
      </div>
      <Button primary icon={CreditCard} busy={busy} disabled={disabled} onClick={onChoose}>Choose<span className="sr-only"> {name}</span></Button>
    </div>
  );
}
