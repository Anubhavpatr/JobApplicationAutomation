import type { AnswerVersion } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Check } from "lucide-react";
import { PROVIDER_NAMES } from "../settings/provider-names.ts";

interface Props { versions: AnswerVersion[]; /** The version that the next change starts from. */ from: number | undefined; onFrom(id: number): void; onUse(values: string[]): void }

/** Every version stays until the question is answered. The two newest are side by side where there is room. */
export function HelpVersions({ versions, from, onFrom, onUse }: Props) {
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {versions.map(({ id, values, evidence, missing, problems, provider, model, switched, change, wish }) => (
        <li key={id} className="grid content-start justify-items-start gap-2 rounded-md border border-line bg-surface p-3 text-sm">
          <p className="break-words text-muted">
            {PROVIDER_NAMES[provider as keyof typeof PROVIDER_NAMES] ?? provider}, {model}{switched && " (stood in for another)"}{change && `, ${change}`}{wish && `: "${wish}"`}
          </p>
          {values.length > 0 && <p className="text-base break-words whitespace-pre-line">{values.join(", ")}</p>}
          {missing && <Notice kind="info">{`${missing} Write it under "What should change?" and ask again.`}</Notice>}
          {problems.length > 0 && <Notice kind="bad">{`Please check: ${problems.join(" ")}`}</Notice>}
          {values.length > 0 && <p className="break-words text-muted">{evidence ? `Based on your resume: "${evidence}"` : "It does not quote your resume, so check it closely."}</p>}
          {values.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <Button icon={Check} onClick={() => onUse(values)}>Use this</Button>
              <label className="flex min-h-10 items-center gap-2"><input type="radio" name="help-from" checked={from === id} onChange={() => onFrom(id)} className="size-4 accent-accent" />Change this one</label>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
