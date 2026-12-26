import { CodeInputSchema, SignInSchema } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { KeyRound, LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { TextField } from "../../components/TextField.tsx";
import { useSendCode, useSignIn } from "./account.queries.ts";

export function SignInPage() {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const signIn = useSignIn();
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = SignInSchema.safeParse({ name, password });
    setProblems(Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (data) signIn.mutate(data, { onError: () => setPassword("") });
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <TextField label="Email address" autoComplete="username" value={name} error={problems.name} onChange={setName} hint="The first admin signs in with their username." />
      <TextField label="Password" type="password" autoComplete="current-password" value={password} error={problems.password} onChange={setPassword} />
      {signIn.error && <Notice kind="bad">{signIn.error.message}</Notice>}
      <Button type="submit" primary icon={LogIn} busy={signIn.isPending}>Sign in</Button>
      <p className="text-sm text-muted">Forgotten your password? Ask your admin to reset it.</p>
    </form>
  );
}

/** The second step for accounts with an authenticator app. */
export function CodeForm() {
  const send = useSendCode();
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Enter your code</h1>
      <p>Open your authenticator app and enter the 6 digits it shows for JobPilot.</p>
      <CodeInput label="Sign in" busy={send.isPending} error={send.error} onCode={send.mutate} />
    </div>
  );
}

export function CodeInput({ label, busy, error, onCode }: { label: string; busy: boolean; error: Error | null; onCode(code: string): void }) {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string>();
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = CodeInputSchema.safeParse({ code: code.replaceAll(" ", "") });
    setProblem(error?.issues[0].message);
    if (data) { onCode(data.code); setCode(""); }
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <TextField label="Code" autoComplete="one-time-code" value={code} error={problem ?? error?.message} onChange={setCode} />
      <Button type="submit" primary icon={KeyRound} busy={busy}>{label}</Button>
    </form>
  );
}
