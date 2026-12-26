import { NewAccountSchema, type Role } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { useAddUser } from "./admin.queries.ts";
import { PasswordOnce } from "./PasswordOnce.tsx";

const EMPTY = { name: "", email: "", role: "user" as Role };

export function AddUser() {
  const [value, setValue] = useState(EMPTY);
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const add = useAddUser();
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = NewAccountSchema.safeParse(value);
    setProblems(Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (data) add.mutate(data, { onSuccess: () => setValue(EMPTY) });
  }
  return (
    <Panel title="Add an account" description="Nobody can register by themselves. You get a temporary password to pass on in person.">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Name" value={value.name} error={problems.name} onChange={(name) => setValue({ ...value, name })} />
          <TextField label="Email address" type="email" value={value.email} error={problems.email} onChange={(email) => setValue({ ...value, email })} />
          <Field label="Kind" hint="An admin needs an authenticator app and has no applications.">
            {(control) => <select {...control} value={value.role} onChange={(e) => setValue({ ...value, role: e.target.value as Role })} className={CONTROL}><option value="user">User</option><option value="admin">Admin</option></select>}
          </Field>
        </div>
        <div><Button type="submit" primary icon={UserPlus} busy={add.isPending}>Add account</Button></div>
        {add.error && <Notice kind="bad">{add.error.message}</Notice>}
      </form>
      {add.data && <PasswordOnce key={add.data.password} result={add.data} />}
    </Panel>
  );
}
