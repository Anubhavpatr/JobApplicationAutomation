import { EmailSettingsSchema, TestEmailSchema, type EmailSettings, type EmailView } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Save, Send, Undo2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { useEmail, useFailedSteps, useSaveEmail, useTestEmail, useUsers } from "./admin.queries.ts";
import { FailedSteps } from "./FailedSteps.tsx";

const EMPTY: EmailSettings = { host: "", port: 587, connection: "standard", sender: "", username: "" };

export function EmailPage() {
  const { data, error, refetch } = useEmail();
  const { data: failed } = useFailedSteps();
  const checked = useUsers().data?.accounts.filter(({ checksEmail }) => checksEmail).length ?? 0;
  const emails = failed?.steps.filter(({ kind }) => kind === "send_email") ?? [];
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Email</h1>
      {data ? (
        <>
          {data.source === "none" && checked > 0 && <Notice kind="bad">{`Emails cannot be sent yet, so ${checked} ${checked === 1 ? "account" : "accounts"} cannot change the password.`}</Notice>}
          <Server key={JSON.stringify(data)} view={data} />
          {data.settings && <Test />}
        </>
      ) : <Loading error={error} onRetry={refetch} />}
      {emails.length > 0 && <Panel title="Emails that could not be sent"><FailedSteps steps={emails} /></Panel>}
    </div>
  );
}

function Server({ view }: { view: EmailView }) {
  const [value, setValue] = useState(view.settings ?? EMPTY);
  const [password, setPassword] = useState("");
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const save = useSaveEmail();
  const set = (change: Partial<EmailSettings>) => setValue({ ...value, ...change });
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = EmailSettingsSchema.safeParse(value);
    setProblems(Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (data) save.mutate({ settings: data, ...(password ? { password } : {}) });
  }
  return (
    <Panel title="Mail server" description={{ none: "Your mail provider lists these details, often under SMTP.", environment: "These come from the file .env. What you save here is used instead.", saved: "Saved here. The password is stored encrypted and never shown." }[view.source]}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Address of the server" value={value.host} error={problems.host} onChange={(host) => set({ host })} />
          <Field label="Connection" hint="Always encrypted. Nothing is sent if the server cannot do that.">
            {(control) => (
              <select {...control} value={value.connection} onChange={(event) => set(event.target.value === "secure" ? { connection: "secure", port: 465 } : { connection: "standard", port: 587 })} className={CONTROL}>
                <option value="standard">SMTP with STARTTLS (usually port 587)</option><option value="secure">Secure SMTP (usually port 465)</option>
              </select>
            )}
          </Field>
          <TextField label="Port" value={value.port ? String(value.port) : ""} error={problems.port} onChange={(port) => set({ port: Number(port.replace(/\D/g, "")) })} />
          <TextField label="Emails come from" type="email" value={value.sender} error={problems.sender} onChange={(sender) => set({ sender })} />
          <TextField label="Username" autoComplete="off" value={value.username} error={problems.username} onChange={(username) => set({ username })} />
          <TextField label="Password" type="password" autoComplete="new-password" value={password} onChange={setPassword} hint={view.hasPassword ? "Leave empty to keep the saved one." : undefined} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" primary icon={Save} busy={save.isPending}>Save</Button>
          {view.source === "saved" && <Button icon={Undo2} busy={save.isPending} onClick={() => { if (confirm("Remove these details? Those in .env are used instead, if there are any.")) save.mutate(null); }}>Remove</Button>}
        </div>
        {save.error && <Notice kind="bad">{save.error.message}</Notice>}
      </form>
    </Panel>
  );
}

function Test() {
  const [to, setTo] = useState("");
  const [problem, setProblem] = useState<string>();
  const test = useTestEmail();
  function submit(event: FormEvent) {
    event.preventDefault();
    const { data, error } = TestEmailSchema.safeParse({ to });
    setProblem(error?.issues[0].message);
    if (data) test.mutate(data.to);
  }
  return (
    <Panel title="Send a test email">
      <form onSubmit={submit} noValidate className="grid max-w-md gap-4">
        <TextField label="To" type="email" value={to} error={problem} onChange={setTo} />
        <div><Button type="submit" icon={Send} busy={test.isPending}>Send</Button></div>
        {test.error ? <Notice kind="bad">{test.error.message}</Notice> : test.isSuccess && <Notice kind="good">The mail server accepted it. Look in the inbox, and in the spam folder.</Notice>}
      </form>
    </Panel>
  );
}
