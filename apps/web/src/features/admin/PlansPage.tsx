import { PlanInputSchema, type AdminPlan, type AdminPlans } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Save } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CONTROL } from "../../components/Field.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { useAdminPlans, useGivePlan, useSavePlan } from "./admin.queries.ts";

const STRIPE: Record<AdminPlans["stripe"], string> = {
  ready: "", "no key": "Users cannot pay yet, because STRIPE_SECRET_KEY is missing in .env.",
  "no signature secret": "Users cannot pay yet, because STRIPE_WEBHOOK_SECRET is missing in .env. Without it, nobody could tell real messages of Stripe from forged ones.",
};

export function PlansPage() {
  const { data, error, refetch } = useAdminPlans();
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Plans</h1>
      {data ? (
        <>
          {STRIPE[data.stripe] && <Notice kind="info">{STRIPE[data.stripe]}</Notice>}
          <Panel title="The plans" description={`${data.applicationCost === null ? "Once a few applications were prepared, their average AI cost is shown here." : `One application costs about US$${data.applicationCost.toFixed(2)} of AI on average.`} A new price or allowance applies to new subscriptions only.`}>
            <ul className="grid gap-6">{data.plans.map((plan) => <li key={plan.id}><Plan key={JSON.stringify(plan)} plan={plan} /></li>)}</ul>
          </Panel>
          <Panel title="Who has which plan" description="Giving a plan is free for the user, until you take it away. Users who pay change their plan themselves.">
            {data.users.length ? <ul>{data.users.map((user) => <User key={user.id} user={user} plans={data.plans} />)}</ul> : <p className="text-muted">There are no users yet.</p>}
          </Panel>
        </>
      ) : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}

function Plan({ plan }: { plan: AdminPlan }) {
  const [value, setValue] = useState({ name: plan.name, price: String(plan.price / 100), allowance: String(plan.allowance), offered: plan.offered });
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const save = useSavePlan();
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = PlanInputSchema.safeParse({ ...value, price: value.price.trim() ? Math.round(Number(value.price) * 100) : NaN, allowance: value.allowance.trim() ? Number(value.allowance) : NaN });
    setProblems(Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (data) save.mutate({ id: plan.id, ...data });
  }
  return (
    <form onSubmit={submit} noValidate aria-label={`Plan ${plan.name}`} className="grid gap-3 border-b border-line pb-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Name" value={value.name} error={problems.name} onChange={(name) => setValue({ ...value, name })} />
        <TextField label="Price a month in A$" value={value.price} error={problems.price} onChange={(price) => setValue({ ...value, price })} />
        <TextField label="AI cost it may use, in US$" value={value.allowance} error={problems.allowance} onChange={(allowance) => setValue({ ...value, allowance })} />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={value.offered} onChange={(event) => setValue({ ...value, offered: event.target.checked })} className="size-4 accent-accent" />Users can choose it</label>
        <Button type="submit" icon={Save} busy={save.isPending}>Save<span className="sr-only"> {plan.name}</span></Button>
        <span className="text-sm text-muted">{plan.users === 1 ? "1 user has it" : `${plan.users} users have it`}</span>
      </div>
      {save.error && <Notice kind="bad">{save.error.message}</Notice>}
    </form>
  );
}

function User({ user: { id, name, plan, given, paying, usedPercent }, plans }: { user: AdminPlans["users"][number]; plans: AdminPlan[] }) {
  const give = useGivePlan();
  return (
    <li className="grid gap-2 border-t border-line py-3 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold break-words">{name}</p>
          <p className="text-sm text-muted">{paying ? `Pays for ${plans.find((item) => item.id === plan)?.name ?? "an earlier plan"}` : given ? "Given" : "No plan"}{usedPercent !== null && `, ${usedPercent}% used`}</p>
        </div>
        {!paying && (
          <select aria-label={`Plan for ${name}`} value={given && plan ? plan : ""} disabled={give.isPending} onChange={(event) => give.mutate({ id, plan: Number(event.target.value) || null })} className={`${CONTROL} max-w-48`}>
            <option value="">No plan</option>
            {plans.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        )}
      </div>
      {give.error && <Notice kind="bad">{give.error.message}</Notice>}
    </li>
  );
}
