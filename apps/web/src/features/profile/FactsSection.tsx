import type { Facts } from "@jobpilot/contracts";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { COUNTRIES } from "../../lib/countries.ts";
import type { ErrorOf } from "../../lib/use-form.ts";

const FIELDS: { key: keyof Facts; label: string; type?: string; autoComplete?: string; hint?: string; suggestions?: string[] }[] = [
  { key: "fullName", label: "Full name", autoComplete: "name" },
  { key: "firstName", label: "First name", autoComplete: "given-name" },
  { key: "lastName", label: "Last name", autoComplete: "family-name" },
  { key: "preferredName", label: "Preferred name" },
  { key: "email", label: "Email", type: "email", autoComplete: "email" },
  { key: "phone", label: "Phone", type: "tel", autoComplete: "tel", hint: "Include the country code, such as +61 or +91." },
  { key: "city", label: "City", hint: "Where you live now." },
  { key: "country", label: "Country", hint: "Where you live now.", suggestions: COUNTRIES },
  { key: "linkedin", label: "LinkedIn" },
  { key: "github", label: "GitHub" },
  { key: "website", label: "Website" },
  { key: "currentCompany", label: "Current company" },
  { key: "currentTitle", label: "Current job title" },
];

export function FactsSection({ facts, errorOf, onChange }: { facts: Facts; errorOf: ErrorOf; onChange(facts: Facts): void }) {
  return (
    <Panel title="Contact details" description="Used to fill in application forms.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map(({ key, ...field }) => (
          <TextField key={key} {...field} value={facts[key]} error={errorOf(`facts.${key}`)} onChange={(value) => onChange({ ...facts, [key]: value })} />
        ))}
      </div>
    </Panel>
  );
}
