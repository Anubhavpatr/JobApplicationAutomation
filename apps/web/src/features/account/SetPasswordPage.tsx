import { type Me, NewPasswordSchema, SHORTEST_PASSWORD } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { KeyRound, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { TextField } from "../../components/TextField.tsx";
import { useChangePassword, useRequestLink } from "./account.queries.ts";

/** Replaces a temporary password. Nothing else works until then. */
export function SetPasswordPage({ me }: { me: Me }) {
  const change = useChangePassword();
  if (me.checksEmail && me.email) return <div className="grid gap-4"><h1 className="text-2xl font-semibold">Choose your password</h1><p>Your password was only temporary.</p><SendLink email={me.email} /></div>;
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Choose your password</h1>
      <p>Your password was only temporary. Choose your own to continue.</p>
      <NewPasswordForm busy={change.isPending} error={change.error} onPassword={(password) => change.mutate({ password })} />
    </div>
  );
}

/** For accounts that change their password only by email. */
export function SendLink({ email }: { email: string }) {
  const request = useRequestLink();
  if (request.isSuccess) return <Notice kind="good">{`A link is on its way to ${email}. It works for 1 hour.`}</Notice>;
  return (
    <div className="grid justify-items-start gap-3">
      <p>You choose a password through a link that is sent to {email}.</p>
      <Button primary icon={Mail} busy={request.isPending} onClick={() => request.mutate(email)}>Send me a link</Button>
      {request.error && <Notice kind="bad">{request.error.message}</Notice>}
    </div>
  );
}

export function NewPasswordForm({ busy, error, askCurrent = false, onPassword }: { busy: boolean; error: Error | null; askCurrent?: boolean; onPassword(password: string, current: string): void }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [problems, setProblems] = useState<{ password?: string; again?: string }>({});
  function submit(event: FormEvent) {
    event.preventDefault();
    const tooWeak = NewPasswordSchema.safeParse(password).error?.issues[0].message;
    const different = password === again ? undefined : "The two passwords are not the same";
    setProblems({ password: tooWeak, again: different });
    if (!tooWeak && !different) onPassword(password, current);
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {askCurrent && <TextField label="Current password" type="password" autoComplete="current-password" value={current} onChange={setCurrent} />}
      <TextField label="New password" type="password" autoComplete="new-password" value={password} error={problems.password} onChange={setPassword}
        hint={`At least ${SHORTEST_PASSWORD} characters. A few unrelated words work well.`} />
      <TextField label="New password again" type="password" autoComplete="new-password" value={again} error={problems.again} onChange={setAgain} />
      {error && <Notice kind="bad">{error.message}</Notice>}
      <div><Button type="submit" primary icon={KeyRound} busy={busy}>Save password</Button></div>
    </form>
  );
}
