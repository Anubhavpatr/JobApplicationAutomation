import { EmailChangeSchema, type Me } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { LogOut, Mail, ShieldCheck, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { ConfirmPassword } from "../../components/ConfirmPassword.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { useChangeEmail, useChangePassword, useDeleteAccount, useMe, useSignOut, useStartAuthenticator } from "./account.queries.ts";
import { AuthenticatorSetup } from "./AuthenticatorSetup.tsx";
import { NewPasswordForm, SendLink } from "./SetPasswordPage.tsx";

/** The own account, for users in Settings and for admins on their account page. */
export function AccountSection() {
  const { data: me } = useMe();
  const signOut = useSignOut();
  if (!me) return null;
  return (
    <Panel title="Account" description={`Signed in as ${me.name}${me.email ? `, ${me.email}` : ""}.`}>
      <Part title="Change password">{me.checksEmail && me.email ? <SendLink email={me.email} /> : <ChangePassword />}</Part>
      <Part title={me.email ? "Change email address" : "Add an email address"}><ChangeEmail me={me} /></Part>
      <Part title={me.hasAuthenticator ? "Replace the authenticator app" : "Turn on an authenticator app"}><Authenticator me={me} /></Part>
      <Part title="Delete this account"><DeleteAccount role={me.role} /></Part>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button icon={LogOut} busy={signOut.isPending} onClick={() => signOut.mutate(true)}>Sign out on all devices</Button>
        {signOut.error && <Notice kind="bad">{signOut.error.message}</Notice>}
      </div>
    </Panel>
  );
}

/** What is inside is only created once it is opened. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="min-h-8 cursor-pointer text-accent">{title}</summary>
      {open && <div className="mt-2 max-w-md">{children}</div>}
    </details>
  );
}

function ChangePassword() {
  const change = useChangePassword();
  if (change.isSuccess) return <Notice kind="good">Saved. All your other devices were signed out.</Notice>;
  return <NewPasswordForm askCurrent busy={change.isPending} error={change.error} onPassword={(password, current) => change.mutate({ current, password })} />;
}

function ChangeEmail({ me }: { me: Me }) {
  const [email, setEmail] = useState(me.email ?? "");
  const [password, setPassword] = useState("");
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const change = useChangeEmail();
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = EmailChangeSchema.safeParse({ email, password });
    setProblems(Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (data) change.mutate(data, { onSettled: () => setPassword("") });
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <TextField label="Email address" type="email" autoComplete="email" value={email} error={problems.email} onChange={setEmail} hint="You sign in with it." />
      <ConfirmPassword value={password} error={problems.password} onChange={setPassword} />
      {change.error ? <Notice kind="bad">{change.error.message}</Notice> : change.data && <Notice kind="good">{change.data.email === change.variables.email ? "Saved." : `Open the link that was sent to ${change.variables.email}. Your address changes after that.`}</Notice>}
      <div><Button type="submit" icon={Mail} busy={change.isPending}>Save email address</Button></div>
    </form>
  );
}

function DeleteAccount({ role }: { role: Me["role"] }) {
  const [password, setPassword] = useState("");
  const remove = useDeleteAccount();
  function submit(event: FormEvent) {
    event.preventDefault();
    if (confirm("Delete this account and everything in it? This cannot be undone.")) remove.mutate(password, { onError: () => setPassword("") });
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <p>{role === "admin" ? "You lose access to the admin area." : "This deletes your resume, answers, applications, documents and keys. Applications that were already sent stay with the companies."}</p>
      <ConfirmPassword value={password} onChange={setPassword} />
      {remove.error && <Notice kind="bad">{remove.error.message}</Notice>}
      <div><Button type="submit" icon={Trash2} busy={remove.isPending} disabled={!password}>Delete my account</Button></div>
    </form>
  );
}

function Authenticator({ me }: { me: Me }) {
  const [password, setPassword] = useState("");
  const start = useStartAuthenticator();
  if (start.data) return <AuthenticatorSetup setup={start.data} />;
  function submit(event: FormEvent) {
    event.preventDefault();
    start.mutate(password, { onSettled: () => setPassword("") });
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <p>{me.hasAuthenticator ? "The app you use now stops working once you enter a code from the new one." : "Signing in then also needs a code from an app on your phone, so a stolen password is not enough."}</p>
      <ConfirmPassword value={password} onChange={setPassword} />
      {start.error && <Notice kind="bad">{start.error.message}</Notice>}
      <div><Button type="submit" icon={ShieldCheck} busy={start.isPending} disabled={!password}>Start</Button></div>
    </form>
  );
}
