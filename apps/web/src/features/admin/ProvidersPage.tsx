import { ModelOrderSchema, OwnKeyInputSchema, SHARED_PROVIDER_IDS, type AdminProviders, type ModelEntry, type SharedProviderId } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { ArrowDown, ArrowUp, KeyRound, Plus, Save, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ConfirmPassword } from "../../components/ConfirmPassword.tsx";
import { CONTROL, Field } from "../../components/Field.tsx";
import { IconButton } from "../../components/IconButton.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { ProviderCondition } from "../../components/ProviderCondition.tsx";
import { TextField } from "../../components/TextField.tsx";
import { PROVIDER_NAMES } from "../settings/provider-names.ts";
import { useAdminProviders, useSaveModels, useSharedKey } from "./admin.queries.ts";

type Provider = AdminProviders["providers"][number];

export function ProvidersPage() {
  const { data, error, refetch } = useAdminProviders();
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">AI providers</h1>
      {data ? (
        <>
          <Panel title="Shared keys" description="Used for users without a key of their own. Users never see them.">
            <ul>{data.providers.map((provider) => <SharedKey key={provider.id} provider={provider} />)}</ul>
          </Panel>
          <Models key={JSON.stringify(data.models)} saved={data.models} providers={data.providers} />
        </>
      ) : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}

function SharedKey({ provider: { id, key: source, ...condition } }: { provider: Provider }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [password, setPassword] = useState("");
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const change = useSharedKey(id);
  const name = PROVIDER_NAMES[id];

  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = OwnKeyInputSchema.safeParse({ key, password });
    setProblems(Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (data) change.mutate(data, { onSuccess: () => { setKey(""); setOpen(false); }, onSettled: () => setPassword("") });
  }
  return (
    <li className="grid gap-3 border-t border-line py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <p className="font-semibold">{name}{source === ".env" && <span className="font-normal text-muted"> · key from .env</span>}</p>
          <ProviderCondition {...condition} />
        </div>
        <div className="flex gap-2">
          <Button icon={KeyRound} aria-expanded={open} onClick={() => setOpen(!open)}>{source === "saved" ? "Replace key" : "Enter key"}<span className="sr-only"> of {name}</span></Button>
          {source === "saved" && <Button icon={Trash2} busy={change.isPending} onClick={() => { if (confirm(`Remove the shared ${name} key? Users without their own key can no longer use ${name}.`)) change.mutate(null); }}>Remove<span className="sr-only"> the key of {name}</span></Button>}
        </div>
      </div>
      {open && (
        <form onSubmit={submit} noValidate className="grid max-w-md gap-3">
          <TextField label={`${name} API key`} type="password" autoComplete="new-password" value={key} error={problems.key} onChange={setKey} hint="It is encrypted and never shown again." />
          <ConfirmPassword value={password} error={problems.password} onChange={setPassword} />
          <div><Button type="submit" primary icon={Save} busy={change.isPending}>Save key</Button></div>
        </form>
      )}
      {change.error && <Notice kind="bad">{change.error.message}</Notice>}
    </li>
  );
}

const PRICES = [["inputPrice", "Sent"], ["cachedPrice", "Sent again"], ["outputPrice", "Received"]] as const;
type Draft = Pick<ModelEntry, "provider" | "model"> & Record<(typeof PRICES)[number][0], string>;
const toDraft = (entry: ModelEntry): Draft => ({ ...entry, inputPrice: String(entry.inputPrice), cachedPrice: String(entry.cachedPrice), outputPrice: String(entry.outputPrice) });
const toNumber = (text: string) => (text.trim() ? Number(text.replace(",", ".")) : NaN);

function Models({ saved, providers }: { saved: ModelEntry[]; providers: Provider[] }) {
  const [models, setModels] = useState(() => saved.map(toDraft));
  const [problems, setProblems] = useState(new Map<string, string>());
  const save = useSaveModels();
  const change = (index: number, part: Partial<Draft>) => setModels(models.map((entry, at) => (at === index ? { ...entry, ...part } : entry)));
  const move = (index: number, by: number) => { const next = [...models]; next.splice(index + by, 0, ...next.splice(index, 1)); setModels(next); };

  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = ModelOrderSchema.safeParse({ models: models.map((entry) => ({ ...entry, ...Object.fromEntries(PRICES.map(([key]) => [key, toNumber(entry[key])])) })) });
    setProblems(new Map((error?.issues ?? []).map(({ path, message }) => [path.slice(1).join("."), message])));
    if (data) save.mutate(data.models);
  }
  return (
    <Panel title="Models" description="The most capable first: “Automatic” takes the first one that works. Prices are in US dollars per million tokens, from the provider's own page. Check them there from time to time, because they decide how much of an allowance is used.">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <ol className="grid gap-4">
          {models.map((entry, index) => {
            const { offered } = providers.find(({ id }) => id === entry.provider)!;
            const name = entry.model || `Model ${index + 1}`;
            return (
              <li key={index} className="grid gap-3 border-t border-line pt-4">
                <div className="flex flex-wrap items-end gap-3">
                  <span className="w-6 pb-2 font-semibold tabular-nums">{index + 1}.</span>
                  <div className="w-32"><Field label="Provider">{(control) => (
                    <select {...control} value={entry.provider} onChange={(e) => change(index, { provider: e.target.value as SharedProviderId })} className={CONTROL}>
                      {SHARED_PROVIDER_IDS.map((id) => <option key={id} value={id}>{PROVIDER_NAMES[id]}</option>)}
                    </select>
                  )}</Field></div>
                  <div className="min-w-48 grow"><TextField label="Model" value={entry.model} suggestions={offered} error={problems.get(`${index}.model`)} onChange={(model) => change(index, { model })} /></div>
                  <div className="flex gap-1">
                    <IconButton icon={ArrowUp} label={`Move ${name} up`} disabled={index === 0} onClick={() => move(index, -1)} />
                    <IconButton icon={ArrowDown} label={`Move ${name} down`} disabled={index === models.length - 1} onClick={() => move(index, 1)} />
                    <IconButton icon={Trash2} label={`Remove ${name}`} onClick={() => setModels(models.filter((_, at) => at !== index))} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3 pl-9">
                  {PRICES.map(([key, label]) => <TextField key={key} label={label} value={entry[key]} error={problems.get(`${index}.${key}`)} onChange={(price) => change(index, { [key]: price })} />)}
                </div>
                {offered.length > 0 && entry.model && !offered.includes(entry.model) && <Notice kind="info">{`${PROVIDER_NAMES[entry.provider]} does not list this model. Check its name.`}</Notice>}
              </li>
            );
          })}
        </ol>
        {problems.get("") && <Notice kind="bad">{problems.get("")!}</Notice>}
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <Button icon={Plus} onClick={() => setModels([...models, { provider: "claude", model: "", inputPrice: "", cachedPrice: "", outputPrice: "" }])}>Add a model</Button>
          <Button type="submit" primary icon={Save} busy={save.isPending}>Save models</Button>
          {save.error ? <Notice kind="bad">{save.error.message}</Notice> : save.isSuccess && <Notice kind="good">Saved.</Notice>}
        </div>
      </form>
    </Panel>
  );
}
