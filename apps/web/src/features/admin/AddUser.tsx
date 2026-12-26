import { type AccessWay, NewAccountSchema, type Role } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { AccessGiven, AccessWayChoice } from "./AccessGiven.tsx";
import { useAddUser, useEmail } from "./admin.queries.ts";

const EMPTY = { name: "", email: "", role: "user" as Role };

export function AddUser() {
  const [value, setValue] = useState(EMPTY);
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const canEmail = useEmail().data?.settings != null;
  const [chosen, setChosen] = useState<{ way?: AccessWay; checksEmail?: boolean }>({});
  const way = chosen.way ?? (canEmail ? "email link" : "show password");
  const checksEmail = chosen.checksEmail ?? canEmail;
  const add = useAddUser();
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = NewAccountSchema.safeParse({ ...value, way, checksEmail });
    setProblems(Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (data) add.mutate(data, { onSuccess: () => setValue(EMPTY) });
  }
  return (
    <Panel title="Add an account" description="Nobody can register by themselves.">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Name" value={value.name} error={problems.name} onChange={(name) => setValue({ ...value, name })} />
          <TextField label="Email address" type="email" value={value.email} error={problems.email} onChange={(email) => setValue({ ...value, email })} />
          <Field label="Kind" hint="An admin needs an authenticator app and has no applications.">
            {(control) => <select {...control} value={value.role} onChange={(e) => setValue({ ...value, role: e.target.value as Role })} className={CONTROL}><option value="user">User</option><option value="admin">Admin</option></select>}
          </Field>
        </div>
        <div className="max-w-md"><AccessWayChoice value={way} canEmail={canEmail} onChange={(way) => setChosen({ ...chosen, way })} /></div>
        <label className="flex items-start gap-2.5"><input type="checkbox" checked={checksEmail} onChange={(e) => setChosen({ ...chosen, checksEmail: e.target.checked })} className="mt-1 size-4 accent-accent" /><span>They change their password only through a link sent by email{!canEmail && checksEmail && <span className="block text-sm text-muted">This will not work until emails can be sent.</span>}</span></label>
        <div><Button type="submit" primary icon={UserPlus} busy={add.isPending}>Add account</Button></div>
        {add.error && <Notice kind="bad">{add.error.message}</Notice>}
      </form>
      {add.data && <AccessGiven result={add.data} />}
    </Panel>
  );
}
