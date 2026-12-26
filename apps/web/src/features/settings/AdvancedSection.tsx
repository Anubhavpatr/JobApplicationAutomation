import { PROVIDER_IDS, type ProviderId, type Settings, type SettingsView } from "@jobpilot/contracts";
import { useState } from "react";
import { CONTROL, Field } from "../../components/Field.tsx";
import { TextField } from "../../components/TextField.tsx";
import type { ErrorOf } from "../../lib/use-form.ts";
import { ConnectionTest } from "./ConnectionTest.tsx";
import { KeyForm } from "./KeyForm.tsx";
import { PROVIDER_NAMES } from "./provider-names.ts";

interface Props { settings: Settings; keys: SettingsView["keys"]; edited: boolean; errorOf: ErrorOf; onChange(part: Partial<Settings>): void; onSave(): Promise<boolean> }

/** Own keys, for the few who have them. Closed by default, because nobody else needs to know what a key is. */
export function AdvancedSection({ settings, keys, edited, errorOf, onChange, onSave }: Props) {
  const [provider, setProvider] = useState<ProviderId>("claude");
  return (
    <details className="rounded-lg border border-line bg-surface p-5">
      <summary className="cursor-pointer text-[17px] font-semibold">Advanced: your own AI account</summary>
      <div className="mt-4 grid gap-4">
        <p className="text-muted">Only if you have an API key of your own. It is then used before anything else, and that provider sends you its bill.</p>
        <div className="max-w-sm">
          <Field label="Provider">
            {(control) => (
              <select {...control} value={provider} onChange={(e) => setProvider(e.target.value as ProviderId)} className={CONTROL}>
                {PROVIDER_IDS.map((id) => <option key={id} value={id}>{PROVIDER_NAMES[id]}</option>)}
              </select>
            )}
          </Field>
        </div>
        {provider === "custom" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Address" placeholder="https://ai.example.com/v1" value={settings.customBaseUrl} error={errorOf("customBaseUrl")} onChange={(customBaseUrl) => onChange({ customBaseUrl })} hint="It receives your resume, so enter only one you trust. Changing it removes the saved key." />
            <TextField label="Model" value={settings.models.custom ?? ""} onChange={(custom) => onChange({ models: { ...settings.models, custom } })} />
          </div>
        )}
        <KeyForm key={provider} provider={provider} source={keys[provider]} onBefore={provider === "custom" && edited ? onSave : undefined} />
        <ConnectionTest key={`${provider} test`} provider={provider} edited={edited} onSave={onSave} />
      </div>
    </details>
  );
}
