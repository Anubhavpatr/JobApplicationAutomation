import { useState } from "react";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { PROVIDER_NAMES } from "../settings/provider-names.ts";
import { useUsage } from "./admin.queries.ts";

const count = (value: number) => value.toLocaleString("en");
const dollars = (value: number) => value.toLocaleString("en", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: value && value < 1 ? 4 : 2 });
const PERIODS = [[1, "Last 24 hours"], [7, "Last 7 days"], [30, "Last 30 days"], [365, "Last year"]] as const;

export function UsagePage() {
  const [days, setDays] = useState(30);
  const { data, error, refetch } = useUsage(days);
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Usage</h1>
      <div className="max-w-xs">
        <Field label="Period">
          {(control) => <select {...control} value={days} onChange={(event) => setDays(Number(event.target.value))} className={CONTROL}>{PERIODS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>}
        </Field>
      </div>
      {data ? (
        <>
          <Panel title="Users" description="Counts only. What users wrote, and where they apply, is not visible to admins. The cost is that of the shared keys.">
            <Table caption="Use of AI per user" head={["User", "Applications", "Submitted", "AI requests", "With own key", "Failed", "Reused", "Switched", "Cost"]}
              rows={data.users.map((user) => [user.name, ...[user.applications, user.submitted, user.requests, user.ownKey, user.failed, user.reused, user.switched].map(count), dollars(user.cost)])} />
          </Panel>
          <Panel title="Models">
            <Table caption="Use per model" head={["Model", "AI requests", "Failed", "Cost"]}
              rows={data.models.map(({ provider, model, requests, failed, cost }) => [`${PROVIDER_NAMES[provider as keyof typeof PROVIDER_NAMES] ?? provider} · ${model}`, count(requests), count(failed), dollars(cost)])} />
          </Panel>
        </>
      ) : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}

function Table({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  if (!rows.length) return <p className="text-muted">Nothing yet.</p>;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead><tr>{head.map((name, index) => <th key={name} scope="col" className={`px-2 py-2 font-semibold ${index ? "text-right" : "text-left"}`}>{name}</th>)}</tr></thead>
        <tbody>
          {rows.map(([name, ...cells], row) => (
            <tr key={row} className="border-t border-line">
              <th scope="row" className="px-2 py-2.5 text-left font-normal break-words">{name}</th>
              {cells.map((cell, index) => <td key={index} className="px-2 py-2.5 text-right tabular-nums">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
