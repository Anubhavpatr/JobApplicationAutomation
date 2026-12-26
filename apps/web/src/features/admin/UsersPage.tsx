import { type AccessWay, AccountChangeSchema, type Account } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Ban, Check, KeyRound, LogOut, Mail, Pencil, Save, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { timeAgo } from "../../lib/dates.ts";
import { ConfirmPassword } from "../../components/ConfirmPassword.tsx";
import { AccessGiven, AccessWayChoice } from "./AccessGiven.tsx";
import { AddUser } from "./AddUser.tsx";
import { useChangeUser, useDeleteUser, useEmail, useEnableUser, useEndSessions, useResetAccess, useSetEmailCheck, useUsers } from "./admin.queries.ts";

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
  const { id, name, email, username, role, state, signedInAt, applications, hasPassword, passwordIsTemporary, checksEmail, holdsMovedData } = account;
  const [open, setOpen] = useState<"edit" | "access" | "delete" | null>(null);
  const toggle = (part: typeof open) => setOpen(open === part ? null : part);
  const enable = useEnableUser();
  const checkEmail = useSetEmailCheck();
  const end = useEndSessions();
  const error = enable.error ?? checkEmail.error ?? end.error;
  const enabled = state === "active";
  const facts = [
    role === "admin" ? "Admin" : `${applications.toLocaleString("en")} ${applications === 1 ? "application" : "applications"}`,
    ...(checksEmail ? ["Changes password by email"] : []),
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
        <Button icon={Pencil} aria-expanded={open === "edit"} onClick={() => toggle("edit")}>Edit</Button>
        <Button icon={KeyRound} disabled={!email && !username} aria-expanded={open === "access"} onClick={() => toggle("access")}>{hasPassword ? "Reset access" : "Give access"}</Button>
        <Button icon={Mail} busy={checkEmail.isPending} disabled={!email} onClick={() => checkEmail.mutate({ id, checksEmail: !checksEmail })}>{checksEmail ? "Let them change the password on screen" : "Change password only by email"}</Button>
        <Button icon={LogOut} busy={end.isPending} onClick={() => end.mutate(id)}>End sessions</Button>
        {enabled
          ? <Button icon={Ban} busy={enable.isPending} onClick={() => { if (confirm(`Disable ${name}? They are signed out and their applications stop. Nothing is deleted.`)) enable.mutate({ id, enabled: false }); }}>Disable</Button>
          : <Button icon={Check} busy={enable.isPending} onClick={() => enable.mutate({ id, enabled: true })}>Enable</Button>}
        <Button icon={Trash2} aria-expanded={open === "delete"} onClick={() => toggle("delete")}>Delete</Button>
      </div>
      {end.isSuccess && <Notice kind="good">Signed out on all devices.</Notice>}
      {error && <Notice kind="bad">{error.message}</Notice>}
      {open === "access" && <GiveAccess account={account} />}
      {open === "delete" && <Delete account={account} />}
      {open === "edit" && <Edit account={account} onDone={() => setOpen(null)} />}
    </li>
  );
}

function GiveAccess({ account: { id, name, hasPassword, email } }: { account: Account }) {
  const canEmail = useEmail().data?.settings != null && email !== null;
  const [chosen, setChosen] = useState<AccessWay>();
  const way = chosen ?? (canEmail ? "email link" : "show password");
  const reset = useResetAccess();
  if (reset.data) return <AccessGiven result={reset.data} />;
  return (
    <div className="grid max-w-md gap-3">
      {hasPassword && <p>{name}'s password and authenticator app stop working at once, and they are signed out.</p>}
      <AccessWayChoice value={way} canEmail={canEmail} onChange={setChosen} />
      <div><Button icon={KeyRound} busy={reset.isPending} onClick={() => reset.mutate({ id, way })}>{hasPassword ? "Reset access" : "Give access"}</Button></div>
      {reset.error && <Notice kind="bad">{reset.error.message}</Notice>}
    </div>
  );
}

function Delete({ account: { id, name } }: { account: Account }) {
  const [password, setPassword] = useState("");
  const remove = useDeleteUser();
  function submit(event: FormEvent) {
    event.preventDefault();
    remove.mutate({ id, password }, { onError: () => setPassword("") });
  }
  return (
    <form onSubmit={submit} noValidate className="grid max-w-md gap-3">
      <p>This deletes {name}'s resume, answers, applications, documents and keys. It cannot be undone.</p>
      <ConfirmPassword value={password} onChange={setPassword} />
      <div><Button type="submit" icon={Trash2} busy={remove.isPending} disabled={!password}>Delete {name} for good</Button></div>
      {remove.error && <Notice kind="bad">{remove.error.message}</Notice>}
    </form>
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
