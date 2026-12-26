import { AccountChangeSchema, type Account } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Ban, Check, KeyRound, LogOut, Pencil, Save } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { timeAgo } from "../../lib/dates.ts";
import { AddUser } from "./AddUser.tsx";
import { useChangeUser, useEnableUser, useEndSessions, useResetAccess, useUsers } from "./admin.queries.ts";
import { PasswordOnce } from "./PasswordOnce.tsx";

export function UsersPage() {
  const { data, error, refetch } = useUsers();
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Users</h1>
      <AddUser />
      {data ? <Panel title={`${data.accounts.length} ${data.accounts.length === 1 ? "account" : "accounts"}`}><ul>{data.accounts.map((account) => <Row key={account.id} account={account} />)}</ul></Panel>
        : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}

function Row({ account }: { account: Account }) {
  const { id, name, email, username, role, state, signedInAt, applications, hasPassword, passwordIsTemporary, holdsMovedData } = account;
  const [editing, setEditing] = useState(false);
  const enable = useEnableUser();
  const reset = useResetAccess();
  const end = useEndSessions();
  const error = enable.error ?? reset.error ?? end.error;
  const enabled = state === "active";
  const facts = [
    role === "admin" ? "Admin" : `${applications.toLocaleString("en")} ${applications === 1 ? "application" : "applications"}`,
    !enabled ? "Disabled" : !hasPassword ? "Cannot sign in yet" : passwordIsTemporary ? "Has not replaced the temporary password" : signedInAt ? `Signed in ${timeAgo(signedInAt)}` : "Never signed in",
  ];
  return (
    <li className="grid gap-2.5 border-t border-line py-4">
      <div>
        <p className="font-semibold break-words">{name}</p>
        <p className="break-words text-muted">{email ?? username ?? "No email address"}</p>
        <p className="text-sm text-muted">{facts.join(" · ")}</p>
      </div>
      {holdsMovedData && !hasPassword && <p className="rounded-md bg-warn px-3 py-2 text-on-warn">This account holds everything from before there were accounts. Enter the owner's name and email address, then reset access to get a password for them.</p>}
      <div className="flex flex-wrap gap-2">
        <Button icon={Pencil} aria-expanded={editing} onClick={() => setEditing(!editing)}>Edit</Button>
        <Button icon={KeyRound} busy={reset.isPending} disabled={!email && !username} onClick={() => { if (!hasPassword || confirm(`Give ${name} a new temporary password? Their old password and authenticator app stop working.`)) reset.mutate(id); }}>Reset access</Button>
        <Button icon={LogOut} busy={end.isPending} onClick={() => end.mutate(id)}>End sessions</Button>
        {enabled
          ? <Button icon={Ban} busy={enable.isPending} onClick={() => { if (confirm(`Disable ${name}? They are signed out and their applications stop. Nothing is deleted.`)) enable.mutate({ id, enabled: false }); }}>Disable</Button>
          : <Button icon={Check} busy={enable.isPending} onClick={() => enable.mutate({ id, enabled: true })}>Enable</Button>}
      </div>
      {end.isSuccess && <Notice kind="good">Signed out on all devices.</Notice>}
      {error && <Notice kind="bad">{error.message}</Notice>}
      {reset.data && <PasswordOnce result={reset.data} />}
      {editing && <Edit account={account} onDone={() => setEditing(false)} />}
    </li>
  );
}

function Edit({ account, onDone }: { account: Account; onDone(): void }) {
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email ?? "");
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const change = useChangeUser();
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = AccountChangeSchema.safeParse({ name, email });
    setProblems(Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (data) change.mutate({ id: account.id, ...data }, { onSuccess: onDone });
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField label="Name" value={name} error={problems.name} onChange={setName} />
      <TextField label="Email address" type="email" value={email} error={problems.email} onChange={setEmail} />
      <div><Button type="submit" icon={Save} busy={change.isPending}>Save</Button></div>
      {change.error && <Notice kind="bad">{change.error.message}</Notice>}
    </form>
  );
}
