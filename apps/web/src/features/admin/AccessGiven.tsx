import type { AccessWay, GivenAccess } from "@jobpilot/contracts";
import { Notice } from "@jobpilot/ui";
import { CONTROL, Field } from "../../components/Field.tsx";

const WAYS: Record<AccessWay, string> = {
  "email link": "Email a link to choose a password", "email password": "Email a temporary password",
  "show link": "Show me a link to pass on", "show password": "Show me a temporary password to pass on",
};

export function AccessWayChoice({ value, canEmail, onChange }: { value: AccessWay; canEmail: boolean; onChange(way: AccessWay): void }) {
  return (
    <Field label="How they get access" hint={canEmail ? undefined : "Emails need a mail server, which you enter on the page Email."}>
      {(control) => (
        <select {...control} value={value} onChange={(event) => onChange(event.target.value as AccessWay)} className={CONTROL}>
          {Object.entries(WAYS).map(([way, label]) => <option key={way} value={way} disabled={!canEmail && way.startsWith("email")}>{label}</option>)}
        </select>
      )}
    </Field>
  );
}

/** A password or link is shown only now: the backend keeps only its hash. */
export function AccessGiven({ result: { account, password, link } }: { result: GivenAccess }) {
  const secret = password ?? link;
  if (!secret) return <Notice kind="good">{`An email to ${account.email} is on its way. If it cannot be sent, the page Email shows it.`}</Notice>;
  return (
    <div role="status" className="grid gap-1.5 rounded-md bg-warn px-4 py-3 text-on-warn">
      <p>{password ? "Temporary password" : "Link"} for {account.name}, shown only now:</p>
      <p className="font-mono text-lg font-semibold break-all select-all">{secret}</p>
      <p className="text-sm">{password ? `It works for 24 hours, and has to be replaced at the first sign-in. They sign in as ${account.email ?? account.username}.` : "It works once, for 72 hours. Pass it on in person."}</p>
    </div>
  );
}
