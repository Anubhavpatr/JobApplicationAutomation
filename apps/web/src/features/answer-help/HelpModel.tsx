import type { HelpModel as Model } from "@jobpilot/contracts";
import { useId } from "react";
import { CONTROL } from "../../components/Field.tsx";
import { PROVIDER_NAMES } from "../settings/provider-names.ts";
import { useProviders } from "../settings/settings.queries.ts";

const read = (value: string): Model | undefined => (value ? JSON.parse(value) as Model : undefined);

/** Chooses the model for this answer only. The main setting stays as it is. */
export function HelpModel({ label, none, value, onChange }: { label: string; /** What choosing nothing is called. */ none?: string; value: Model | undefined; onChange(value: Model | undefined): void }) {
  const id = useId();
  const { data } = useProviders();
  const open = data?.providers.filter(({ off, state, models }) => !off && state !== "no key" && models.length) ?? [];
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <select id={id} className={CONTROL} value={value ? JSON.stringify(value) : ""} onChange={(e) => onChange(read(e.target.value))}>
        {none && <option value="">{none}</option>}
        <option value={JSON.stringify("best")}>Best quality</option>
        <option value={JSON.stringify("fastest")}>Fastest</option>
        {open.map(({ id: provider, models }) => (
          <optgroup key={provider} label={PROVIDER_NAMES[provider]}>{models.map((model) => <option key={model} value={JSON.stringify({ provider, model })}>{model}</option>)}</optgroup>
        ))}
      </select>
    </div>
  );
}
