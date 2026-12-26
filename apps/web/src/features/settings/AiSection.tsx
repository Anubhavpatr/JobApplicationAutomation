import type { ProviderChoice, ProvidersView, Settings } from "@jobpilot/contracts";
import { ProviderCondition } from "../../components/ProviderCondition.tsx";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { PROVIDER_NAMES } from "./provider-names.ts";
import { useProviders } from "./settings.queries.ts";

interface Props { settings: Settings; onChange(part: Partial<Settings>): void }
type Provider = ProvidersView["providers"][number];

export function AiSection(props: Props) {
  const { data, error, refetch } = useProviders();
  return (
    <Panel title="AI provider" description="Reads your resume, and writes documents and answers from it. A change applies to the next request.">
      {data ? <Choice {...props} providers={data.providers} /> : <Loading error={error} onRetry={refetch} />}
    </Panel>
  );
}

function Choice({ settings, onChange, providers }: Props & { providers: Provider[] }) {
  const { provider, models, mayFollow, providersOff } = settings;
  const chosen = providers.find(({ id }) => id === provider);
  const usable = providers.filter(({ id, state }) => state !== "no key" || id === provider);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Provider">
          {(control) => (
            <select {...control} value={provider} onChange={(e) => onChange({ provider: e.target.value as ProviderChoice["provider"] })} className={CONTROL}>
              <option value="automatic">Automatic (best available)</option>
              {usable.map(({ id }) => <option key={id} value={id} disabled={providersOff.includes(id)}>{PROVIDER_NAMES[id]}</option>)}
            </select>
          )}
        </Field>
        {chosen && <Model provider={chosen} value={models[chosen.id] ?? ""} onChange={(model) => onChange({ models: { ...models, [chosen.id]: model } })} />}
      </div>
      {provider !== "automatic" && (
        <label className="flex items-center gap-2.5">
          <input type="checkbox" checked={mayFollow} onChange={(e) => onChange({ mayFollow: e.target.checked })} className="size-4 accent-accent" />
          If {PROVIDER_NAMES[provider]} fails, let another provider answer
        </label>
      )}
      <fieldset className="grid gap-2 border-t border-line pt-4">
        <legend className="float-left mb-1 w-full font-semibold">Who may receive your resume</legend>
        <p className="text-sm text-muted">Nothing is ever sent to a provider that is switched off.</p>
        <ul>
          {providers.filter(({ id, state }) => id !== "custom" || state !== "no key").map(({ id, ownKey, state, reason, checkedAt }) => (
            <li key={id} className="flex flex-wrap items-start justify-between gap-3 border-t border-line py-2.5">
              <label className="flex items-center gap-2.5">
                <input type="checkbox" checked={!providersOff.includes(id)} disabled={id === provider}
                  onChange={(e) => onChange({ providersOff: e.target.checked ? providersOff.filter((off) => off !== id) : [...providersOff, id] })} className="size-4 accent-accent" />
                {PROVIDER_NAMES[id]}{ownKey && id !== "custom" && <span className="text-sm text-muted">with your key</span>}
              </label>
              <ProviderCondition state={state} reason={reason} checkedAt={checkedAt} />
            </li>
          ))}
        </ul>
      </fieldset>
    </>
  );
}

/** With an own key any model can be typed. Otherwise only those on offer can be used. */
function Model({ provider: { id, ownKey, models }, value, onChange }: { provider: Provider; value: string; onChange(model: string): void }) {
  if (ownKey) return <TextField label="Model" value={value} suggestions={models} hint={id === "custom" ? undefined : "Leave it empty for the best one."} onChange={onChange} />;
  return (
    <Field label="Model">
      {(control) => (
        <select {...control} value={models.includes(value) ? value : ""} onChange={(e) => onChange(e.target.value)} className={CONTROL}>
          <option value="">Best one</option>
          {models.map((model) => <option key={model} value={model}>{model}</option>)}
        </select>
      )}
    </Field>
  );
}
