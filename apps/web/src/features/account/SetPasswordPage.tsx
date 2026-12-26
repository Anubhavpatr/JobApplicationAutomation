import { NewPasswordSchema, SHORTEST_PASSWORD } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { TextField } from "../../components/TextField.tsx";
import { useChangePassword } from "./account.queries.ts";

/** Replaces a temporary password. Nothing else works until then. */
export function SetPasswordPage() {
  const change = useChangePassword();
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Choose your password</h1>
      <p>Your password was only temporary. Choose your own to continue.</p>
      <NewPasswordForm busy={change.isPending} error={change.error} onPassword={(password) => change.mutate({ password })} />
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
