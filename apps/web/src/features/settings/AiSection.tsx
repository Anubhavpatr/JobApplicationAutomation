import type { ProviderId, Settings } from "@jobpilot/contracts";
import { PlugZap } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../../components/Button.tsx";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Notice } from "../../components/Notice.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import type { ErrorOf } from "../../lib/use-form.ts";
import { PROVIDER_NAMES } from "./provider-names.ts";
import { useModels } from "./settings.queries.ts";

interface Props { settings: Settings; edited: boolean; errorOf: ErrorOf; onChange(part: Partial<Settings>): void; onSave(): Promise<boolean>; children: ReactNode }

export function AiSection({ settings, edited, errorOf, onChange, onSave, children }: Props) {
  const { provider } = settings;
  const models = useModels(provider);
  const found = models.data?.models;

  async function test() {
    if (edited && !(await onSave())) return; // the backend tests what is saved
    await models.refetch();
  }

  return (
    <Panel title="AI provider" description="Reads your resume now, and will write documents and answers later. A change applies to the next request.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Provider">
          {(control) => (
            <select {...control} value={provider} onChange={(e) => onChange({ provider: e.target.value as ProviderId })} className={CONTROL}>
              {Object.entries(PROVIDER_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
        </Field>
        <TextField label="Model" value={settings.models[provider] ?? ""} suggestions={found ?? []} hint="Test the connection to see the choices, or type a model name."
          onChange={(model) => onChange({ models: { ...settings.models, [provider]: model } })} />
        {provider === "custom" && (
          <TextField label="Address" placeholder="http://localhost:11434/v1" value={settings.customBaseUrl} error={errorOf("customBaseUrl")} onChange={(customBaseUrl) => onChange({ customBaseUrl })} />
        )}
      </div>
      {children}
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button icon={PlugZap} busy={models.isFetching} onClick={() => void test()}>{edited ? "Save and test connection" : "Test connection"}</Button>
        {!models.isFetching && (models.error ? <Notice kind="bad">{models.error.message}</Notice>
          : found && <Notice kind="good">{`Connected. ${found.length} models are available.`}</Notice>)}
      </div>
    </Panel>
  );
}
