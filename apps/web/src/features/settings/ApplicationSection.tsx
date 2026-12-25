import type { Settings } from "@jobpilot/contracts";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Panel } from "../../components/Panel.tsx";
import type { ErrorOf } from "../../lib/use-form.ts";

type NumberSetting = "workers" | "perCompanyLimit" | "syncIntervalHours" | "similarityThreshold";
const NUMBERS: { key: NumberSetting; label: string; hint: string; step?: number }[] = [
  { key: "workers", label: "Workers", hint: "Applications prepared at the same time, 1 to 12." },
  { key: "perCompanyLimit", label: "Applications per company", hint: "Best matches are used first." },
  { key: "syncIntervalHours", label: "Hours between job checks", hint: "1 to 168." },
  { key: "similarityThreshold", label: "Question similarity", hint: "0.7 to 1. Higher reuses fewer answers.", step: 0.01 },
];

export function ApplicationSection({ settings, errorOf, onChange }: { settings: Settings; errorOf: ErrorOf; onChange(part: Partial<Settings>): void }) {
  return (
    <Panel title="Jobs and applications" description="Hours between job checks applies now. The others are saved, and take effect once applications are built.">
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
