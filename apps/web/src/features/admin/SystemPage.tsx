import { SystemSettingsSchema, type SystemSettings } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Save } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { useFailedSteps, useSaveSystemSettings, useSystemSettings } from "./admin.queries.ts";
import { FailedSteps } from "./FailedSteps.tsx";

const GRAFANA = "http://localhost:3300"; // reachable only from the computer that runs JobPilot

export function SystemPage() {
  const settings = useSystemSettings();
  const failed = useFailedSteps();
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">System</h1>
      {settings.data ? <Limits key={JSON.stringify(settings.data)} settings={settings.data} /> : <Loading error={settings.error} onRetry={settings.refetch} />}
      {failed.data ? (
        <Panel title="Failed work" description="Search for the number in Grafana to see what happened. Users can also start their own work again.">
          {failed.data.total === 0 ? <p>Nothing has failed.</p> : <FailedSteps steps={failed.data.steps} />}
          {failed.data.total > failed.data.steps.length && <p className="text-muted">These are the latest {failed.data.steps.length} of {failed.data.total.toLocaleString("en")}.</p>}
        </Panel>
      ) : <Loading error={failed.error} onRetry={failed.refetch} />}
      <Panel title="Monitoring" description="Grafana shows measurements and logs. It has a sign-in of its own, and opens only on the computer that runs JobPilot.">
        <p><a href={GRAFANA} target="_blank" rel="noreferrer" className="text-accent underline">Open Grafana (new tab)</a></p>
      </Panel>
    </div>
  );
}

type Limit = "workers" | "aiSteps" | "syncIntervalHours" | "trialDollars";
const FIELDS: { name: Limit; label: string; hint: string }[] = [
  { name: "workers", label: "Forms at the same time", hint: "Each needs a page in Chrome, and so memory." },
  { name: "aiSteps", label: "Large AI requests at the same time", hint: "More is faster, until the AI provider refuses." },
  { name: "syncIntervalHours", label: "Hours between reading all job boards", hint: "" },
  { name: "trialDollars", label: "Free trial in US$ of AI", hint: "For accounts that have not started theirs." },
];

function Limits({ settings }: { settings: SystemSettings }) {
  const [value, setValue] = useState(() => Object.fromEntries(FIELDS.map(({ name }) => [name, String(settings[name])])));
  const [allowLocalAddresses, setAllowLocal] = useState(settings.allowLocalAddresses);
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const save = useSaveSystemSettings();
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = SystemSettingsSchema.safeParse({ ...settings, allowLocalAddresses, ...Object.fromEntries(FIELDS.map(({ name }) => [name, Number(value[name] || NaN)])) });
    setProblems(Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (data) save.mutate(data);
  }
  return (
    <Panel title="Limits for everyone">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map(({ name, label, hint }) => <TextField key={name} label={label} hint={hint || undefined} value={value[name]} error={problems[name]} onChange={(text) => setValue({ ...value, [name]: text.replace(/[^\d.]/g, "") })} />)}
        </div>
        <label className="flex items-start gap-2.5">
          <input type="checkbox" checked={allowLocalAddresses} onChange={(e) => setAllowLocal(e.target.checked)} className="mt-1 size-4 shrink-0 accent-accent" />
          <span>Users may enter an AI provider inside this server's own network<span className="block text-sm text-muted">Only for a model that runs on this computer. Otherwise users could reach devices that are not meant for them.</span></span>
        </label>
        <div><Button type="submit" primary icon={Save} busy={save.isPending}>Save</Button></div>
        {save.error && <Notice kind="bad">{save.error.message}</Notice>}
      </form>
    </Panel>
  );
}
