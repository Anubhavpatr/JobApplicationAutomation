import type { ProviderChoice, ProvidersView } from "@jobpilot/contracts";
import { Sparkles } from "lucide-react";
import { useChooseProvider, useProviders } from "../features/settings/settings.queries.ts";
import { PROVIDER_NAMES } from "../features/settings/provider-names.ts";

const AUTOMATIC = "automatic";
const valueOf = ({ provider, model }: ProviderChoice) => (provider === AUTOMATIC ? AUTOMATIC : `${provider}/${model ?? ""}`);

/** Changes the AI provider and model from any page (PROV-5). */
export function ModelSwitch() {
  const { data } = useProviders();
  const choose = useChooseProvider();
  if (!data) return null;
  const open = data.providers.filter(({ off, state, models }) => !off && state !== "no key" && models.length);
  const current = valueOf(data.choice);
  const listed = current === AUTOMATIC || open.some(({ id, models }) => models.some((model) => current === `${id}/${model}`));
  const change = (value: string) => {
    const [provider, ...model] = value.split("/");
    choose.mutate(value === AUTOMATIC ? { provider: AUTOMATIC } : { provider: provider as ProviderChoice["provider"], model: model.join("/") });
  };
  return (
    <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <Sparkles aria-hidden className="size-4 text-accent" />
      <select aria-label="AI model" value={current} disabled={choose.isPending} onChange={(e) => change(e.target.value)} className="max-w-56 rounded-md border border-line bg-surface px-2 py-1.5">
        <option value={AUTOMATIC}>Automatic (best available)</option>
        {!listed && <option value={current}>{data.choice.model ?? PROVIDER_NAMES[data.choice.provider as keyof typeof PROVIDER_NAMES]}</option>}
        {open.map(({ id, models }) => (
          <optgroup key={id} label={PROVIDER_NAMES[id]}>{models.map((model) => <option key={model} value={`${id}/${model}`}>{model}</option>)}</optgroup>
        ))}
      </select>
      <span role="status" className="max-w-64 truncate text-muted">{choose.error?.message ?? describe(data)}</span>
    </div>
  );
}

function describe({ choice, now }: ProvidersView): string {
  if (!now) return "No AI provider works right now";
  const using = `${PROVIDER_NAMES[now.provider]} ${now.model}`;
  if (now.switched) return `Switched to ${using}`;
  return choice.provider === AUTOMATIC ? `Now ${using}` : "";
}
