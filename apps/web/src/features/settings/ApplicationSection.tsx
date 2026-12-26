import type { Settings } from "@jobpilot/contracts";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Panel } from "../../components/Panel.tsx";
import type { ErrorOf } from "../../lib/use-form.ts";

type NumberSetting = "perCompanyLimit" | "similarityThreshold";
const NUMBERS: { key: NumberSetting; label: string; hint: string; step?: number }[] = [
  { key: "perCompanyLimit", label: "Applications per company", hint: "Best matches are used first." },
  { key: "similarityThreshold", label: "Question similarity", hint: "0.7 to 1. Higher reuses fewer answers.", step: 0.01 },
];

export function ApplicationSection({ settings, errorOf, onChange }: { settings: Settings; errorOf: ErrorOf; onChange(part: Partial<Settings>): void }) {
  return (
    <Panel title="Jobs and applications" description="How your applications are chosen and prepared.">
      <div className="grid gap-4 sm:grid-cols-2">
        {NUMBERS.map(({ key, label, hint, step }) => (
          <Field key={key} label={label} hint={hint} error={errorOf(key)}>
            {(control) => (
              <input {...control} type="number" step={step} value={Number.isNaN(settings[key]) ? "" : settings[key]}
                onChange={(e) => onChange({ [key]: e.target.valueAsNumber })} className={CONTROL} />
            )}
          </Field>
        ))}
      </div>
      <label className="flex items-center gap-2.5">
        <input type="checkbox" checked={settings.tailorResume} onChange={(e) => onChange({ tailorResume: e.target.checked })} className="size-4 accent-accent" />
        Tailor the resume for each job
      </label>
    </Panel>
  );
}
